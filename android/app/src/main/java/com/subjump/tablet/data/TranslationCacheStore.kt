package com.subjump.tablet.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

/**
 * Persistent SQLite LRU cache for translated subtitle buckets so revisiting a video
 * restores bilingual subtitles instantaneously with zero network requests.
 */
class TranslationCacheStore(context: Context) {
    private val helper = Helper(context.applicationContext)

    suspend fun load(cacheKey: String): MutableMap<Int, String> = withContext(Dispatchers.IO) {
        val out = HashMap<Int, String>()
        if (cacheKey.isBlank()) return@withContext out
        runCatching {
            val db = helper.readableDatabase
            db.query(
                TABLE_BUCKETS,
                arrayOf("payload"),
                "cache_key = ?",
                arrayOf(cacheKey),
                null,
                null,
                null,
                "1",
            ).use { c ->
                if (c.moveToFirst()) {
                    val raw = c.getString(0)
                    val obj = JSONObject(raw)
                    val keys = obj.keys()
                    while (keys.hasNext()) {
                        val k = keys.next()
                        val idx = k.toIntOrNull() ?: continue
                        val text = obj.optString(k).trim()
                        if (text.isNotEmpty()) out[idx] = text
                    }
                }
            }
        }
        out
    }

    suspend fun save(cacheKey: String, entries: Map<Int, String>) = withContext(Dispatchers.IO) {
        if (cacheKey.isBlank() || entries.isEmpty()) return@withContext
        runCatching {
            val obj = JSONObject()
            for ((idx, text) in entries) {
                if (text.isNotBlank()) obj.put(idx.toString(), text)
            }
            val now = System.currentTimeMillis()
            val db = helper.writableDatabase
            val values = ContentValues().apply {
                put("cache_key", cacheKey)
                put("payload", obj.toString())
                put("updated_at", now)
            }
            db.insertWithOnConflict(TABLE_BUCKETS, null, values, SQLiteDatabase.CONFLICT_REPLACE)

            // Keep cache bounded to the 60 most recently used video+track+mode buckets
            db.execSQL(
                """
                DELETE FROM $TABLE_BUCKETS
                WHERE cache_key NOT IN (
                    SELECT cache_key FROM $TABLE_BUCKETS
                    ORDER BY updated_at DESC
                    LIMIT $MAX_BUCKETS
                )
                """.trimIndent()
            )
        }
    }

    suspend fun delete(cacheKey: String) = withContext(Dispatchers.IO) {
        if (cacheKey.isBlank()) return@withContext
        runCatching {
            helper.writableDatabase.delete(TABLE_BUCKETS, "cache_key = ?", arrayOf(cacheKey))
        }
    }

    suspend fun clearAll() = withContext(Dispatchers.IO) {
        runCatching {
            helper.writableDatabase.delete(TABLE_BUCKETS, null, null)
        }
    }

    private class Helper(context: Context) :
        SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {

        override fun onConfigure(db: SQLiteDatabase) {
            super.onConfigure(db)
            db.enableWriteAheadLogging()
        }

        override fun onCreate(db: SQLiteDatabase) {
            db.execSQL(
                """
                CREATE TABLE $TABLE_BUCKETS (
                    cache_key TEXT PRIMARY KEY,
                    payload TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """.trimIndent()
            )
            db.execSQL("CREATE INDEX idx_trans_buckets_updated ON $TABLE_BUCKETS (updated_at DESC)")
        }

        override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
            // Version 1
        }
    }

    companion object {
        private const val DB_NAME = "subjump_translation_cache.db"
        private const val DB_VERSION = 1
        private const val TABLE_BUCKETS = "translation_buckets"
        private const val MAX_BUCKETS = 60
    }
}
