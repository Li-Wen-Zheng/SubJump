package com.subjump.tablet.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.LruCache
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import com.subjump.tablet.network.SharedHttpClient
import okhttp3.Request
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

data class CachedHomeVideo(
    val videoId: String,
    val title: String,
    val channel: String,
    val meta: String,
    val duration: String,
    val thumbUrl: String,
)

data class HomeCategoryChip(
    val label: String,
    val index: Int,
    val selected: Boolean,
)

/**
 * 3-tier Stale-While-Revalidate cache for the unified 120Hz Native Home Feed:
 * 1. In-memory LruCache limited by decoded bitmap size
 * 2. Disk thumbnail cache (`cacheDir/home_thumbs/<videoId>.jpg`) + `filesDir/home_feed_cache.json` (~5 KB)
 * 3. Live OkHttp download fallback for freshly scrolled / filtered cards
 */
class HomeFeedCacheStore(context: Context) {
    private val cacheFile = File(context.filesDir, "home_feed_cache.json")
    private val thumbDir = File(context.cacheDir, "home_thumbs").apply { mkdirs() }
    private val memoryCache = object : LruCache<String, Bitmap>(24 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap) = value.allocationByteCount
    }
    private val fetchSlots = Semaphore(4)
    private val thumbLocks = Array(64) { Mutex() }
    private val writeLock = Mutex()
    private val client = SharedHttpClient.newBuilder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(8, TimeUnit.SECONDS)
        .build()

    private val _items = MutableStateFlow(loadSync())
    val items: StateFlow<List<CachedHomeVideo>> = _items.asStateFlow()

    private fun loadSync(): List<CachedHomeVideo> {
        if (!cacheFile.exists()) return emptyList()
        return runCatching {
            val arr = JSONArray(cacheFile.readText())
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("videoId").trim()
                    val title = o.optString("title").trim()
                    if (id.isNotEmpty() && title.isNotEmpty()) {
                        add(
                            CachedHomeVideo(
                                videoId = id,
                                title = title,
                                channel = o.optString("channel").trim(),
                                meta = o.optString("meta").trim(),
                                duration = o.optString("duration").trim(),
                                thumbUrl = o.optString("thumbUrl").trim()
                                    .ifEmpty { "https://i.ytimg.com/vi/$id/hqdefault.jpg" },
                            )
                        )
                    }
                }
            }
        }.getOrDefault(emptyList())
    }

    fun getMemoryBitmap(videoId: String): Bitmap? = memoryCache.get(videoId)

    private fun thumbFileFor(videoId: String): File = File(thumbDir, "$videoId.jpg")

    suspend fun loadOrFetchBitmap(videoId: String, thumbUrl: String): Bitmap? {
        memoryCache.get(videoId)?.let { return it }
        val lock = thumbLocks[videoId.hashCode() and (thumbLocks.size - 1)]
        return lock.withLock {
            memoryCache.get(videoId) ?: fetchSlots.withPermit {
                withContext(Dispatchers.IO) { readOrFetch(videoId, thumbUrl) }
            }
        }
    }

    private fun readOrFetch(videoId: String, thumbUrl: String): Bitmap? {
        val file = thumbFileFor(videoId)
        if (file.exists() && file.length() >= 512L) {
            decodeFile(file)?.let { bmp ->
                memoryCache.put(videoId, bmp)
                return bmp
            }
        }
        val url = thumbUrl.ifBlank { "https://i.ytimg.com/vi/$videoId/hqdefault.jpg" }
        return runCatching {
            val req = Request.Builder().url(url).build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use null
                val bytes = resp.body?.bytes() ?: return@use null
                if (bytes.size !in 512..700_000) return@use null
                runCatching {
                    file.writeBytes(bytes)
                    pruneThumbnails()
                }
                val opts = BitmapFactory.Options().apply {
                    inPreferredConfig = Bitmap.Config.RGB_565
                }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, opts)?.also { bmp ->
                    memoryCache.put(videoId, bmp)
                }
            }
        }.getOrNull()
    }

    private fun decodeFile(file: File): Bitmap? = runCatching {
        val opts = BitmapFactory.Options().apply {
            inPreferredConfig = Bitmap.Config.RGB_565
        }
        BitmapFactory.decodeFile(file.absolutePath, opts)
    }.getOrNull()

    suspend fun saveSnapshot(newItems: List<CachedHomeVideo>) = withContext(Dispatchers.IO) {
        val clean = newItems
            .filter { it.videoId.length in 6..20 && it.title.isNotBlank() }
            .distinctBy { it.videoId }
            .take(MAX_PERSISTED_ITEMS)
        if (clean.isEmpty()) return@withContext

        val arr = JSONArray()
        for (item in clean) {
            arr.put(
                JSONObject()
                    .put("videoId", item.videoId)
                    .put("title", item.title)
                    .put("channel", item.channel)
                    .put("meta", item.meta)
                    .put("duration", item.duration)
                    .put("thumbUrl", item.thumbUrl)
            )
        }
        writeLock.withLock {
            runCatching {
                val tmp = File(cacheFile.parentFile, "home_feed_cache.json.tmp")
                tmp.writeText(arr.toString())
                if (!tmp.renameTo(cacheFile)) {
                    cacheFile.writeText(arr.toString())
                    tmp.delete()
                }
            }
            _items.value = clean
        }

        // Prefetch through the same deduplicated path as the onscreen cards.
        for (item in clean.take(12)) {
            ensureActive()
            loadOrFetchBitmap(item.videoId, item.thumbUrl)
        }
    }

    suspend fun clearThumbnailCache() = withContext(Dispatchers.IO) {
        memoryCache.evictAll()
        thumbDir.listFiles()?.forEach { runCatching { it.delete() } }
    }

    @Synchronized
    private fun pruneThumbnails() {
        val allFiles = thumbDir.listFiles() ?: return
        if (allFiles.size > 64) {
            allFiles.sortedBy { it.lastModified() }
                .take(allFiles.size - 48)
                .forEach { runCatching { it.delete() } }
        }
    }

    companion object {
        private const val MAX_PERSISTED_ITEMS = 24
    }
}
