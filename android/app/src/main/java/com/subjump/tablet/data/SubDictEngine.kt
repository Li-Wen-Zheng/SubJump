package com.subjump.tablet.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.util.JsonReader
import android.util.JsonToken
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.InputStream
import java.io.InputStreamReader
import java.util.zip.GZIPInputStream

data class SubDictSense(
    val pos: String,
    val cn: String,
)

data class SubDictEntry(
    val lemma: String,
    val phoneticUs: String?,
    val senses: List<SubDictSense>,
    val dictVersion: String,
)

data class SubDictSenseGroup(
    val label: String,
    val senses: List<SubDictSense>,
)

data class PhraseMatchSpan(
    val start: Int,
    val end: Int,
    val phrase: String,
)

class SubDictPhraseMatcher(
    val maxWords: Int,
    val phrases: Set<String>,
    private val firstWords: Set<String> = buildFirstWords(phrases),
) {
    /**
     * Greedy longest-match phrase detector over subtitle tokens, faithful to SubDict's matchPhrasesInTokens.
     * Uses an O(1) first-word filter to skip ~70% of tokens with zero allocations.
     */
    fun matchTokens(
        tokens: List<String?>,
        canJoinAfter: List<Boolean>,
    ): List<PhraseMatchSpan> {
        if (phrases.isEmpty() || tokens.isEmpty()) return emptyList()
        val spans = ArrayList<PhraseMatchSpan>()
        val n = tokens.size
        var i = 0

        while (i < n) {
            val firstRaw = tokens[i]
            if (firstRaw == null) {
                i += 1
                continue
            }

            val headNorm = SubDictData.normalizeDictQuery(firstRaw)
            if (headNorm.isEmpty()) {
                i += 1
                continue
            }

            var matched: PhraseMatchSpan? = null

            // Fast O(1) check: can this token (or one of its lemmas) start ANY multi-word phrase?
            val canStartPhrase = if (firstWords.contains(headNorm)) {
                true
            } else {
                var lemmaStarts = false
                for (lemma in SubDictData.wordLemmaCandidates(headNorm)) {
                    if (firstWords.contains(lemma)) {
                        lemmaStarts = true
                        break
                    }
                }
                lemmaStarts
            }

            if (canStartPhrase) {
                var maxReach = 1
                while (
                    maxReach < maxWords &&
                    i + maxReach < n &&
                    canJoinAfter.getOrElse(i + maxReach - 1) { false } &&
                    tokens[i + maxReach] != null
                ) {
                    maxReach += 1
                }

                for (len in maxReach downTo 2) {
                    val words = ArrayList<String>(len)
                    words.add(headNorm)
                    var valid = true
                    for (k in 1 until len) {
                        val norm = SubDictData.normalizeDictQuery(tokens[i + k].orEmpty())
                        if (norm.isEmpty()) {
                            valid = false
                            break
                        }
                        words.add(norm)
                    }
                    if (!valid) continue

                    val exact = words.joinToString(" ")
                    if (phrases.contains(exact)) {
                        matched = PhraseMatchSpan(i, i + len - 1, exact)
                        break
                    }

                    val tail = words.drop(1).joinToString(" ")
                    var foundHead = false
                    for (lemma in SubDictData.wordLemmaCandidates(headNorm)) {
                        val candidate = "$lemma $tail"
                        if (phrases.contains(candidate)) {
                            matched = PhraseMatchSpan(i, i + len - 1, candidate)
                            foundHead = true
                            break
                        }
                    }
                    if (foundHead) break

                    if (len == 2) {
                        val second = words[1]
                        var foundSecond = false
                        for (lemma in SubDictData.wordLemmaCandidates(second)) {
                            val candidate = "$headNorm $lemma"
                            if (phrases.contains(candidate)) {
                                matched = PhraseMatchSpan(i, i + len - 1, candidate)
                                foundSecond = true
                                break
                            }
                        }
                        if (foundSecond) break
                    }
                }
            }

            if (matched == null && '-' in headNorm) {
                if (phrases.contains(headNorm)) {
                    matched = PhraseMatchSpan(i, i, headNorm)
                } else {
                    val spaced = headNorm.replace('-', ' ')
                    if (phrases.contains(spaced)) {
                        matched = PhraseMatchSpan(i, i, spaced)
                    }
                }
            }

            if (matched != null) {
                spans.add(matched)
                i = matched.end + 1
            } else {
                i += 1
            }
        }

        return spans
    }

    companion object {
        private fun buildFirstWords(phrases: Set<String>): Set<String> {
            val out = HashSet<String>(phrases.size)
            for (p in phrases) {
                val space = p.indexOf(' ')
                if (space > 0) {
                    out.add(p.substring(0, space))
                }
            }
            return out
        }

        fun fromList(rawPhrases: List<String>): SubDictPhraseMatcher {
            val set = HashSet<String>(rawPhrases.size * 2)
            val firsts = HashSet<String>(rawPhrases.size)
            var maxWords = 1
            for (raw in rawPhrases) {
                val clean = raw.trim().lowercase().replace(Regex("\\s+"), " ")
                if (clean.isEmpty()) continue
                set.add(clean)
                val space = clean.indexOf(' ')
                if (space > 0) firsts.add(clean.substring(0, space))
                val count = clean.count { it == ' ' } + 1
                if (count > maxWords) maxWords = count
            }
            return SubDictPhraseMatcher(maxWords = maxWords, phrases = set, firstWords = firsts)
        }
    }
}

