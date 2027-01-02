package com.subjump.tablet.data

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.VocabItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

class VocabDatabaseHelper(context: Context) :
    SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {

    override fun onConfigure(db: SQLiteDatabase) {
        super.onConfigure(db)
        db.enableWriteAheadLogging()
    }

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE $TABLE_VOCAB (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                term TEXT NOT NULL,
                term_lower TEXT NOT NULL UNIQUE,
                category TEXT NOT NULL,
                phonetic TEXT NOT NULL DEFAULT '',
                meaning TEXT NOT NULL DEFAULT '',
                usage_notes TEXT NOT NULL DEFAULT '',
                example_sentence TEXT NOT NULL DEFAULT '',
                example_translation TEXT NOT NULL DEFAULT '',
                video_id TEXT NOT NULL DEFAULT '',
                video_title TEXT NOT NULL DEFAULT '',
                timestamp_sec REAL NOT NULL DEFAULT 0,
                ease_factor REAL NOT NULL DEFAULT 2.5,
                interval_days REAL NOT NULL DEFAULT 0,
                repetitions INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                next_review_at INTEGER NOT NULL DEFAULT 0,
                created_at INTEGER NOT NULL,
                updated_at INTEGER NOT NULL,
                srs_state INTEGER NOT NULL DEFAULT 0,
                stability REAL NOT NULL DEFAULT 0,
                difficulty REAL NOT NULL DEFAULT 5.0,
                mastered INTEGER NOT NULL DEFAULT 0,
                daily_score INTEGER NOT NULL DEFAULT 0,
                daily_date TEXT NOT NULL DEFAULT '',
                last_review_at INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_vocab_next_review ON $TABLE_VOCAB (next_review_at)")
        db.execSQL("CREATE INDEX idx_vocab_category ON $TABLE_VOCAB (category)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            val alterStatements = listOf(
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN srs_state INTEGER NOT NULL DEFAULT 0",
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN stability REAL NOT NULL DEFAULT 0",
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN difficulty REAL NOT NULL DEFAULT 5.0",
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN mastered INTEGER NOT NULL DEFAULT 0",
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN daily_score INTEGER NOT NULL DEFAULT 0",
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN daily_date TEXT NOT NULL DEFAULT ''",
                "ALTER TABLE $TABLE_VOCAB ADD COLUMN last_review_at INTEGER NOT NULL DEFAULT 0",
            )
            alterStatements.forEach { sql ->
                runCatching { db.execSQL(sql) }
            }
            // Bootstrap stability & state from legacy SM-2 interval_days so existing users never lose progress
            runCatching {
                db.execSQL(
                    """
                    UPDATE $TABLE_VOCAB
                    SET stability = interval_days,
                        srs_state = CASE WHEN repetitions > 0 AND interval_days >= 1 THEN 2 ELSE 0 END
                    WHERE interval_days > 0 AND stability = 0
                    """.trimIndent()
                )
            }
        }
    }

    fun queryAll(): List<VocabItem> {
        val list = mutableListOf<VocabItem>()
        readableDatabase.query(
            TABLE_VOCAB,
            null,
            null,
            null,
            null,
            null,
            "updated_at DESC"
        ).use { cursor ->
            while (cursor.moveToNext()) {
                list.add(cursorToItem(cursor))
            }
        }
        return list
    }

    fun findByTerm(term: String): VocabItem? {
        val normalized = term.trim().lowercase()
        if (normalized.isEmpty()) return null
        readableDatabase.query(
            TABLE_VOCAB,
            null,
            "term_lower = ?",
            arrayOf(normalized),
            null,
            null,
            null,
            "1"
        ).use { cursor ->
            return if (cursor.moveToFirst()) cursorToItem(cursor) else null
        }
    }

    fun upsert(item: VocabItem, overwriteReviewStats: Boolean = false): Long {
        val normalized = item.term.trim().lowercase()
        val now = System.currentTimeMillis()
        val existing = findByTerm(item.term)

        val values = ContentValues().apply {
            put("term", item.term.trim())
            put("term_lower", normalized)
            put("category", item.category.code)
            put("phonetic", item.phonetic.trim())
            put("meaning", item.meaning.trim())
            put("usage_notes", item.usageNotes.trim())
            put("example_sentence", item.exampleSentence.trim())
            put("example_translation", item.exampleTranslation.trim())
            put("video_id", item.videoId.trim())
            put("video_title", item.videoTitle.trim())
            put("timestamp_sec", item.timestampSec)
            put("updated_at", if (overwriteReviewStats && item.updatedAt > 0L) item.updatedAt else now)
        }

        return if (existing != null) {
            if (overwriteReviewStats) {
                values.put("ease_factor", item.easeFactor)
                values.put("interval_days", item.intervalDays)
                values.put("repetitions", item.repetitions)
                values.put("lapses", item.lapses)
                values.put("srs_state", item.srsState)
                values.put("stability", item.stability)
                values.put("difficulty", item.difficulty)
                values.put("mastered", if (item.mastered) 1 else 0)
                values.put("daily_score", item.dailyScore)
                values.put("daily_date", item.dailyDate)
                values.put("last_review_at", item.lastReviewAt)
                if (item.nextReviewAt > 0L) {
                    values.put("next_review_at", item.nextReviewAt)
                }
            }
            writableDatabase.update(
                TABLE_VOCAB,
                values,
                "id = ?",
                arrayOf(existing.id.toString())
            )
            existing.id
        } else {
            values.put("ease_factor", item.easeFactor)
            values.put("interval_days", item.intervalDays)
            values.put("repetitions", item.repetitions)
            values.put("lapses", item.lapses)
            values.put("srs_state", item.srsState)
            values.put("stability", item.stability)
            values.put("difficulty", item.difficulty)
            values.put("mastered", if (item.mastered) 1 else 0)
            values.put("daily_score", item.dailyScore)
            values.put("daily_date", item.dailyDate)
            values.put("last_review_at", item.lastReviewAt)
            values.put("next_review_at", if (item.nextReviewAt > 0L) item.nextReviewAt else now)
            values.put("created_at", if (overwriteReviewStats && item.createdAt > 0L) item.createdAt else now)
            writableDatabase.insert(TABLE_VOCAB, null, values)
        }
    }

    fun updateFull(item: VocabItem): Boolean {
        val cleanTerm = item.term.trim()
        if (cleanTerm.isEmpty()) return false
        val normalized = cleanTerm.lowercase()
        val conflict = findByTerm(cleanTerm)
        if (conflict != null && conflict.id != item.id) {
            return false
        }
        val values = ContentValues().apply {
            put("term", cleanTerm)
            put("term_lower", normalized)
            put("category", item.category.code)
            put("phonetic", item.phonetic.trim())
            put("meaning", item.meaning.trim())
            put("usage_notes", item.usageNotes.trim())
            put("example_sentence", item.exampleSentence.trim())
            put("example_translation", item.exampleTranslation.trim())
            put("ease_factor", item.easeFactor)
            put("interval_days", item.intervalDays)
            put("repetitions", item.repetitions)
            put("lapses", item.lapses)
            put("next_review_at", item.nextReviewAt)
            put("updated_at", item.updatedAt)
            put("srs_state", item.srsState)
            put("stability", item.stability)
            put("difficulty", item.difficulty)
            put("mastered", if (item.mastered) 1 else 0)
            put("daily_score", item.dailyScore)
            put("daily_date", item.dailyDate)
            put("last_review_at", item.lastReviewAt)
        }
        writableDatabase.update(TABLE_VOCAB, values, "id = ?", arrayOf(item.id.toString()))
        return true
    }

    fun importBatch(items: List<Pair<VocabItem, Boolean>>): Int {
        if (items.isEmpty()) return 0
        val wdb = writableDatabase
        var imported = 0
        wdb.beginTransaction()
        try {
            for ((item, overwriteStats) in items) {
                if (item.term.trim().isEmpty()) continue
                upsert(item, overwriteReviewStats = overwriteStats)
                imported += 1
            }
            wdb.setTransactionSuccessful()
        } finally {
            wdb.endTransaction()
        }
        return imported
    }

    fun deleteById(id: Long) {
        writableDatabase.delete(TABLE_VOCAB, "id = ?", arrayOf(id.toString()))
    }

    private fun cursorToItem(c: Cursor): VocabItem {
        fun optInt(col: String, fallback: Int): Int {
            val idx = c.getColumnIndex(col)
            return if (idx >= 0 && !c.isNull(idx)) c.getInt(idx) else fallback
        }
        fun optDouble(col: String, fallback: Double): Double {
            val idx = c.getColumnIndex(col)
            return if (idx >= 0 && !c.isNull(idx)) c.getDouble(idx) else fallback
        }
        fun optLong(col: String, fallback: Long): Long {
            val idx = c.getColumnIndex(col)
            return if (idx >= 0 && !c.isNull(idx)) c.getLong(idx) else fallback
        }
        fun optString(col: String, fallback: String): String {
            val idx = c.getColumnIndex(col)
            return if (idx >= 0 && !c.isNull(idx)) c.getString(idx) else fallback
        }

        val intervalDays = c.getDouble(c.getColumnIndexOrThrow("interval_days"))
        return VocabItem(
            id = c.getLong(c.getColumnIndexOrThrow("id")),
            term = c.getString(c.getColumnIndexOrThrow("term")),
            category = VocabCategory.fromCode(c.getString(c.getColumnIndexOrThrow("category"))),
            phonetic = c.getString(c.getColumnIndexOrThrow("phonetic")),
            meaning = c.getString(c.getColumnIndexOrThrow("meaning")),
            usageNotes = c.getString(c.getColumnIndexOrThrow("usage_notes")),
            exampleSentence = c.getString(c.getColumnIndexOrThrow("example_sentence")),
            exampleTranslation = c.getString(c.getColumnIndexOrThrow("example_translation")),
            videoId = c.getString(c.getColumnIndexOrThrow("video_id")),
            videoTitle = c.getString(c.getColumnIndexOrThrow("video_title")),
            timestampSec = c.getDouble(c.getColumnIndexOrThrow("timestamp_sec")),
            easeFactor = c.getDouble(c.getColumnIndexOrThrow("ease_factor")),
            intervalDays = intervalDays,
            repetitions = c.getInt(c.getColumnIndexOrThrow("repetitions")),
            lapses = c.getInt(c.getColumnIndexOrThrow("lapses")),
            nextReviewAt = c.getLong(c.getColumnIndexOrThrow("next_review_at")),
            createdAt = c.getLong(c.getColumnIndexOrThrow("created_at")),
            updatedAt = c.getLong(c.getColumnIndexOrThrow("updated_at")),
            srsState = optInt("srs_state", if (intervalDays >= 1.0) 2 else 0),
            stability = optDouble("stability", intervalDays),
            difficulty = optDouble("difficulty", 5.0),
            mastered = optInt("mastered", 0) != 0,
            dailyScore = optInt("daily_score", 0),
            dailyDate = optString("daily_date", ""),
            lastReviewAt = optLong("last_review_at", 0L),
        )
    }

    companion object {
        private const val DB_NAME = "subjump_vocab.db"
        private const val DB_VERSION = 2
        private const val TABLE_VOCAB = "vocab_items"
    }
}

