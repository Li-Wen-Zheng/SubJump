package com.subjump.tablet.viewmodel

import com.subjump.tablet.data.AiExplainCacheStore
import com.subjump.tablet.data.SubDictData
import com.subjump.tablet.data.SubDictEngine
import com.subjump.tablet.data.VocabRepository
import com.subjump.tablet.model.AiExplainMode
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.SubtitleCue
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.VocabItem
import com.subjump.tablet.model.WordLookupResult
import com.subjump.tablet.network.AiApiClient
import com.subjump.tablet.webview.YouTubeWebViewController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Isolated coordinator for the floating Word Lookup & AI Sentence Breakdown Inspector:
 * backs AI markdown explanations with both a fast in-memory LRU and SQLite [AiExplainCacheStore].
 */
internal class InspectorCoordinator(
    private val scope: CoroutineScope,
    private val subDict: SubDictEngine,
    private val apiClient: AiApiClient,
    private val aiExplainCacheStore: AiExplainCacheStore,
    private val vocabRepository: VocabRepository,
    private val getSettings: () -> AppSettings,
    private val getPlayback: () -> PlaybackState,
    private val getPlaybackTimeSec: () -> Double,
    private val getActiveScreen: () -> AppScreen,
    private val getCues: () -> List<SubtitleCue>,
    private val getTranslations: () -> Map<Int, String>,
    private val getWebController: () -> YouTubeWebViewController?,
    private val refreshDueClock: () -> Unit,
    private val showToast: (String) -> Unit,
) {
    private val _inspector = MutableStateFlow<InspectorState?>(null)
    val inspector: StateFlow<InspectorState?> = _inspector.asStateFlow()

    private val aiExplainMemoryCache = object : LinkedHashMap<String, String>(48, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean = size > 48
    }

    private val inspectorBackStack = ArrayDeque<InspectorState>()
    private var inspectorJob: Job? = null
    private var lookupAiJob: Job? = null
    private var pausedByInspector = false

    fun clearPausedFlag() {
        pausedByInspector = false
    }

    fun clearImmediate() {
        pausedByInspector = false
        inspectorJob?.cancel()
        lookupAiJob?.cancel()
        inspectorBackStack.clear()
        _inspector.value = null
    }

    fun dismiss(allowAutoResume: Boolean = true) {
        val pb = getPlayback()
        val shouldResume = allowAutoResume &&
            pausedByInspector &&
            getSettings().autoResumeAfterLookup &&
            getActiveScreen() == AppScreen.WATCH &&
            pb.isWatchPage
        pausedByInspector = false
        inspectorJob?.cancel()
        lookupAiJob?.cancel()
        inspectorBackStack.clear()
        _inspector.value = null
        if (shouldResume) {
            getWebController()?.play()
        }
    }

    fun popBack(): Boolean {
        val prev = inspectorBackStack.removeLastOrNull() ?: return false
        inspectorJob?.cancel()
        lookupAiJob?.cancel()
        val existingLower = vocabRepository.items.value.map { it.term.lowercase() }.toSet()
        _inspector.value = when (prev) {
            is InspectorState.WordLookup -> prev.copy(
                savedTerms = existingLower,
                canGoBack = inspectorBackStack.isNotEmpty(),
            )
            is InspectorState.SentenceExplain -> prev.copy(savedTerms = existingLower)
        }
        return true
    }

    private fun neighborSentence(cue: SubtitleCue?, delta: Int): String? {
        if (cue == null) return null
        return getCues().getOrNull(cue.index + delta)?.text?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun aiWordCacheKey(term: String, sentence: String): String =
        "word.v1|${getSettings().apiModel.trim()}|${term.trim().lowercase()}|${sentence.trim()}"

    private fun aiSentenceCacheKey(mode: AiExplainMode, sentence: String): String =
        "${mode.code}.v6|${getSettings().apiModel.trim()}|${sentence.trim()}"

    private suspend fun readCachedAi(key: String): String? {
        aiExplainMemoryCache[key]?.let { return it }
        val fromDisk = aiExplainCacheStore.get(key)
        if (!fromDisk.isNullOrBlank()) {
            aiExplainMemoryCache[key] = fromDisk
        }
        return fromDisk
    }

    private suspend fun writeCachedAi(key: String, markdown: String) {
        if (markdown.isBlank()) return
        aiExplainMemoryCache[key] = markdown
        aiExplainCacheStore.put(key, markdown)
    }

    fun clearPersistentCache() {
        aiExplainMemoryCache.clear()
        scope.launch { aiExplainCacheStore.clearAll() }
    }

    fun inspectSelection(
        term: String,
        categoryHint: VocabCategory,
        cue: SubtitleCue?,
        fallbackWord: String? = null,
        pushHistory: Boolean = false,
    ) {
        val clean = term.trim()
        if (clean.isEmpty()) return
        if (pushHistory) {
            _inspector.value?.let { inspectorBackStack.addLast(it) }
        } else {
            inspectorBackStack.clear()
        }
        if (_inspector.value == null) {
            pausedByInspector = false
        }
        if (!getPlayback().paused) {
            pausedByInspector = true
            getWebController()?.pause()
        }
        inspectorJob?.cancel()
        lookupAiJob?.cancel()

        val allVocab = vocabRepository.items.value
        val savedLower = allVocab.map { it.term.lowercase() }.toSet()
        val existingItem = allVocab.firstOrNull { it.term.equals(clean, ignoreCase = true) }
        val sentenceText = cue?.text.orEmpty()
        val cachedAiMem = aiExplainMemoryCache[aiWordCacheKey(clean, sentenceText)]

        _inspector.value = InspectorState.WordLookup(
            term = clean,
            cue = cue,
            category = categoryHint,
            fallbackWord = fallbackWord?.takeIf { !it.equals(clean, ignoreCase = true) },
            loading = true,
            personalGloss = existingItem,
            saved = existingItem != null,
            aiOpen = cachedAiMem != null,
            aiLoading = false,
            aiMarkdown = cachedAiMem.orEmpty(),
            aiFromCache = cachedAiMem != null,
            savedTerms = savedLower,
            canGoBack = inspectorBackStack.isNotEmpty(),
        )

        inspectorJob = scope.launch {
            try {
                val cachedAi = cachedAiMem ?: readCachedAi(aiWordCacheKey(clean, sentenceText))
                val dictEntry = subDict.lookup(clean)
                if (dictEntry != null) {
                    val groups = SubDictData.groupSenses(dictEntry.senses)
                    val sensePairs = groups.map { g ->
                        g.label to SubJumpViewModel.dedupeChineseSenseParts(g.senses.map { it.cn })
                    }
                    val combinedMeaning = sensePairs.joinToString("\n") { (pos, cn) -> "[$pos] $cn" }
                    val detectedCat = when {
                        dictEntry.senses.any { it.pos == "phr" } || dictEntry.lemma.contains(' ') -> VocabCategory.PHRASE
                        else -> categoryHint
                    }
                    val matchedVocab = allVocab.firstOrNull {
                        it.term.equals(dictEntry.lemma, ignoreCase = true) ||
                            it.term.equals(clean, ignoreCase = true)
                    }
                    val cachedLemmaAi = cachedAi ?: readCachedAi(aiWordCacheKey(dictEntry.lemma, sentenceText))
                    val offlineResult = WordLookupResult(
                        term = dictEntry.lemma,
                        category = detectedCat,
                        phonetic = dictEntry.phoneticUs.orEmpty(),
                        partOfSpeech = groups.joinToString("/") { it.label },
                        meaning = combinedMeaning,
                        example = sentenceText,
                        usedAi = false,
                        dictSource = "SubDict v${dictEntry.dictVersion.removePrefix("v")}",
                        senseGroups = sensePairs,
                    )
                    _inspector.update { current ->
                        if (current is InspectorState.WordLookup && current.term == clean) {
                            current.copy(
                                loading = false,
                                category = detectedCat,
                                result = offlineResult,
                                personalGloss = matchedVocab ?: current.personalGloss,
                                error = null,
                                saved = matchedVocab != null,
                                aiOpen = current.aiOpen || cachedLemmaAi != null,
                                aiMarkdown = current.aiMarkdown.ifBlank { cachedLemmaAi.orEmpty() },
                                aiFromCache = current.aiFromCache || cachedLemmaAi != null,
                            )
                        } else current
                    }
                    return@launch
                }

                if (getSettings().hasApiKey) {
                    _inspector.update { current ->
                        if (current is InspectorState.WordLookup && current.term == clean) {
                            current.copy(
                                loading = false,
                                result = WordLookupResult(
                                    term = clean,
                                    category = categoryHint,
                                    meaning = "",
                                    example = sentenceText,
                                    usedAi = false,
                                ),
                                error = null,
                            )
                        } else current
                    }
                    askAiForLookup(forceRegenerate = false)
                } else {
                    val res = apiClient.analyzeSelection(
                        term = clean,
                        categoryHint = categoryHint,
                        sentence = sentenceText,
                        settings = getSettings(),
                    )
                    _inspector.update { current ->
                        if (current is InspectorState.WordLookup && current.term == clean) {
                            current.copy(
                                loading = false,
                                category = res.category,
                                result = res,
                                error = null,
                            )
                        } else current
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _inspector.update { current ->
                    if (current is InspectorState.WordLookup && current.term == clean) {
                        current.copy(
                            loading = false,
                            error = e.message ?: "查询失败",
                        )
                    } else current
                }
            }
        }
    }

    fun askAiForLookup(forceRegenerate: Boolean = false) {
        val current = _inspector.value as? InspectorState.WordLookup ?: return
        val targetWord = current.result?.term?.ifBlank { current.term } ?: current.term
        val sentence = current.cue?.text.orEmpty()
        val cacheKey = aiWordCacheKey(targetWord, sentence)

        lookupAiJob?.cancel()
        lookupAiJob = scope.launch {
            if (!forceRegenerate) {
                val cached = readCachedAi(cacheKey)
                if (!cached.isNullOrBlank()) {
                    _inspector.update { cur ->
                        if (cur is InspectorState.WordLookup && cur.term == current.term) {
                            cur.copy(
                                aiOpen = true,
                                aiLoading = false,
                                aiMarkdown = cached,
                                aiFromCache = true,
                                aiError = null,
                            )
                        } else cur
                    }
                    return@launch
                }
            }

            _inspector.update { cur ->
                if (cur is InspectorState.WordLookup && cur.term == current.term) {
                    cur.copy(
                        aiOpen = true,
                        aiLoading = true,
                        aiError = null,
                        aiFromCache = false,
                    )
                } else cur
            }

            try {
                val md = apiClient.explainWordInContext(
                    word = targetWord,
                    sentence = sentence.ifBlank { targetWord },
                    prevSentence = neighborSentence(current.cue, -1),
                    nextSentence = neighborSentence(current.cue, +1),
                    videoTitle = getPlayback().videoTitle,
                    settings = getSettings(),
                    onStreamUpdate = { partial ->
                        _inspector.update { cur ->
                            if (cur is InspectorState.WordLookup && cur.term == current.term) {
                                cur.copy(
                                    aiOpen = true,
                                    aiLoading = true,
                                    aiMarkdown = partial,
                                    aiError = null,
                                )
                            } else cur
                        }
                    },
                )
                writeCachedAi(cacheKey, md)
                _inspector.update { cur ->
                    if (cur is InspectorState.WordLookup && cur.term == current.term) {
                        cur.copy(
                            aiOpen = true,
                            aiLoading = false,
                            aiMarkdown = md,
                            aiFromCache = false,
                            aiError = null,
                        )
                    } else cur
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _inspector.update { cur ->
                    if (cur is InspectorState.WordLookup && cur.term == current.term) {
                        cur.copy(
                            aiOpen = true,
                            aiLoading = false,
                            aiError = e.message ?: "AI 分析失败",
                        )
                    } else cur
                }
            }
        }
    }

    fun switchToFallbackWord() {
        val current = _inspector.value as? InspectorState.WordLookup ?: return
        val fallback = current.fallbackWord ?: return
        inspectSelection(fallback, VocabCategory.WORD, current.cue, fallbackWord = null, pushHistory = false)
    }

    fun updateCategory(category: VocabCategory) {
        _inspector.update { current ->
            if (current is InspectorState.WordLookup) current.copy(category = category) else current
        }
    }

    fun saveCurrentLookup(customMeaning: String? = null) {
        val state = _inspector.value as? InspectorState.WordLookup ?: return
        val res = state.result
        val cue = state.cue
        val cueZh = cue?.let { getTranslations()[it.index] }.orEmpty()
        val canonicalTerm = res?.term?.trim()?.ifEmpty { null } ?: state.term

        val aiContextGloss = SubJumpViewModel.extractAiContextGloss(state.aiMarkdown)
        val firstDictSense = res?.senseGroups?.firstOrNull()?.second?.split('；', ';')?.take(2)?.joinToString("；").orEmpty()
        val resolvedMeaning = customMeaning?.trim()?.ifEmpty { null }
            ?: aiContextGloss.ifBlank { null }
            ?: firstDictSense.ifBlank { null }
            ?: res?.meaning.orEmpty()

        val notes = buildString {
            if (res != null && res.senseGroups.size > 1) {
                append(res.senseGroups.joinToString("\n") { (p, cn) -> "[$p] $cn" })
            } else if (state.aiMarkdown.isNotBlank() && aiContextGloss.isBlank()) {
                append(state.aiMarkdown.take(260))
            }
        }

        val pb = getPlayback()
        val item = VocabItem(
            term = canonicalTerm,
            category = state.category,
            phonetic = res?.phonetic.orEmpty(),
            meaning = resolvedMeaning,
            usageNotes = notes,
            exampleSentence = cue?.text?.ifBlank { res?.example.orEmpty() } ?: res?.example.orEmpty(),
            exampleTranslation = cueZh,
            videoId = pb.videoId.orEmpty(),
            videoTitle = pb.videoTitle,
            timestampSec = cue?.start ?: getPlaybackTimeSec(),
        )
        scope.launch {
            vocabRepository.saveItem(item)
            refreshDueClock()
            _inspector.update { cur ->
                if (cur is InspectorState.WordLookup && cur.term == state.term) {
                    cur.copy(
                        saved = true,
                        personalGloss = item,
                        savedTerms = cur.savedTerms + canonicalTerm.lowercase(),
                    )
                } else cur
            }
            showToast("已加入复习：「$canonicalTerm」")
        }
    }

    fun extractSentenceExpressions(
        cue: SubtitleCue,
        mode: AiExplainMode = AiExplainMode.WORD_BY_WORD,
        forceRegenerate: Boolean = false,
    ) {
        if (_inspector.value == null) {
            pausedByInspector = false
        }
        if (!getPlayback().paused) {
            pausedByInspector = true
            getWebController()?.pause()
        }
        inspectorBackStack.clear()
        inspectorJob?.cancel()
        lookupAiJob?.cancel()

        val existingLower = vocabRepository.items.value.map { it.term.lowercase() }.toSet()
        val cacheKey = aiSentenceCacheKey(mode, cue.text)

        _inspector.value = InspectorState.SentenceExplain(
            cue = cue,
            mode = mode,
            loading = true,
            savedTerms = existingLower,
        )
        inspectorJob = scope.launch {
            if (!forceRegenerate) {
                val cached = readCachedAi(cacheKey)
                if (!cached.isNullOrBlank()) {
                    _inspector.value = InspectorState.SentenceExplain(
                        cue = cue,
                        mode = mode,
                        loading = false,
                        markdown = cached,
                        fromCache = true,
                        savedTerms = existingLower,
                    )
                    return@launch
                }
            }
            try {
                val md = apiClient.explainSentence(
                    sentence = cue.text,
                    prevSentence = neighborSentence(cue, -1),
                    nextSentence = neighborSentence(cue, +1),
                    videoTitle = getPlayback().videoTitle,
                    mode = mode,
                    settings = getSettings(),
                    onStreamUpdate = { partial ->
                        _inspector.update { current ->
                            if (current is InspectorState.SentenceExplain && current.cue.id == cue.id && current.mode == mode) {
                                current.copy(loading = true, markdown = partial, fromCache = false, error = null)
                            } else current
                        }
                    },
                )
                writeCachedAi(cacheKey, md)
                _inspector.update { current ->
                    if (current is InspectorState.SentenceExplain && current.cue.id == cue.id && current.mode == mode) {
                        current.copy(loading = false, markdown = md, fromCache = false, error = null)
                    } else current
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _inspector.update { current ->
                    if (current is InspectorState.SentenceExplain && current.cue.id == cue.id && current.mode == mode) {
                        current.copy(loading = false, error = e.message ?: "拆解失败")
                    } else current
                }
            }
        }
    }

    fun switchSentenceExplainMode(mode: AiExplainMode) {
        val current = _inspector.value as? InspectorState.SentenceExplain ?: return
        if (current.mode == mode && !current.loading) return
        extractSentenceExpressions(current.cue, mode = mode, forceRegenerate = false)
    }

    fun regenerateSentenceExplain() {
        val current = _inspector.value as? InspectorState.SentenceExplain ?: return
        extractSentenceExpressions(current.cue, mode = current.mode, forceRegenerate = true)
    }

    fun lookupTermFromAi(term: String, cue: SubtitleCue?) {
        val clean = term.trim()
        if (clean.isEmpty()) return
        val cat = if (clean.contains(' ')) VocabCategory.PHRASE else VocabCategory.WORD
        inspectSelection(clean, cat, cue, fallbackWord = null, pushHistory = true)
    }

    fun saveTermFromAi(term: String, gloss: String, cue: SubtitleCue?) {
        val clean = term.trim()
        if (clean.isEmpty()) return
        val cat = when {
            clean.contains("...") || clean.contains("sb") || clean.contains("sth") -> VocabCategory.COLLOCATION
            clean.contains(' ') -> VocabCategory.PHRASE
            else -> VocabCategory.WORD
        }
        val cueZh = cue?.let { getTranslations()[it.index] }.orEmpty()
        scope.launch {
            val dictEntry = runCatching { subDict.lookup(clean) }.getOrNull()
            val fallbackMeaning = dictEntry?.senses?.firstOrNull()?.cn.orEmpty()
            val pb = getPlayback()
            val item = VocabItem(
                term = clean,
                category = cat,
                phonetic = dictEntry?.phoneticUs.orEmpty(),
                meaning = gloss.trim().ifBlank { fallbackMeaning },
                exampleSentence = cue?.text.orEmpty(),
                exampleTranslation = cueZh,
                videoId = pb.videoId.orEmpty(),
                videoTitle = pb.videoTitle,
                timestampSec = cue?.start ?: getPlaybackTimeSec(),
            )
            vocabRepository.saveItem(item)
            refreshDueClock()
            _inspector.update { cur ->
                when (cur) {
                    is InspectorState.SentenceExplain -> cur.copy(savedTerms = cur.savedTerms + clean.lowercase())
                    is InspectorState.WordLookup -> cur.copy(savedTerms = cur.savedTerms + clean.lowercase())
                    null -> null
                }
            }
            showToast("已加入复习：「$clean」")
        }
    }
}