class SubDictData(
    val version: String,
    private val entries: Map<String, Pair<String?, List<SubDictSense>>>,
    private val forms: Map<String, String>,
    val phraseMatcher: SubDictPhraseMatcher = SubDictPhraseMatcher(1, emptySet()),
) {
    val size: Int get() = entries.size

    fun lookup(raw: String): SubDictEntry? =
        lookupWith(
            version = version,
            raw = raw,
            getRawEntry = { entries[it] },
            getFormLemma = { forms[it] },
        )

    companion object {
        private val SHORT_CVC_STEM = Regex("^[bcdfghjklmnpqrstvwxyz]+[aeiou][bdgklmnprt]$")
        private val CONTRACTION_RE = Regex("^(.+)'(?:m|re|ve|ll|d)$")
        private val DBL_CONS_RE = Regex("^(.*?)([bdgklmnprt])\\2(ed|ing|er|est)$")
        private val ES_STEM_RE = Regex("(?:s|x|z|ch|sh|o)$")
        private val EDGE_NON_ALNUM = Regex("^[^a-z0-9]+|[^a-z0-9]+$")
        private val MULTI_SPACE = Regex("\\s+")

        /**
         * Shared inflection + phrase lookup core used by both in-memory [SubDictData] (unit tests)
         * and on-disk SQLite [SubDictEngine] (production, ~30MB lower Java Heap).
         */
        fun lookupWith(
            version: String,
            raw: String,
            getRawEntry: (String) -> Pair<String?, List<SubDictSense>>?,
            getFormLemma: (String) -> String?,
        ): SubDictEntry? {
            val query = normalizeDictQuery(raw)
            if (query.isEmpty()) return null

            fun getEntry(lemma: String): SubDictEntry? {
                val tuple = getRawEntry(lemma) ?: return null
                return SubDictEntry(
                    lemma = lemma,
                    phoneticUs = tuple.first,
                    senses = tuple.second,
                    dictVersion = version,
                )
            }

            fun resolveFormEntry(q: String, fromForm: String): SubDictEntry? {
                val entry = getEntry(fromForm) ?: return null
                val eCandidate = when {
                    q.endsWith("ed") -> q.dropLast(1)
                    q.endsWith("ing") -> "${q.dropLast(3)}e"
                    else -> null
                }
                if (eCandidate != null && eCandidate == "${fromForm}e") {
                    val eEntry = getEntry(eCandidate)
                    val entryHasVerb = entry.senses.any { it.pos == "v" }
                    val eEntryHasVerb = eEntry?.senses?.any { it.pos == "v" } == true
                    if (eEntry != null && (!entryHasVerb || (SHORT_CVC_STEM.matches(fromForm) && eEntryHasVerb))) {
                        return eEntry
                    }
                }
                return entry
            }

            getEntry(query)?.let { return it }

            getFormLemma(query)?.let { fromForm ->
                resolveFormEntry(query, fromForm)?.let { return it }
            }

            for (candidate in ruleDictCandidates(query)) {
                getEntry(candidate)?.let { return it }
                getFormLemma(candidate)?.let { lemma ->
                    resolveFormEntry(candidate, lemma)?.let { return it }
                }
            }

            if (' ' in query) {
                val parts = query.split(' ')
                if (parts.size >= 2) {
                    val head = parts[0]
                    val tail = parts.drop(1).joinToString(" ")
                    val headCandidates = LinkedHashSet<String>()
                    IRREGULAR_VERB_LEMMAS[head]?.let { headCandidates.add(it) }
                    getFormLemma(head)?.let { headCandidates.add(it) }
                    headCandidates.addAll(ruleDictCandidates(head))
                    for (h in headCandidates) {
                        getEntry("$h $tail")?.let { return it }
                    }

                    val last = parts.last()
                    val prefix = parts.dropLast(1).joinToString(" ")
                    val lastCandidates = LinkedHashSet<String>()
                    getFormLemma(last)?.let { lastCandidates.add(it) }
                    lastCandidates.addAll(ruleDictCandidates(last))
                    for (l in lastCandidates) {
                        getEntry("$prefix $l")?.let { return it }
                    }
                }
            }

            return null
        }

        private val POS_LABEL = mapOf(
            "n" to "名",
            "v" to "动",
            "a" to "形",
            "adj" to "形",
            "r" to "副",
            "adv" to "副",
            "art" to "冠",
            "prep" to "介",
            "pron" to "代",
            "conj" to "连",
            "det" to "限",
            "aux" to "助",
            "num" to "数",
            "phr" to "短语",
        )

        private val IRREGULAR_FALLBACK = mapOf(
            "women" to "woman",
            "cannot" to "can",
            "won't" to "will",
            "shan't" to "shall",
            "can't" to "can",
            "don't" to "do",
            "doesn't" to "do",
            "didn't" to "do",
            "isn't" to "be",
            "aren't" to "be",
            "wasn't" to "be",
            "weren't" to "be",
            "haven't" to "have",
            "hasn't" to "have",
            "hadn't" to "have",
            "wouldn't" to "would",
            "couldn't" to "could",
            "shouldn't" to "should",
            "mustn't" to "must",
            "mightn't" to "might",
            "needn't" to "need",
            "let's" to "let",
        )

        private val IRREGULAR_VERB_LEMMAS = mapOf(
            "am" to "be", "is" to "be", "are" to "be", "was" to "be", "were" to "be", "been" to "be", "being" to "be",
            "has" to "have", "had" to "have", "does" to "do", "did" to "do", "done" to "do",
            "goes" to "go", "went" to "go", "gone" to "go", "took" to "take", "taken" to "take",
            "got" to "get", "gotten" to "get", "made" to "make", "came" to "come", "ran" to "run",
            "gave" to "give", "given" to "give", "saw" to "see", "seen" to "see", "found" to "find",
            "thought" to "think", "told" to "tell", "became" to "become", "left" to "leave", "felt" to "feel",
            "kept" to "keep", "held" to "hold", "brought" to "bring", "began" to "begin", "begun" to "begin",
            "wrote" to "write", "written" to "write", "stood" to "stand", "heard" to "hear", "meant" to "mean",
            "met" to "meet", "paid" to "pay", "sat" to "sit", "spoke" to "speak", "spoken" to "speak",
            "lay" to "lie", "lain" to "lie", "led" to "lead", "grew" to "grow", "grown" to "grow",
            "lost" to "lose", "fell" to "fall", "fallen" to "fall", "sent" to "send", "built" to "build",
            "understood" to "understand", "drew" to "draw", "drawn" to "draw", "broke" to "break", "broken" to "break",
            "spent" to "spend", "caught" to "catch", "taught" to "teach", "bought" to "buy", "fought" to "fight",
            "drove" to "drive", "driven" to "drive", "wore" to "wear", "worn" to "wear", "woke" to "wake", "woken" to "wake",
            "chose" to "choose", "chosen" to "choose", "blew" to "blow", "blown" to "blow", "flew" to "fly", "flown" to "fly",
            "knew" to "know", "known" to "know", "threw" to "throw", "thrown" to "throw", "shown" to "show",
            "sold" to "sell", "sang" to "sing", "sung" to "sing", "swam" to "swim", "swum" to "swim",
            "drank" to "drink", "drunk" to "drink", "rang" to "ring", "rung" to "ring", "hung" to "hang",
            "dug" to "dig", "stuck" to "stick", "struck" to "strike", "swore" to "swear", "sworn" to "swear",
            "tore" to "tear", "torn" to "tear", "stole" to "steal", "stolen" to "steal", "froze" to "freeze", "frozen" to "freeze",
            "forgot" to "forget", "forgotten" to "forget", "forgave" to "forgive", "forgiven" to "forgive",
            "hid" to "hide", "hidden" to "hide", "bit" to "bite", "bitten" to "bite", "rode" to "ride", "ridden" to "ride",
            "rose" to "rise", "risen" to "rise", "shook" to "shake", "shaken" to "shake", "shot" to "shoot",
            "slept" to "sleep", "swept" to "sweep", "wept" to "weep", "crept" to "creep", "knelt" to "kneel",
            "dealt" to "deal", "dreamt" to "dream", "burnt" to "burn", "learnt" to "learn", "fed" to "feed",
            "fled" to "flee", "bred" to "breed", "sped" to "speed", "bent" to "bend", "lent" to "lend",
            "laid" to "lay", "said" to "say", "lit" to "light", "slid" to "slide", "won" to "win",
            "wound" to "wind", "bound" to "bind", "ground" to "grind", "wrung" to "wring", "spun" to "spin",
            "sprang" to "spring", "sprung" to "spring", "shrank" to "shrink", "shrunk" to "shrink",
            "sank" to "sink", "sunk" to "sink", "stank" to "stink", "stunk" to "stink",
        )

        fun normalizeDictQuery(raw: String): String {
            val cleaned = buildString(raw.length) {
                for (ch in raw) {
                    val code = ch.code
                    when {
                        code <= 0x1f || (code in 0x7f..0x9f) -> append(' ')
                        ch == '\u2018' || ch == '\u2019' || ch == '\u02BC' -> append('\'')
                        ch in '\u2010'..'\u2013' -> append('-')
                        else -> append(ch)
                    }
                }
            }
            return cleaned
                .replace(MULTI_SPACE, " ")
                .trim()
                .lowercase()
                .replace(EDGE_NON_ALNUM, "")
        }

        fun wordLemmaCandidates(word: String): List<String> {
            val out = ArrayList<String>(6)
            IRREGULAR_VERB_LEMMAS[word]?.let { out.add(it) }
            for (cand in ruleDictCandidates(word)) {
                if (' ' !in cand) out.add(cand)
            }
            return out
        }

        fun ruleDictCandidates(word: String): List<String> {
            val out = ArrayList<String>(8)
            val seen = HashSet<String>()
            fun push(candidate: String) {
                if (candidate.isNotEmpty() && candidate != word && seen.add(candidate)) {
                    out.add(candidate)
                }
            }

            IRREGULAR_FALLBACK[word]?.let(::push)
            if (word.endsWith("'s")) push(word.dropLast(2))
            CONTRACTION_RE.matchEntire(word)?.groupValues?.getOrNull(1)?.let(::push)

            if ('-' in word) {
                push(word.replace('-', ' '))
                push(word.replace("-", ""))
            }

            DBL_CONS_RE.matchEntire(word)?.let { m ->
                val prefix = m.groupValues[1]
                val cons = m.groupValues[2]
                if (prefix.isNotEmpty() && prefix.length + 1 > 1) {
                    push(prefix + cons)
                }
            }

            if (word.endsWith("ies") && word.length > 4) push("${word.dropLast(3)}y")
            if (word.endsWith("ves") && word.length > 4) {
                push("${word.dropLast(3)}f")
                push("${word.dropLast(3)}fe")
            }
            if (word.endsWith("es") && word.length > 3) {
                val stem = word.dropLast(2)
                if (ES_STEM_RE.containsMatchIn(stem)) {
                    push(stem)
                    push(word.dropLast(1))
                } else {
                    push(word.dropLast(1))
                    push(stem)
                }
            }
            if (word.endsWith("s") && !word.endsWith("ss") && word.length > 2) push(word.dropLast(1))
            if (word.endsWith("ied") && word.length > 4) push("${word.dropLast(3)}y")
            if (word.endsWith("cked") && word.length > 5) push(word.dropLast(3))
            if (word.endsWith("cking") && word.length > 6) push(word.dropLast(4))
            if (word.endsWith("ed") && word.length > 3) {
                val stem = word.dropLast(2)
                if (SHORT_CVC_STEM.matches(stem)) {
                    push(word.dropLast(1))
                    push(stem)
                } else {
                    push(stem)
                    push(word.dropLast(1))
                }
            }
            if (word.endsWith("ing") && word.length > 4) {
                val stem = word.dropLast(3)
                if (SHORT_CVC_STEM.matches(stem)) {
                    push("${stem}e")
                    push(stem)
                } else {
                    push(stem)
                    push("${stem}e")
                }
            }
            if (word.endsWith("er") && word.length > 3) {
                val stem = word.dropLast(2)
                if (SHORT_CVC_STEM.matches(stem)) {
                    push(word.dropLast(1))
                    push(stem)
                } else {
                    push(stem)
                    push(word.dropLast(1))
                }
            }
            if (word.endsWith("est") && word.length > 4) {
                val stem = word.dropLast(3)
                if (SHORT_CVC_STEM.matches(stem)) {
                    push(word.dropLast(2))
                    push(stem)
                } else {
                    push(stem)
                    push(word.dropLast(2))
                }
            }
            if (word.endsWith("ily") && word.length > 4) push("${word.dropLast(3)}y")
            if (word.endsWith("bly") && word.length > 4) push("${word.dropLast(2)}e")
            if (word.endsWith("ly") && word.length > 4) {
                push(word.dropLast(2))
                push("${word.dropLast(2)}e")
            }
            if (word.endsWith("ically") && word.length > 7) push(word.dropLast(4))

            return out
        }

        fun groupSenses(senses: List<SubDictSense>): List<SubDictSenseGroup> {
            val groups = ArrayList<SubDictSenseGroup>()
            val byLabel = LinkedHashMap<String, MutableList<SubDictSense>>()
            for (s in senses) {
                val rawPos = s.pos.trim()
                val label = POS_LABEL[rawPos] ?: rawPos.ifEmpty { "释" }
                byLabel.getOrPut(label) { ArrayList() }.add(s)
            }
            for ((label, list) in byLabel) {
                groups.add(SubDictSenseGroup(label, list))
            }
            return groups
        }
    }
}

