package com.subjump.tablet.viewmodel

import com.subjump.tablet.data.TranslationCacheStore
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.SubtitleCue
import com.subjump.tablet.model.SubtitleTranslateEngine
import com.subjump.tablet.network.AiApiClient
import com.subjump.tablet.webview.YouTubeWebViewController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Isolated coordinator for background subtitle translation, SQLite/memory LRU cache,
 * playhead-prioritized batching, and automatic free-engine failover.
 */
internal class TranslationCoordinator(
    private val scope: CoroutineScope,
    private val cacheStore: TranslationCacheStore,
    private val apiClient: AiApiClient,
    private val getSettings: () -> AppSettings,
    private val getPlayback: () -> PlaybackState,
    private val getActiveTrackId: () -> String?,
    private val getTrackLanguage: () -> String,
    private val getCues: () -> List<SubtitleCue>,
    private val getWebController: () -> YouTubeWebViewController?,
    private val onEnsureShowTranslations: () -> Unit,
    private val showToast: (String) -> Unit,
) {
    private val _translations = MutableStateFlow<Map<Int, String>>(emptyMap())
    val translations: StateFlow<Map<Int, String>> = _translations.asStateFlow()

    private val _translateError = MutableStateFlow<String?>(null)
    val translateError: StateFlow<String?> = _translateError.asStateFlow()

    private val _isTranslating = MutableStateFlow(false)
    val isTranslating: StateFlow<Boolean> = _isTranslating.asStateFlow()

    private val memoryCache = object : LinkedHashMap<String, MutableMap<Int, String>>(24, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, MutableMap<Int, String>>?): Boolean =
            size > 20
    }
    private var job: Job? = null

    fun cancelAndReset(clearMap: Boolean = true, clearError: Boolean = true) {
        job?.cancel()
        _isTranslating.value = false
        if (clearMap) _translations.value = emptyMap()
        if (clearError) _translateError.value = null
    }

    fun cancelActiveJob() {
        job?.cancel()
        _isTranslating.value = false
    }

    fun cueListFingerprint(cues: List<SubtitleCue>): String {
        if (cues.isEmpty()) return "0"
        var hash = 0x811c9dc5.toInt()
        for (cue in cues) {
            for (ch in cue.text) {
                hash = (hash xor ch.code) * 0x01000193
            }
            hash = (hash xor 0x1f) * 0x01000193
        }
        return "${cues.size}_${hash.toUInt().toString(16)}"
    }

    fun cacheKey(
        videoId: String?,
        trackId: String?,
        targetLang: String,
        cues: List<SubtitleCue> = getCues(),
    ): String {
        val s = getSettings()
        return "${videoId.orEmpty()}|${trackId.orEmpty()}|$targetLang|${s.sentenceMergeMode.code}|${s.subtitleTranslateEngine.code}|${cueListFingerprint(cues)}"
    }

    fun start(
        videoId: String? = getPlayback().videoId,
        trackId: String? = getActiveTrackId(),
        sourceLang: String = getTrackLanguage(),
        cueList: List<SubtitleCue> = getCues(),
    ) {
        job?.cancel()
        _isTranslating.value = false
        if (cueList.isEmpty()) return
        val currentSettings = getSettings()
        val sourceBase = sourceLang.lowercase().substringBefore('-')
        val targetBase = currentSettings.targetLanguage.lowercase().substringBefore('-')
        if (sourceBase == targetBase) return

        val key = cacheKey(videoId, trackId, currentSettings.targetLanguage, cueList)
        val cacheMap = memoryCache.getOrPut(key) { mutableMapOf() }

        job = scope.launch {
            fun stillCurrent(): Boolean {
                val s = getSettings()
                val pb = getPlayback()
                return isActive && pb.showTranslations &&
                    pb.videoId.orEmpty() == videoId.orEmpty() && getActiveTrackId() == trackId &&
                    s.targetLanguage == currentSettings.targetLanguage &&
                    s.subtitleTranslateEngine == currentSettings.subtitleTranslateEngine &&
                    s.sentenceMergeMode == currentSettings.sentenceMergeMode
            }

            if (cacheMap.isEmpty()) {
                val disk = cacheStore.load(key)
                if (!stillCurrent()) return@launch
                cacheMap.putAll(disk)
            }
            if (!stillCurrent()) return@launch

            val cached = cacheMap.toMap()
            _translations.value = cached
            getWebController()?.pushTranslations(cached, reset = true)
            val queue = TranslationQueue(cueList.size, cached)
            _translateError.value = null

            var activeSessionSettings = currentSettings
            var fallbackNotified = false
            try {
                val batchSize = if (activeSessionSettings.subtitleTranslateEngine == SubtitleTranslateEngine.LLM_API) 16 else 12
                while (stillCurrent()) {
                    val batch = queue.next(getPlayback().activeCueIndex, batchSize)
                    if (batch.isEmpty()) break
                    _isTranslating.value = true
                    val texts = batch.map { cueList[it].text }
                    val result = apiClient.translateBatchWithFallback(texts, sourceLang, activeSessionSettings)
                    if (!stillCurrent()) break
                    if (result.usedFallback && !fallbackNotified) {
                        fallbackNotified = true
                        activeSessionSettings = activeSessionSettings.copy(subtitleTranslateEngine = result.usedEngine)
                        showToast("${currentSettings.subtitleTranslateEngine.shortLabelZh} 异常，已自动切换至 ${result.usedEngine.shortLabelZh}")
                    }
                    val delta = HashMap<Int, String>(batch.size)
                    batch.forEachIndexed { idx, cueIdx ->
                        val text = result.translations.getOrNull(idx).orEmpty().trim()
                        if (text.isNotEmpty()) {
                            cacheMap[cueIdx] = text
                            delta[cueIdx] = text
                        }
                    }
                    if (delta.isNotEmpty()) {
                        val snapshot = cacheMap.toMap()
                        _translations.value = snapshot
                        getWebController()?.pushTranslations(delta, reset = false)
                        cacheStore.save(key, snapshot)
                    }
                    delay(180)
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _translateError.value = e.message ?: "字幕翻译失败"
            } finally {
                if (isActive) {
                    _isTranslating.value = false
                }
            }
        }
    }

    fun clearAllCache() {
        job?.cancel()
        _isTranslating.value = false
        memoryCache.clear()
        scope.launch {
            cacheStore.clearAll()
            showToast("已清理全部字幕翻译缓存")
            val pb = getPlayback()
            if (pb.isWatchPage && pb.showTranslations && getCues().isNotEmpty()) {
                _translations.value = emptyMap()
                getWebController()?.pushTranslations(emptyMap(), reset = true)
                start()
            }
        }
    }

    fun retranslateCurrentVideo() {
        val videoId = getPlayback().videoId
        val cueList = getCues()
        if (videoId.isNullOrBlank() || cueList.isEmpty()) {
            showToast("当前没有可重翻的字幕")
            return
        }
        job?.cancel()
        val key = cacheKey(videoId, getActiveTrackId(), getSettings().targetLanguage, cueList)
        memoryCache.remove(key)
        _translations.value = emptyMap()
        _translateError.value = null
        getWebController()?.pushTranslations(emptyMap(), reset = true)
        scope.launch {
            cacheStore.delete(key)
            if (getPlayback().videoId != videoId || getCues() !== cueList ||
                key != cacheKey(videoId, getActiveTrackId(), getSettings().targetLanguage, cueList)
            ) return@launch
            onEnsureShowTranslations()
            showToast("正在重新翻译当前视频字幕…")
            start(videoId, getActiveTrackId(), getTrackLanguage(), cueList)
        }
    }
}