class VocabRepository(context: Context) {
    private val db = VocabDatabaseHelper(context.applicationContext)
    private val _items = MutableStateFlow<List<VocabItem>>(emptyList())
    val items: StateFlow<List<VocabItem>> = _items.asStateFlow()

    suspend fun refresh() {
        val loaded = withContext(Dispatchers.IO) { db.queryAll() }
        _items.value = loaded
    }

    suspend fun saveItem(item: VocabItem) {
        withContext(Dispatchers.IO) {
            db.upsert(item)
            _items.value = db.queryAll()
        }
    }

    suspend fun updateItem(item: VocabItem): Boolean = withContext(Dispatchers.IO) {
        val ok = db.updateFull(item)
        if (ok) {
            _items.value = db.queryAll()
        }
        ok
    }

    suspend fun deleteItem(id: Long) {
        withContext(Dispatchers.IO) {
            db.deleteById(id)
            _items.value = db.queryAll()
        }
    }

    fun exportToJson(): String {
        val arr = JSONArray()
        for (item in _items.value) {
            arr.put(
                JSONObject().apply {
                    put("term", item.term)
                    put("category", item.category.code)
                    put("phonetic", item.phonetic)
                    put("meaning", item.meaning)
                    put("usageNotes", item.usageNotes)
                    put("exampleSentence", item.exampleSentence)
                    put("exampleTranslation", item.exampleTranslation)
                    put("videoId", item.videoId)
                    put("videoTitle", item.videoTitle)
                    put("timestampSec", item.timestampSec)
                    put("easeFactor", item.easeFactor)
                    put("intervalDays", item.intervalDays)
                    put("repetitions", item.repetitions)
                    put("lapses", item.lapses)
                    put("nextReviewAt", item.nextReviewAt)
                    put("createdAt", item.createdAt)
                    put("updatedAt", item.updatedAt)
                    put("srsState", item.srsState)
                    put("stability", item.stability)
                    put("difficulty", item.difficulty)
                    put("mastered", item.mastered)
                    put("dailyScore", item.dailyScore)
                    put("dailyDate", item.dailyDate)
                    put("lastReviewAt", item.lastReviewAt)
                }
            )
        }
        return arr.toString(2)
    }

