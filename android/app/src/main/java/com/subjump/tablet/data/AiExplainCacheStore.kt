package com.subjump.tablet.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Persistent SQLite WAL LRU cache for AI word-in-context & sentence breakdown Markdown so
 * generated explanations survive process restarts and avoid repeated LLM token spend.
 */
class AiExplainCacheStore(context: Context) {
    private val helper = Helper(context.applicationContext)

    suspend fun get(cacheKey: String): String? = withContext(Dispatchers.IO) {
        if (cacheKey.isBlank()) return@withContext null
        runCatching {
            val db = helper.readableDatabase
            db.query(
                TABLE_ENTRIES,
                arrayOf("markdown"),
                "cache_key = ?",
                arrayOf(cacheKey),
                null,
                null,
                null,
                "1",
            ).use { c ->
                if (c.moveToFirst()) c.getString(0)?.takeIf { it.isNotBlank() } else null
            }
        }.getOrNull()
    }

    suspend fun put(cacheKey: String, markdown: String) = withContext(Dispatchers.IO) {
        if (cacheKey.isBlank() || markdown.isBlank()) return@withContext
        runCatching {
            val now = System.currentTimeMillis()
            val db = helper.writableDatabase
            val values = ContentValues().apply {
                put("cache_key", cacheKey)
                put("markdown", markdown)
                put("updated_at", now)
            }
            db.insertWithOnConflict(TABLE_ENTRIES, null, values, SQLiteDatabase.CONFLICT_REPLACE)
            db.execSQL(
                """
                DELETE FROM $TABLE_ENTRIES
                WHERE cache_key NOT IN (
                    SELECT cache_key FROM $TABLE_ENTRIES
                    ORDER BY updated_at DESC
                    LIMIT $MAX_ENTRIES
                )
                """.trimIndent()
            )
        }
    }

    suspend fun clearAll() = withContext(Dispatchers.IO) {
        runCatching {
            helper.writableDatabase.delete(TABLE_ENTRIES, null, null)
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
                CREATE TABLE $TABLE_ENTRIES (
                    cache_key TEXT PRIMARY KEY,
                    markdown TEXT NOT NULL,
                    updated_at INTEGER NOT NULL
                )
                """.trimIndent()
            )
            db.execSQL("CREATE INDEX idx_ai_explain_updated ON $TABLE_ENTRIES (updated_at DESC)")
        }

        override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit
    }

    companion object {
        private const val DB_NAME = "subjump_ai_explain_cache.db"
        private const val DB_VERSION = 1
        private const val TABLE_ENTRIES = "ai_explain_entries"
        private const val MAX_ENTRIES = 400
    }
}