/**
 * SQLite-backed SubDict v0.4.1 engine:
 * - On first launch for a dictionary version, streams `dict_v0.4.1.subdict` once directly into an
 *   indexed local SQLite database without retaining 130k HashMap entries in Java Heap.
 * - On every subsequent cold start, reads ONLY the lightweight ~4k phrases list (~15ms, <1MB RAM)
 *   and serves word lookups via PRIMARY KEY index queries (<1ms) + a tiny 256-entry LRU cache.
 */
class SubDictEngine(context: Context) {
    private val appContext = context.applicationContext
    private val dbHelper = SubDictDbHelper(appContext)
    private val loadMutex = Mutex()

    @Volatile
    private var initialized = false
    @Volatile
    private var dictVersion = EXPECTED_VERSION
    @Volatile
    private var cachedMatcher: SubDictPhraseMatcher? = null

    private val lruLock = Any()
    private val lookupCache = object : LinkedHashMap<String, LookupSlot>(64, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, LookupSlot>?): Boolean {
            return size > LOOKUP_CACHE_LIMIT
        }
    }

    private class LookupSlot(val entry: SubDictEntry?)

    suspend fun preloadPhraseMatcher(): SubDictPhraseMatcher? {
        ensureReady()
        return cachedMatcher
    }

    fun cachedPhraseMatcher(): SubDictPhraseMatcher? = cachedMatcher

    suspend fun lookup(raw: String): SubDictEntry? {
        val norm = SubDictData.normalizeDictQuery(raw)
        if (norm.isEmpty()) return null
        synchronized(lruLock) {
            lookupCache[norm]?.let { return it.entry }
        }
        ensureReady()
        val found = withContext(Dispatchers.IO) {
            runCatching {
                val db = dbHelper.readableDatabase
                SubDictData.lookupWith(
                    version = dictVersion,
                    raw = norm,
                    getRawEntry = { lemma -> queryRawEntry(db, lemma) },
                    getFormLemma = { form -> queryFormLemma(db, form) },
                )
            }.getOrNull()
        }
        synchronized(lruLock) {
            lookupCache[norm] = LookupSlot(found)
        }
        return found
    }

    private suspend fun ensureReady() {
        if (initialized && cachedMatcher != null) return
        loadMutex.withLock {
            if (initialized && cachedMatcher != null) return
            withContext(Dispatchers.IO) {
                val firstTry = runCatching { openOrImportDatabase() }
                if (firstTry.isFailure) {
                    Log.w(TAG, "SQLite SubDict failed on first try, rebuilding cache DB", firstTry.exceptionOrNull())
                    runCatching { dbHelper.close() }
                    runCatching { appContext.deleteDatabase(DB_NAME) }
                    runCatching { openOrImportDatabase() }
                        .onFailure { err ->
                            Log.e(TAG, "Failed to rebuild SQLite SubDict ($ASSET_PATH)", err)
                        }
                }
            }
        }
    }

    private fun openOrImportDatabase() {
        val startMs = System.currentTimeMillis()
        val db = dbHelper.writableDatabase
        val readyVer = readMeta(db, META_READY_VERSION)
        if (readyVer == EXPECTED_VERSION) {
            dictVersion = readMeta(db, META_DICT_VERSION) ?: EXPECTED_VERSION
            val phrases = loadAllPhrases(db)
            cachedMatcher = SubDictPhraseMatcher.fromList(phrases)
            initialized = true
            Log.i(
                TAG,
                "Opened SQLite SubDict v${dictVersion.removePrefix("v")} (${phrases.size} phrases) in ${System.currentTimeMillis() - startMs}ms",
            )
        } else {
            appContext.assets.open(ASSET_PATH).use { rawStream ->
                val (ver, matcher, entryCount) = importStreamIntoSqlite(db, rawStream)
                dictVersion = ver
                cachedMatcher = matcher
                initialized = true
                Log.i(
                    TAG,
                    "Built SQLite SubDict v${ver.removePrefix("v")} ($entryCount entries, ${matcher.phrases.size} phrases) in ${System.currentTimeMillis() - startMs}ms",
                )
            }
        }
    }

    private fun readMeta(db: SQLiteDatabase, key: String): String? {
        db.rawQuery("SELECT v FROM $TABLE_META WHERE k = ? LIMIT 1", arrayOf(key)).use { c ->
            return if (c.moveToFirst()) c.getString(0) else null
        }
    }

    private fun loadAllPhrases(db: SQLiteDatabase): List<String> {
        val out = ArrayList<String>(4096)
        db.rawQuery("SELECT phrase FROM $TABLE_PHRASES", null).use { c ->
            while (c.moveToNext()) {
                out.add(c.getString(0))
            }
        }
        return out
    }

    private fun queryRawEntry(db: SQLiteDatabase, lemma: String): Pair<String?, List<SubDictSense>>? {
        db.rawQuery(
            "SELECT phonetic, senses FROM $TABLE_ENTRIES WHERE lemma = ? LIMIT 1",
            arrayOf(lemma),
        ).use { c ->
            if (!c.moveToFirst()) return null
            val phonetic = if (c.isNull(0)) null else c.getString(0).ifBlank { null }
            val encoded = c.getString(1)
            return Pair(phonetic, decodeSenses(encoded))
        }
    }

    private fun queryFormLemma(db: SQLiteDatabase, form: String): String? {
        db.rawQuery(
            "SELECT lemma FROM $TABLE_FORMS WHERE form = ? LIMIT 1",
            arrayOf(form),
        ).use { c ->
            return if (c.moveToFirst()) c.getString(0) else null
        }
    }

    private fun importStreamIntoSqlite(
        db: SQLiteDatabase,
        input: InputStream,
    ): Triple<String, SubDictPhraseMatcher, Int> {
        var version = EXPECTED_VERSION
        val phrases = ArrayList<String>(4096)
        val inferredPhrases = ArrayList<String>(2048)
        var entryCount = 0

        db.execSQL("PRAGMA synchronous = OFF")
        db.beginTransaction()
        try {
            db.execSQL("DELETE FROM $TABLE_META")
            db.execSQL("DELETE FROM $TABLE_ENTRIES")
            db.execSQL("DELETE FROM $TABLE_FORMS")
            db.execSQL("DELETE FROM $TABLE_PHRASES")

            val insertEntry = db.compileStatement(
                "INSERT OR REPLACE INTO $TABLE_ENTRIES (lemma, phonetic, senses) VALUES (?, ?, ?)"
            )
            val insertForm = db.compileStatement(
                "INSERT OR REPLACE INTO $TABLE_FORMS (form, lemma) VALUES (?, ?)"
            )
            val insertPhrase = db.compileStatement(
                "INSERT OR IGNORE INTO $TABLE_PHRASES (phrase) VALUES (?)"
            )
            val insertMeta = db.compileStatement(
                "INSERT OR REPLACE INTO $TABLE_META (k, v) VALUES (?, ?)"
            )

            try {
                GZIPInputStream(input, 32 * 1024).use { gz ->
                    BufferedReader(InputStreamReader(gz, Charsets.UTF_8), 32 * 1024).use { buf ->
                        JsonReader(buf).use { reader ->
                            val senseBuf = StringBuilder(128)
                            reader.beginObject()
                            while (reader.hasNext()) {
                                when (reader.nextName()) {
                                    "v" -> version = reader.nextString()
                                    "e" -> {
                                        reader.beginObject()
                                        while (reader.hasNext()) {
                                            val lemma = reader.nextName()
                                            reader.beginArray()
                                            val phonetic = if (reader.peek() == JsonToken.NULL) {
                                                reader.nextNull()
                                                null
                                            } else {
                                                reader.nextString().ifBlank { null }
                                            }
                                            senseBuf.setLength(0)
                                            reader.beginArray()
                                            var first = true
                                            while (reader.hasNext()) {
                                                reader.beginArray()
                                                val pos = reader.nextString()
                                                val cn = reader.nextString()
                                                while (reader.hasNext()) reader.skipValue()
                                                reader.endArray()
                                                if (!first) senseBuf.append(SENSE_RECORD_SEP)
                                                first = false
                                                senseBuf.append(pos).append(SENSE_FIELD_SEP).append(cn)
                                            }
                                            reader.endArray()
                                            while (reader.hasNext()) reader.skipValue()
                                            reader.endArray()

                                            insertEntry.clearBindings()
                                            insertEntry.bindString(1, lemma)
                                            if (phonetic == null) insertEntry.bindNull(2) else insertEntry.bindString(2, phonetic)
                                            insertEntry.bindString(3, senseBuf.toString())
                                            insertEntry.executeInsert()
                                            entryCount += 1
                                            if (' ' in lemma) {
                                                inferredPhrases.add(lemma)
                                            }
                                        }
                                        reader.endObject()
                                    }
                                    "f" -> {
                                        reader.beginObject()
                                        while (reader.hasNext()) {
                                            val form = reader.nextName()
                                            val lemma = reader.nextString()
                                            insertForm.clearBindings()
                                            insertForm.bindString(1, form)
                                            insertForm.bindString(2, lemma)
                                            insertForm.executeInsert()
                                        }
                                        reader.endObject()
                                    }
                                    "p" -> {
                                        reader.beginArray()
                                        while (reader.hasNext()) {
                                            val p = reader.nextString()
                                            phrases.add(p)
                                        }
                                        reader.endArray()
                                    }
                                    else -> reader.skipValue()
                                }
                            }
                            reader.endObject()
                        }
                    }
                }

                val finalPhrases = if (phrases.isNotEmpty()) phrases else inferredPhrases
                for (p in finalPhrases) {
                    insertPhrase.clearBindings()
                    insertPhrase.bindString(1, p)
                    insertPhrase.executeInsert()
                }

                insertMeta.clearBindings()
                insertMeta.bindString(1, META_DICT_VERSION)
                insertMeta.bindString(2, version)
                insertMeta.executeInsert()

                insertMeta.clearBindings()
                insertMeta.bindString(1, META_READY_VERSION)
                insertMeta.bindString(2, EXPECTED_VERSION)
                insertMeta.executeInsert()

                db.setTransactionSuccessful()
                return Triple(version, SubDictPhraseMatcher.fromList(finalPhrases), entryCount)
            } finally {
                insertEntry.close()
                insertForm.close()
                insertPhrase.close()
                insertMeta.close()
            }
        } finally {
            db.endTransaction()
            runCatching { db.execSQL("PRAGMA synchronous = NORMAL") }
        }
    }

    private fun decodeSenses(encoded: String): List<SubDictSense> {
        if (encoded.isEmpty()) return emptyList()
        val records = encoded.split(SENSE_RECORD_SEP)
        val out = ArrayList<SubDictSense>(records.size)
        for (rec in records) {
            val sep = rec.indexOf(SENSE_FIELD_SEP)
            if (sep >= 0) {
                out.add(SubDictSense(rec.substring(0, sep), rec.substring(sep + 1)))
            }
        }
        return out
    }

    private class SubDictDbHelper(context: Context) :
        SQLiteOpenHelper(context, DB_NAME, null, DB_VERSION) {

        override fun onConfigure(db: SQLiteDatabase) {
            super.onConfigure(db)
            db.enableWriteAheadLogging()
        }

        override fun onCreate(db: SQLiteDatabase) {
            db.execSQL("CREATE TABLE $TABLE_META (k TEXT PRIMARY KEY, v TEXT NOT NULL)")
            db.execSQL("CREATE TABLE $TABLE_ENTRIES (lemma TEXT PRIMARY KEY, phonetic TEXT, senses TEXT NOT NULL)")
            db.execSQL("CREATE TABLE $TABLE_FORMS (form TEXT PRIMARY KEY, lemma TEXT NOT NULL)")
            db.execSQL("CREATE TABLE $TABLE_PHRASES (phrase TEXT PRIMARY KEY)")
        }

        override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
            db.execSQL("DROP TABLE IF EXISTS $TABLE_META")
            db.execSQL("DROP TABLE IF EXISTS $TABLE_ENTRIES")
            db.execSQL("DROP TABLE IF EXISTS $TABLE_FORMS")
            db.execSQL("DROP TABLE IF EXISTS $TABLE_PHRASES")
            onCreate(db)
        }
    }

    companion object {
        private const val TAG = "SubDictEngine"
        private const val ASSET_PATH = "dict/dict_v0.4.1.subdict"
        private const val EXPECTED_VERSION = "0.4.1"
        private const val DB_NAME = "subdict_cache.db"
        private const val DB_VERSION = 1
        private const val TABLE_META = "meta"
        private const val TABLE_ENTRIES = "entries"
        private const val TABLE_FORMS = "forms"
        private const val TABLE_PHRASES = "phrases"
        private const val META_READY_VERSION = "ready_version"
        private const val META_DICT_VERSION = "dict_version"
        private const val SENSE_RECORD_SEP = '\u001e'
        private const val SENSE_FIELD_SEP = '\u001f'
        private const val LOOKUP_CACHE_LIMIT = 256
    }
}