    fun exportToAnkiTsv(): String {
        fun cleanCell(raw: String): String =
            raw.replace('\t', ' ').replace("\r\n", "<br>").replace("\n", "<br>").trim()

        val sb = StringBuilder()
        for (item in _items.value) {
            val front = buildString {
                append(cleanCell(item.term))
                if (item.phonetic.isNotBlank()) {
                    append("<br>")
                    append(cleanCell(item.phonetic))
                }
            }
            val back = buildString {
                append(cleanCell(item.meaning))
                if (item.exampleSentence.isNotBlank()) {
                    append("<br><br>")
                    append(cleanCell(item.exampleSentence))
                }
                if (item.exampleTranslation.isNotBlank()) {
                    append("<br>")
                    append(cleanCell(item.exampleTranslation))
                }
            }
            val tags = listOf("subjump", item.category.code).joinToString(" ")
            sb.append(front).append('\t').append(back).append('\t').append(tags).append('\n')
        }
        return sb.toString()
    }

    suspend fun importFromJson(raw: String): Int = withContext(Dispatchers.IO) {
        val arr = JSONArray(raw.trim())
        val parsed = ArrayList<Pair<VocabItem, Boolean>>(arr.length())
        for (i in 0 until arr.length()) {
            val obj = arr.optJSONObject(i) ?: continue
            val term = obj.optString("term").trim()
            if (term.isEmpty()) continue
            val hasSm2 = obj.has("repetitions") || obj.has("nextReviewAt") || obj.has("easeFactor")
            parsed.add(
                VocabItem(
                    term = term,
                    category = VocabCategory.fromCode(obj.optString("category")),
                    phonetic = obj.optString("phonetic"),
                    meaning = obj.optString("meaning"),
                    usageNotes = obj.optString("usageNotes"),
                    exampleSentence = obj.optString("exampleSentence"),
                    exampleTranslation = obj.optString("exampleTranslation"),
                    videoId = obj.optString("videoId"),
                    videoTitle = obj.optString("videoTitle"),
                    timestampSec = obj.optDouble("timestampSec", 0.0),
                    easeFactor = obj.optDouble("easeFactor", 2.5).coerceAtLeast(1.3),
                    intervalDays = obj.optDouble("intervalDays", 0.0).coerceAtLeast(0.0),
                    repetitions = obj.optInt("repetitions", 0).coerceAtLeast(0),
                    lapses = obj.optInt("lapses", 0).coerceAtLeast(0),
                    nextReviewAt = obj.optLong("nextReviewAt", 0L).coerceAtLeast(0L),
                    createdAt = obj.optLong("createdAt", System.currentTimeMillis()),
                    updatedAt = obj.optLong("updatedAt", System.currentTimeMillis()),
                    srsState = obj.optInt("srsState", 0).coerceIn(0, 3),
                    stability = obj.optDouble("stability", obj.optDouble("intervalDays", 0.0)).coerceAtLeast(0.0),
                    difficulty = obj.optDouble("difficulty", 5.0).coerceIn(1.0, 10.0),
                    mastered = obj.optBoolean("mastered", false),
                    dailyScore = obj.optInt("dailyScore", 0).coerceIn(0, GlideSrsScheduler.DAILY_PASS_SCORE),
                    dailyDate = obj.optString("dailyDate", ""),
                    lastReviewAt = obj.optLong("lastReviewAt", 0L).coerceAtLeast(0L),
                ) to hasSm2
            )
        }
        val imported = db.importBatch(parsed)
        _items.value = db.queryAll()
        imported
    }
}
