package com.subjump.tablet.viewmodel

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.subjump.tablet.audio.TtsSpeaker
import com.subjump.tablet.data.GlideSrsScheduler
import com.subjump.tablet.data.RulesState
import com.subjump.tablet.data.SettingsStore
import com.subjump.tablet.data.Sm2Scheduler
import com.subjump.tablet.data.SubDictData
import com.subjump.tablet.data.SubDictEngine
import com.subjump.tablet.data.SubDictPhraseMatcher
import com.subjump.tablet.data.TranslationCacheStore
import com.subjump.tablet.data.VocabRepository
import com.subjump.tablet.data.YouTubeRulesManager
import com.subjump.tablet.model.AiExplainMode
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.ExtractedExpression
import com.subjump.tablet.model.LastWatchedVideo
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.ReviewAutoPlayMode
import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.ReviewRating
import com.subjump.tablet.model.SubtitleCue
import com.subjump.tablet.model.SubtitleLoadStatus
import com.subjump.tablet.model.SubtitleTrack
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.VocabItem
import com.subjump.tablet.model.WordLookupResult
import com.subjump.tablet.model.WordProgressState
import com.subjump.tablet.network.AiApiClient
import com.subjump.tablet.ui.theme.paletteForTheme
import com.subjump.tablet.webview.YouTubeWebViewController
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

enum class AppScreen {
    WATCH,
    REVIEW,
    SETTINGS,
}

sealed class InspectorState {
    data class WordLookup(
        val term: String,
        val cue: SubtitleCue?,
        val category: VocabCategory,
        val fallbackWord: String? = null,
        val loading: Boolean = true,
        val result: WordLookupResult? = null,
        val personalGloss: VocabItem? = null,
        val error: String? = null,
        val saved: Boolean = false,
        val aiOpen: Boolean = false,
        val aiLoading: Boolean = false,
        val aiMarkdown: String = "",
        val aiFromCache: Boolean = false,
        val aiError: String? = null,
        val savedTerms: Set<String> = emptySet(),
        val canGoBack: Boolean = false,
    ) : InspectorState()

    data class SentenceExplain(
        val cue: SubtitleCue,
        val mode: AiExplainMode = AiExplainMode.WORD_BY_WORD,
        val loading: Boolean = true,
        val markdown: String = "",
        val fromCache: Boolean = false,
        val savedTerms: Set<String> = emptySet(),
        val error: String? = null,
    ) : InspectorState()
}

data class ApiTestState(
    val testing: Boolean = false,
    val message: String? = null,
    val success: Boolean? = null,
)

class SubJumpViewModel(application: Application) : AndroidViewModel(application) {
    val settingsStore = SettingsStore(application)
    val vocabRepository = VocabRepository(application)
    val translationCacheStore = TranslationCacheStore(application)
    val subDict = SubDictEngine(application)
    val rulesManager = YouTubeRulesManager(application)
    val apiClient = AiApiClient()
    val ttsSpeaker = TtsSpeaker(application)

    private var webController: YouTubeWebViewController? = null

    val settings: StateFlow<AppSettings> = settingsStore.settings
    val rulesState: StateFlow<RulesState> = rulesManager.state
    val lastWatched: StateFlow<LastWatchedVideo?> = settingsStore.lastWatched
    val vocabItems: StateFlow<List<VocabItem>> = vocabRepository.items

    private val _dueClockTick = MutableStateFlow(System.currentTimeMillis())

    val dueCount: StateFlow<Int> = combine(vocabItems, _dueClockTick) { list, now ->
        list.count { !it.mastered && it.nextReviewAt <= now }
    }.stateIn(viewModelScope, SharingStarted.Eagerly, 0)

    /** Pre-lowercased vocabulary set computed off the main thread so SubtitlePanel never allocates in composition. */
    val savedTermsLower: StateFlow<Set<String>> = vocabItems
        .map { list ->
            val set = HashSet<String>(list.size * 2)
            for (item in list) set.add(item.term.lowercase())
            set.toSet()
        }
        .flowOn(Dispatchers.Default)
        .stateIn(viewModelScope, SharingStarted.Eagerly, emptySet())

    private val _canGoBack = MutableStateFlow(false)
    val canGoBack: StateFlow<Boolean> = _canGoBack.asStateFlow()

    private val _activeScreen = MutableStateFlow(AppScreen.WATCH)
    val activeScreen: StateFlow<AppScreen> = _activeScreen.asStateFlow()

    private val _currentWebPath = MutableStateFlow("/")
    val currentWebPath: StateFlow<String> = _currentWebPath.asStateFlow()

    private val _showWebHeader = MutableStateFlow(false)
    val showWebHeader: StateFlow<Boolean> = _showWebHeader.asStateFlow()

    private val _continueBannerDismissed = MutableStateFlow(false)
    val continueBannerDismissed: StateFlow<Boolean> = _continueBannerDismissed.asStateFlow()

    private val _pageLoadProgress = MutableStateFlow(100)
    val pageLoadProgress: StateFlow<Int> = _pageLoadProgress.asStateFlow()

    /** Holds the monochrome startup skeleton until YouTube Home is dark-styled & clutter-swept. */
    private val _initialHomeReady = MutableStateFlow(false)
    val initialHomeReady: StateFlow<Boolean> = _initialHomeReady.asStateFlow()

    /** Brief placeholder veil when entering /watch so raw desktop watch clutter never flashes. */
    private val _watchTransitioning = MutableStateFlow(false)
    val watchTransitioning: StateFlow<Boolean> = _watchTransitioning.asStateFlow()

    private val _playback = MutableStateFlow(
        PlaybackState(
            studyMode = settings.value.defaultStudyMode,
            showVideoOverlay = settings.value.showVideoOverlay,
            showTranslations = settings.value.autoTranslate,
        )
    )
    val playback: StateFlow<PlaybackState> = _playback.asStateFlow()

    /** Isolated playback clock flow so time ticks never recompose SubJumpAppRoot, SubtitlePanel, or ControlDock buttons. */
    private val _playbackTimeSec = MutableStateFlow(0.0)
    val playbackTimeSec: StateFlow<Double> = _playbackTimeSec.asStateFlow()

    /** Isolated high-frequency word highlight flow so word ticks only recompose the single active CueCard. */
    private val _wordProgress = MutableStateFlow(WordProgressState())
    val wordProgress: StateFlow<WordProgressState> = _wordProgress.asStateFlow()

    private val _phraseMatcher = MutableStateFlow<SubDictPhraseMatcher?>(null)
    val phraseMatcher: StateFlow<SubDictPhraseMatcher?> = _phraseMatcher.asStateFlow()

    private val _tracks = MutableStateFlow<List<SubtitleTrack>>(emptyList())
    val tracks: StateFlow<List<SubtitleTrack>> = _tracks.asStateFlow()

    private val _activeTrackId = MutableStateFlow<String?>(null)
    val activeTrackId: StateFlow<String?> = _activeTrackId.asStateFlow()

    private val _trackLanguage = MutableStateFlow("en")
    val trackLanguage: StateFlow<String> = _trackLanguage.asStateFlow()

    private val _cues = MutableStateFlow<List<SubtitleCue>>(emptyList())
    val cues: StateFlow<List<SubtitleCue>> = _cues.asStateFlow()

    private val _translations = MutableStateFlow<Map<Int, String>>(emptyMap())
    val translations: StateFlow<Map<Int, String>> = _translations.asStateFlow()

    private val _subtitleStatus = MutableStateFlow(SubtitleLoadStatus.IDLE)
    val subtitleStatus: StateFlow<SubtitleLoadStatus> = _subtitleStatus.asStateFlow()

    private val _subtitleMessage = MutableStateFlow("")
    val subtitleMessage: StateFlow<String> = _subtitleMessage.asStateFlow()

    private val _translateError = MutableStateFlow<String?>(null)
    val translateError: StateFlow<String?> = _translateError.asStateFlow()

    private val _isTranslating = MutableStateFlow(false)
    val isTranslating: StateFlow<Boolean> = _isTranslating.asStateFlow()

    private val _inspector = MutableStateFlow<InspectorState?>(null)
    val inspector: StateFlow<InspectorState?> = _inspector.asStateFlow()

    private val _apiTestState = MutableStateFlow(ApiTestState())
    val apiTestState: StateFlow<ApiTestState> = _apiTestState.asStateFlow()

    private val _translateTestState = MutableStateFlow(ApiTestState())
    val translateTestState: StateFlow<ApiTestState> = _translateTestState.asStateFlow()

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    // Bounded in-memory LRU mirrored to SQLite TranslationCacheStore for instant repeat video loads
    private val translationCache = object : LinkedHashMap<String, MutableMap<Int, String>>(24, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, MutableMap<Int, String>>?): Boolean {
            return size > 20
        }
    }
    // Bounded in-memory LRU for AI explain / word-in-context results (Glide-style prompt cache)
    private val aiExplainCache = object : LinkedHashMap<String, String>(48, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean = size > 48
    }
    private val inspectorBackStack = ArrayDeque<InspectorState>()
    private var inspectorJob: Job? = null
    private var lookupAiJob: Job? = null
    private var translationJob: Job? = null
    private var toastJob: Job? = null
    private var watchTransitionJob: Job? = null
    private var pausedByInspector = false

    init {
        viewModelScope.launch {
            vocabRepository.refresh()
        }
        // Only loads lightweight ~4k phrase index from SQLite (~15ms, <1MB RAM) — zero cold-start GC stall
        viewModelScope.launch {
            _phraseMatcher.value = subDict.preloadPhraseMatcher()
        }
        // Background 6h-throttled check for YouTube DOM/caption hot-update rules (zero startup delay)
        viewModelScope.launch {
            delay(2_500L)
            if (rulesManager.checkForUpdates(force = false)) {
                webController?.setRules(rulesManager.currentRulesJson())
            }
        }
        // Safety deadline so cold-start skeleton NEVER stalls even on slow/offline networks
        viewModelScope.launch {
            delay(2_400L)
            _initialHomeReady.value = true
        }
        // Periodic 60s heartbeat so due review badges (e.g. 10-min "Again" cards) refresh automatically
        viewModelScope.launch {
            while (isActive) {
                delay(60_000L)
                _dueClockTick.value = System.currentTimeMillis()
            }
        }
    }

    fun refreshDueClock() {
        _dueClockTick.value = System.currentTimeMillis()
    }

    fun updateCanGoBack(value: Boolean) {
        _canGoBack.value = value
    }

    private var landscapeWindow = true

    fun updateWindowOrientation(isLandscape: Boolean) {
        if (landscapeWindow == isLandscape) return
        landscapeWindow = isLandscape
        pushOverlayConfig()
    }

    fun attachWebController(controller: YouTubeWebViewController, isLandscape: Boolean) {
        landscapeWindow = isLandscape
        webController = controller
        pushSettingsToBridge(settings.value)
    }

    fun updatePageLoadProgress(progress: Int) {
        val clamped = progress.coerceIn(0, 100)
        _pageLoadProgress.value = clamped
        if (clamped >= 100 && !_initialHomeReady.value) {
            viewModelScope.launch {
                delay(60L)
                _initialHomeReady.value = true
            }
        }
    }

    fun showToast(message: String) {
        toastJob?.cancel()
        _toastMessage.value = message
        toastJob = viewModelScope.launch {
            delay(2400)
            _toastMessage.value = null
        }
    }

    fun navigateTo(screen: AppScreen) {
        refreshDueClock()
        if (screen != AppScreen.WATCH) {
            pausedByInspector = false
            persistCurrentWatchProgress(force = true)
            if (!_playback.value.paused && _playback.value.isWatchPage) {
                webController?.pause()
            }
        }
        _activeScreen.value = screen
    }

    fun dismissInspector(allowAutoResume: Boolean = true) {
        val shouldResume = allowAutoResume &&
            pausedByInspector &&
            settings.value.autoResumeAfterLookup &&
            _activeScreen.value == AppScreen.WATCH &&
            _playback.value.isWatchPage
        pausedByInspector = false
        inspectorJob?.cancel()
        lookupAiJob?.cancel()
        inspectorBackStack.clear()
        _inspector.value = null
        if (shouldResume) {
            webController?.play()
        }
    }

    fun popInspectorBack(): Boolean {
        val prev = inspectorBackStack.removeLastOrNull() ?: return false
        inspectorJob?.cancel()
        lookupAiJob?.cancel()
        val existingLower = vocabItems.value.map { it.term.lowercase() }.toSet()
        _inspector.value = when (prev) {
            is InspectorState.WordLookup -> prev.copy(
                savedTerms = existingLower,
                canGoBack = inspectorBackStack.isNotEmpty(),
            )
            is InspectorState.SentenceExplain -> prev.copy(savedTerms = existingLower)
        }
        return true
    }

    /**
     * Direct structured JSONObject handler: avoids double JSON serialization and coroutine/dispatcher
     * hops on 30Hz `wordProgress` & `playback` ticks. Heavy `subtitlesLoaded` still parses on Dispatchers.Default.
     */
    fun handleBridgeMessage(json: JSONObject) {
        when (json.optString("type")) {
            "timeTick" -> {
                val t = json.optDouble("currentTime", _playbackTimeSec.value)
                if (_playbackTimeSec.value != t) _playbackTimeSec.value = t
            }
            "wordProgress" -> handleWordProgress(json)
            "playback" -> handlePlaybackTick(json)
            "bridgeReady" -> pushSettingsToBridge(settings.value)
            "homeReady" -> _initialHomeReady.value = true
            "watchEntering" -> triggerWatchTransitionVeil()
            "watchReady" -> clearWatchTransitionVeil()
            "pageState" -> handlePageState(json)
            "subtitleStatus" -> handleSubtitleStatus(json)
            "subtitlesLoaded" -> {
                viewModelScope.launch {
                    handleSubtitlesLoaded(json)
                }
            }
            "wordTapped" -> handleOverlayWordTapped(json)
            "pullRefresh" -> reloadWebPage()
            "fallbackLoadHome" -> webController?.loadHomeHard()
            "fallbackLoadUrl" -> {
                val url = json.optString("url")
                if (url.startsWith("https://")) {
                    webController?.loadUrl(url)
                }
            }
        }
    }

    private fun triggerWatchTransitionVeil() {
        watchTransitionJob?.cancel()
        _watchTransitioning.value = true
        watchTransitionJob = viewModelScope.launch {
            delay(550L)
            _watchTransitioning.value = false
        }
    }

    private fun clearWatchTransitionVeil() {
        watchTransitionJob?.cancel()
        watchTransitionJob = viewModelScope.launch {
            delay(60L)
            _watchTransitioning.value = false
        }
    }

    private fun persistCurrentWatchProgress(force: Boolean = false) {
        val cur = _playback.value
        val vid = cur.videoId ?: return
        if (!cur.isWatchPage || cur.isAd) return
        val time = _playbackTimeSec.value
        if (force || time >= 1.5) {
            settingsStore.saveLastWatched(
                videoId = vid,
                title = cur.videoTitle,
                timestampSec = time,
                durationSec = cur.duration,
                force = force,
            )
        }
    }

    private fun handlePageState(json: JSONObject) {
        val prev = _playback.value
        val isWatch = json.optBoolean("isWatchPage", false)
        val url = json.optString("url", prev.currentUrl)
        val path = json.optString("path").ifBlank { extractPathFromUrl(url) }
        val videoId = json.optString("videoId").ifBlank { null }
        val title = json.optString("title", "")
        val videoChanged = videoId != prev.videoId

        // Persist progress of the video we just left before resetting clock
        if (prev.isWatchPage && (!isWatch || videoChanged)) {
            persistCurrentWatchProgress(force = true)
            pausedByInspector = false
        }

        _currentWebPath.value = path

        _playback.update {
            it.copy(
                currentUrl = url,
                isWatchPage = isWatch,
                duration = if (videoChanged || !isWatch) 0.0 else it.duration,
                videoId = videoId,
                videoTitle = title,
                studyMode = if (!isWatch) settings.value.defaultStudyMode else it.studyMode,
                activeCueIndex = if (videoChanged || !isWatch) -1 else it.activeCueIndex,
                loopCue = if (videoChanged || !isWatch) false else it.loopCue,
                loopCueIndex = if (videoChanged || !isWatch) -1 else it.loopCueIndex,
            )
        }

        if (isWatch && !videoId.isNullOrBlank()) {
            _continueBannerDismissed.value = false
            if (title.isNotBlank()) {
                settingsStore.saveLastWatched(videoId, title, if (videoChanged) 0.0 else _playbackTimeSec.value)
            }
        }

        if (!isWatch) {
            clearWatchTransitionVeil()
        }
        if (!isWatch || videoChanged) {
            translationJob?.cancel()
            _playbackTimeSec.value = 0.0
            _wordProgress.value = WordProgressState()
            _tracks.value = emptyList()
            _activeTrackId.value = null
            _cues.value = emptyList()
            _translations.value = emptyMap()
            _translateError.value = null
            _subtitleStatus.value = if (isWatch) SubtitleLoadStatus.LOADING else SubtitleLoadStatus.IDLE
            _subtitleMessage.value = if (isWatch) "正在加载字幕…" else ""
        }
    }

    private fun extractPathFromUrl(url: String): String =
        runCatching {
            val uri = Uri.parse(url)
            val p = uri.path.orEmpty().ifEmpty { "/" }
            val q = uri.encodedQuery
            if (q.isNullOrBlank()) p else "$p?$q"
        }.getOrDefault("/")

    private fun handleSubtitleStatus(json: JSONObject) {
        val status = json.optString("status")
        val msg = json.optString("message")
        _subtitleMessage.value = msg
        _subtitleStatus.value = when (status) {
            "loading" -> SubtitleLoadStatus.LOADING
            "error" -> SubtitleLoadStatus.ERROR
            else -> SubtitleLoadStatus.IDLE
        }
    }

    private suspend fun handleSubtitlesLoaded(json: JSONObject) {
        val videoId = json.optString("videoId")
        val title = json.optString("title", _playback.value.videoTitle)
        val status = json.optString("status")
        val message = json.optString("message")
        val activeTrack = json.optString("activeTrackId").ifBlank { null }
        val trackLang = json.optString("trackLanguage").ifBlank { "en" }

        // Parse track & cue arrays off the main thread and hydrate SQLite translation cache in parallel
        val (parsedTracks, parsedCues) = withContext(Dispatchers.Default) {
            val trackArr = json.optJSONArray("tracks")
            val tList = buildList {
                if (trackArr != null) {
                    for (i in 0 until trackArr.length()) {
                        val obj = trackArr.optJSONObject(i) ?: continue
                        add(
                            SubtitleTrack(
                                id = obj.optString("id"),
                                language = obj.optString("language"),
                                label = obj.optString("label"),
                                kind = obj.optString("kind"),
                            )
                        )
                    }
                }
            }

            val cueArr = json.optJSONArray("cues")
            val cList = buildList {
                if (cueArr != null) {
                    for (i in 0 until cueArr.length()) {
                        val obj = cueArr.optJSONObject(i) ?: continue
                        val wt = obj.optString("wt", "")
                        val wordTokens = if (wt.isNotEmpty()) wt.split('\u001f') else emptyList()
                        add(
                            SubtitleCue(
                                index = obj.optInt("index", i),
                                id = obj.optString("id", "c$i"),
                                start = obj.optDouble("start", 0.0),
                                end = obj.optDouble("end", 0.0),
                                text = obj.optString("text", ""),
                                wordTokens = wordTokens,
                            )
                        )
                    }
                }
            }
            tList to cList
        }

        // Ignore stale callback if user already navigated away from this video
        if (videoId.isNotBlank() && _playback.value.videoId != null && _playback.value.videoId != videoId) {
            return
        }

        val cacheKey = translationCacheKey(videoId, activeTrack, settings.value.targetLanguage, parsedCues)

        // Load persistent SQLite cached translations if not yet in memory LRU
        val cachedBucket = translationCache[cacheKey] ?: run {
            val loadedFromDisk = translationCacheStore.load(cacheKey)
            if (loadedFromDisk.isNotEmpty()) {
                translationCache[cacheKey] = loadedFromDisk
                loadedFromDisk
            } else null
        }

        _playback.update { it.copy(videoTitle = title.ifBlank { it.videoTitle }) }
        if (videoId.isNotBlank() && title.isNotBlank()) {
            settingsStore.saveLastWatched(videoId, title, _playbackTimeSec.value, force = false)
        }
        _tracks.value = parsedTracks
        _activeTrackId.value = activeTrack
        _trackLanguage.value = trackLang
        _cues.value = parsedCues
        _subtitleMessage.value = message
        _subtitleStatus.value = when (status) {
            "ready" -> SubtitleLoadStatus.READY
            "empty" -> SubtitleLoadStatus.EMPTY
            "error" -> SubtitleLoadStatus.ERROR
            else -> SubtitleLoadStatus.IDLE
        }
        when (status) {
            "ready" -> rulesManager.reportWatchHealth(healthy = true)
            "error" -> {
                if (rulesManager.reportWatchHealth(healthy = false)) {
                    webController?.setRules(rulesManager.currentRulesJson())
                    showToast("远程规则异常，已自动回滚至内置规则")
                }
            }
        }

        val cachedMap = cachedBucket?.toMap() ?: emptyMap()
        _translations.value = cachedMap
        _translateError.value = null
        webController?.pushTranslations(cachedMap, reset = true)
        pushOverlayConfig()

        if (parsedCues.isNotEmpty() && _playback.value.showTranslations) {
            startBackgroundTranslation(videoId, activeTrack, trackLang, parsedCues)
        }
    }

    private fun handlePlaybackTick(json: JSONObject) {
        val cur = _playback.value
        val time = json.optDouble("currentTime", _playbackTimeSec.value)
        if (_playbackTimeSec.value != time) {
            _playbackTimeSec.value = time
        }

        val nextDuration = json.optDouble("duration", cur.duration)
        val nextPaused = json.optBoolean("paused", cur.paused)
        val nextRate = json.optDouble("playbackRate", cur.playbackRate.toDouble()).toFloat()
        val activeIdx = json.optInt("activeCueIndex", cur.activeCueIndex)
        val nextAd = json.optBoolean("isAd", false)

        // Only emit structural playback updates when low-frequency fields actually change
        if (nextDuration.toInt() != cur.duration.toInt() ||
            nextPaused != cur.paused ||
            nextRate != cur.playbackRate ||
            activeIdx != cur.activeCueIndex ||
            nextAd != cur.isAd
        ) {
            _playback.value = cur.copy(
                duration = nextDuration,
                paused = nextPaused,
                playbackRate = nextRate,
                activeCueIndex = activeIdx,
                isAd = nextAd,
            )
        }

        if (cur.isWatchPage && !nextAd && time >= 2.0 && !cur.videoId.isNullOrBlank()) {
            settingsStore.saveLastWatched(cur.videoId, cur.videoTitle, time, durationSec = nextDuration)
        }

        val activeWord = json.optInt("activeWordIndex", _wordProgress.value.activeWordIndex)
        val passedWords = json.optInt("passedWordCount", _wordProgress.value.passedWordCount)
        val nextWord = WordProgressState(activeIdx, activeWord, passedWords)
        if (_wordProgress.value != nextWord) {
            _wordProgress.value = nextWord
        }
    }

    private fun handleWordProgress(json: JSONObject) {
        if (json.has("currentTime")) {
            val t = json.optDouble("currentTime", _playbackTimeSec.value)
            if (_playbackTimeSec.value != t) _playbackTimeSec.value = t
        }
        val next = WordProgressState(
            activeCueIndex = json.optInt("activeCueIndex", _playback.value.activeCueIndex),
            activeWordIndex = json.optInt("activeWordIndex", -1),
            passedWordCount = json.optInt("passedWordCount", 0),
        )
        if (_wordProgress.value != next) {
            _wordProgress.value = next
        }
    }

    private fun handleOverlayWordTapped(json: JSONObject) {
        val word = json.optString("word").trim()
        if (word.isEmpty()) return
        val cueIdx = json.optInt("cueIndex", _playback.value.activeCueIndex)
        val cue = _cues.value.getOrNull(cueIdx)
        inspectSelection(word, VocabCategory.WORD, cue)
    }

    private fun cueListFingerprint(cues: List<SubtitleCue>): String {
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

    private fun translationCacheKey(
        videoId: String?,
        trackId: String?,
        targetLang: String,
        cues: List<SubtitleCue> = _cues.value,
    ): String =
        "${videoId.orEmpty()}|${trackId.orEmpty()}|$targetLang|${settings.value.sentenceMergeMode.code}|${settings.value.subtitleTranslateEngine.code}|${cueListFingerprint(cues)}"

    fun startBackgroundTranslation(
        videoId: String? = _playback.value.videoId,
        trackId: String? = _activeTrackId.value,
        sourceLang: String = _trackLanguage.value,
        cueList: List<SubtitleCue> = _cues.value,
    ) {
        if (cueList.isEmpty()) return
        val currentSettings = settings.value
        val sourceBase = sourceLang.lowercase().substringBefore('-')
        val targetBase = currentSettings.targetLanguage.lowercase().substringBefore('-')
        if (sourceBase == targetBase) return

        translationJob?.cancel()
        val cacheKey = translationCacheKey(videoId, trackId, currentSettings.targetLanguage, cueList)
        val cacheMap = translationCache.getOrPut(cacheKey) { mutableMapOf() }

        translationJob = viewModelScope.launch {
            // Hydrate from SQLite first if memory bucket is empty
            if (cacheMap.isEmpty()) {
                val disk = translationCacheStore.load(cacheKey)
                if (disk.isNotEmpty()) {
                    cacheMap.putAll(disk)
                    val snapshot = cacheMap.toMap()
                    _translations.value = snapshot
                    webController?.pushTranslations(snapshot, reset = true)
                }
            }

            val pivot = _playback.value.activeCueIndex.coerceAtLeast(0)
            val orderedIndices = (pivot until cueList.size) + (0 until pivot)
            val pending = orderedIndices.filter { !cacheMap.containsKey(it) }
            if (pending.isEmpty()) {
                _isTranslating.value = false
                return@launch
            }

            _isTranslating.value = true
            _translateError.value = null
            var dirtyBatches = 0
            try {
                val batchSize = if (currentSettings.subtitleTranslateEngine.code == "llm_api") 16 else 12

                for (batch in pending.chunked(batchSize)) {
                    if (!_playback.value.showTranslations || !isActive) break
                    val texts = batch.map { cueList[it].text }
                    val translated = apiClient.translateBatch(texts, sourceLang, currentSettings)
                    val delta = HashMap<Int, String>(batch.size)
                    batch.forEachIndexed { idx, cueIdx ->
                        val text = translated.getOrNull(idx).orEmpty().trim()
                        if (text.isNotEmpty()) {
                            cacheMap[cueIdx] = text
                            delta[cueIdx] = text
                        }
                    }
                    if (delta.isNotEmpty()) {
                        val snapshot = cacheMap.toMap()
                        _translations.value = snapshot
                        webController?.pushTranslations(delta, reset = false)
                        dirtyBatches += 1
                        if (dirtyBatches % 2 == 0) {
                            translationCacheStore.save(cacheKey, snapshot)
                        }
                    }
                    delay(180)
                }
                if (cacheMap.isNotEmpty()) {
                    translationCacheStore.save(cacheKey, cacheMap.toMap())
                }
            } catch (e: CancellationException) {
                if (cacheMap.isNotEmpty()) {
                    viewModelScope.launch { translationCacheStore.save(cacheKey, cacheMap.toMap()) }
                }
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

    // ---- Player Controls ----

    private fun safeSeekTimeForCue(cue: SubtitleCue): Double {
        val dur = (cue.end - cue.start).coerceAtLeast(0.0)
        val pad = if (dur > 0.08) minOf(0.035, dur * 0.2) else 0.005
        return (cue.start + pad).coerceAtLeast(0.0)
    }

    fun seekToCue(cue: SubtitleCue) {
        val targetSec = safeSeekTimeForCue(cue)
        // Optimistically sync activeCueIndex & clock immediately so right panel never bounces back to the previous cue
        _playbackTimeSec.value = targetSec
        _playback.update { cur ->
            cur.copy(
                activeCueIndex = cue.index,
                paused = false,
                loopCueIndex = if (cur.loopCue) cue.index else cur.loopCueIndex,
            )
        }
        _wordProgress.value = WordProgressState(activeCueIndex = cue.index, activeWordIndex = -1, passedWordCount = 0)
        webController?.seekToCue(cue.index, targetSec, autoPlay = true)
    }

    fun seekToSeconds(targetSec: Double) {
        val dur = _playback.value.duration
        val clamped = if (dur > 0.0) targetSec.coerceIn(0.0, dur) else targetSec.coerceAtLeast(0.0)
        _playbackTimeSec.value = clamped
        webController?.seekTo(clamped, autoPlay = !_playback.value.paused)
    }

    fun togglePlay() = webController?.togglePlay()
    fun prevCue() = webController?.prevCue()
    fun nextCue() = webController?.nextCue()
    fun replayCue() = webController?.replayCue()

    fun setPlaybackRate(rate: Float) {
        _playback.update { it.copy(playbackRate = rate) }
        webController?.setPlaybackRate(rate)
    }

    fun toggleLoopCue() {
        val next = !_playback.value.loopCue
        val targetIdx = if (next) _playback.value.activeCueIndex else -1
        _playback.update {
            it.copy(
                loopCue = next,
                loopCueIndex = targetIdx,
                autoPause = if (next) false else it.autoPause,
            )
        }
        webController?.setLoopCue(next, targetIdx)
        if (next) webController?.setAutoPause(false)
    }

    fun toggleLoopCueAt(cue: SubtitleCue) {
        val sameCue = _playback.value.loopCue && _playback.value.loopCueIndex == cue.index
        val next = !sameCue
        val targetIdx = if (next) cue.index else -1
        _playback.update {
            it.copy(
                loopCue = next,
                loopCueIndex = targetIdx,
                autoPause = if (next) false else it.autoPause,
            )
        }
        webController?.setLoopCue(next, targetIdx)
        if (next) {
            webController?.setAutoPause(false)
            seekToCue(cue)
            showToast("单句循环：${cue.text.take(26)}")
        }
    }

    fun toggleAutoPause() {
        val next = !_playback.value.autoPause
        _playback.update {
            it.copy(
                autoPause = next,
                loopCue = if (next) false else it.loopCue,
                loopCueIndex = if (next) -1 else it.loopCueIndex,
            )
        }
        webController?.setAutoPause(next)
        if (next) webController?.setLoopCue(false, -1)
    }

    fun toggleStudyMode() {
        val next = !_playback.value.studyMode
        _playback.update { it.copy(studyMode = next) }
        webController?.setStudyMode(next)
    }

    fun toggleVideoOverlay() {
        val next = !_playback.value.showVideoOverlay
        _playback.update { it.copy(showVideoOverlay = next) }
        pushOverlayConfig()
    }

    fun toggleShowTranslations() {
        val next = !_playback.value.showTranslations
        _playback.update { it.copy(showTranslations = next) }
        pushOverlayConfig()
        if (next) {
            webController?.pushTranslations(_translations.value, reset = true)
            startBackgroundTranslation()
        } else {
            translationJob?.cancel()
            _isTranslating.value = false
        }
    }

    fun selectTrack(trackId: String) {
        webController?.selectTrack(trackId)
    }

    fun reloadSubtitles() {
        webController?.reloadSubtitles()
    }

    // ---- Native Home App Shell Navigation ----

    fun goHome() {
        persistCurrentWatchProgress(force = true)
        _activeScreen.value = AppScreen.WATCH
        _currentWebPath.value = "/"
        translationJob?.cancel()
        _isTranslating.value = false
        webController?.navigateHomeSpa()
    }

    fun navigateToYouTubeSection(path: String) {
        if (path == "/") {
            goHome()
            return
        }
        persistCurrentWatchProgress(force = true)
        _activeScreen.value = AppScreen.WATCH
        _currentWebPath.value = path
        translationJob?.cancel()
        _isTranslating.value = false
        webController?.navigateToPath(path)
    }

    fun searchYouTube(rawQuery: String) {
        val q = rawQuery.trim()
        if (q.isEmpty()) return
        // Direct-open any pasted YouTube watch / youtu.be / Shorts / Live link!
        if (openSharedYouTubeText(q)) return
        val encoded = Uri.encode(q)
        navigateToYouTubeSection("/results?search_query=$encoded")
    }

    fun cycleColorTheme() {
        val next = settings.value.colorTheme.next()
        updateSettings { it.copy(colorTheme = next) }
        showToast("已切换主题：${next.labelZh}")
    }

    fun selectColorTheme(theme: AppColorTheme) {
        if (settings.value.colorTheme == theme) return
        updateSettings { it.copy(colorTheme = theme) }
    }

    fun toggleSubtitlePanelSide() {
        val next = !settings.value.subtitlePanelOnLeft
        updateSettings { it.copy(subtitlePanelOnLeft = next) }
        showToast(if (next) "分栏已切换：左字幕 · 右视频" else "分栏已切换：左视频 · 右字幕")
    }

    fun toggleMaskSidebarTranslation() {
        val next = !settings.value.maskSidebarTranslation
        updateSettings { it.copy(maskSidebarTranslation = next) }
        if (next && !_playback.value.showTranslations) {
            toggleShowTranslations()
        }
        showToast(if (next) "已隐藏译文，轻触可查看" else "已显示侧栏译文")
    }

    fun toggleWebHeader() {
        val next = !_showWebHeader.value
        _showWebHeader.value = next
        webController?.setShowWebHeader(next)
        if (next) {
            showToast("已显示 YouTube 原生顶栏（可切换账号或通知）")
        }
    }

    fun resumeLastWatched() {
        val item = lastWatched.value ?: return
        _activeScreen.value = AppScreen.WATCH
        _playback.update { it.copy(studyMode = settings.value.defaultStudyMode) }
        triggerWatchTransitionVeil()
        webController?.navigateToVideoSpa(item.videoId, item.timestampSec)
    }

    fun openSharedYouTubeText(rawText: String?): Boolean {
        val parsed = extractYouTubeVideoAndTime(rawText.orEmpty()) ?: return false
        val (videoId, startSec) = parsed
        _activeScreen.value = AppScreen.WATCH
        _inspector.value = null
        _playback.update { it.copy(studyMode = settings.value.defaultStudyMode) }
        triggerWatchTransitionVeil()
        webController?.navigateToVideoSpa(videoId, startSec)
        showToast("正在打开分享的 YouTube 视频…")
        return true
    }

    fun dismissContinueBanner() {
        _continueBannerDismissed.value = true
    }

    fun updateSplitRatio(isLandscape: Boolean, ratio: Float) {
        updateSettings { cur ->
            if (isLandscape) cur.copy(landscapeSplitRatio = ratio)
            else cur.copy(portraitSplitRatio = ratio)
        }
    }

    fun resetSplitRatio(isLandscape: Boolean) {
        updateSettings { cur ->
            if (isLandscape) cur.copy(landscapeSplitRatio = SettingsStore.DEFAULT_LANDSCAPE_SPLIT)
            else cur.copy(portraitSplitRatio = SettingsStore.DEFAULT_PORTRAIT_SPLIT)
        }
        showToast("已恢复默认分栏比例")
    }

    fun goBackWebView(): Boolean {
        val ctrl = webController ?: return false
        if (ctrl.canGoBack()) {
            if (_playback.value.isWatchPage) {
                persistCurrentWatchProgress(force = true)
                translationJob?.cancel()
                _isTranslating.value = false
                ctrl.pause()
            }
            ctrl.goBack()
            return true
        }
        return false
    }

    fun reloadWebPage() {
        webController?.reloadPage()
    }

    // ---- Word Lookup & Unified AI Breakdown (Glide-aligned) ----

    private fun neighborSentence(cue: SubtitleCue?, delta: Int): String? {
        if (cue == null) return null
        return _cues.value.getOrNull(cue.index + delta)?.text?.trim()?.takeIf { it.isNotEmpty() }
    }

    private fun aiWordCacheKey(term: String, sentence: String): String =
        "word.v1|${settings.value.apiModel.trim()}|${term.trim().lowercase()}|${sentence.trim()}"

    private fun aiSentenceCacheKey(mode: AiExplainMode, sentence: String): String =
        "${mode.code}.v6|${settings.value.apiModel.trim()}|${sentence.trim()}"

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
        if (!_playback.value.paused) {
            pausedByInspector = true
            webController?.pause()
        }
        inspectorJob?.cancel()
        lookupAiJob?.cancel()

        val allVocab = vocabItems.value
        val savedLower = allVocab.map { it.term.lowercase() }.toSet()
        val existingItem = allVocab.firstOrNull { it.term.equals(clean, ignoreCase = true) }
        val sentenceText = cue?.text.orEmpty()
        val cachedAi = aiExplainCache[aiWordCacheKey(clean, sentenceText)]

        _inspector.value = InspectorState.WordLookup(
            term = clean,
            cue = cue,
            category = categoryHint,
            fallbackWord = fallbackWord?.takeIf { !it.equals(clean, ignoreCase = true) },
            loading = true,
            personalGloss = existingItem,
            saved = existingItem != null,
            aiOpen = cachedAi != null,
            aiLoading = false,
            aiMarkdown = cachedAi.orEmpty(),
            aiFromCache = cachedAi != null,
            savedTerms = savedLower,
            canGoBack = inspectorBackStack.isNotEmpty(),
        )

        inspectorJob = viewModelScope.launch {
            try {
                // 1. Instant offline lookup in SubDict v0.4.1 (SQLite indexed <1ms)
                val dictEntry = subDict.lookup(clean)
                if (dictEntry != null) {
                    val groups = SubDictData.groupSenses(dictEntry.senses)
                    val sensePairs = groups.map { g ->
                        g.label to dedupeChineseSenseParts(g.senses.map { it.cn })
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
                    val cachedLemmaAi = cachedAi ?: aiExplainCache[aiWordCacheKey(dictEntry.lemma, sentenceText)]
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

                // 2. Offline dict miss: if AI Key configured, auto-expand inline "AI 此处意思";
                // otherwise fall back cleanly to free translation.
                if (settings.value.hasApiKey) {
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
                        settings = settings.value,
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

        if (!forceRegenerate) {
            val cached = aiExplainCache[cacheKey]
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
                return
            }
        }

        lookupAiJob?.cancel()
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

        lookupAiJob = viewModelScope.launch {
            try {
                val md = apiClient.explainWordInContext(
                    word = targetWord,
                    sentence = sentence.ifBlank { targetWord },
                    prevSentence = neighborSentence(current.cue, -1),
                    nextSentence = neighborSentence(current.cue, +1),
                    videoTitle = _playback.value.videoTitle,
                    settings = settings.value,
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
                aiExplainCache[cacheKey] = md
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

    fun switchInspectorToFallbackWord() {
        val current = _inspector.value as? InspectorState.WordLookup ?: return
        val fallback = current.fallbackWord ?: return
        inspectSelection(fallback, VocabCategory.WORD, current.cue, fallbackWord = null, pushHistory = false)
    }

    fun updateInspectorCategory(category: VocabCategory) {
        _inspector.update { current ->
            if (current is InspectorState.WordLookup) current.copy(category = category) else current
        }
    }

    fun saveCurrentLookup(customMeaning: String? = null) {
        val state = _inspector.value as? InspectorState.WordLookup ?: return
        val res = state.result
        val cue = state.cue
        val cueZh = cue?.let { _translations.value[it.index] }.orEmpty()
        val canonicalTerm = res?.term?.trim()?.ifEmpty { null } ?: state.term

        // Prefer explicit custom meaning -> AI "在此处的意思" quote -> concise first dict sense -> full meaning
        val aiContextGloss = extractAiContextGloss(state.aiMarkdown)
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

        val item = VocabItem(
            term = canonicalTerm,
            category = state.category,
            phonetic = res?.phonetic.orEmpty(),
            meaning = resolvedMeaning,
            usageNotes = notes,
            exampleSentence = cue?.text?.ifBlank { res?.example.orEmpty() } ?: res?.example.orEmpty(),
            exampleTranslation = cueZh,
            videoId = _playback.value.videoId.orEmpty(),
            videoTitle = _playback.value.videoTitle,
            timestampSec = cue?.start ?: _playbackTimeSec.value,
        )
        viewModelScope.launch {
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
        if (!_playback.value.paused) {
            pausedByInspector = true
            webController?.pause()
        }
        inspectorBackStack.clear()
        inspectorJob?.cancel()
        lookupAiJob?.cancel()

        val existingLower = vocabItems.value.map { it.term.lowercase() }.toSet()
        val cacheKey = aiSentenceCacheKey(mode, cue.text)
        if (!forceRegenerate) {
            val cached = aiExplainCache[cacheKey]
            if (!cached.isNullOrBlank()) {
                _inspector.value = InspectorState.SentenceExplain(
                    cue = cue,
                    mode = mode,
                    loading = false,
                    markdown = cached,
                    fromCache = true,
                    savedTerms = existingLower,
                )
                return
            }
        }

        _inspector.value = InspectorState.SentenceExplain(
            cue = cue,
            mode = mode,
            loading = true,
            savedTerms = existingLower,
        )
        inspectorJob = viewModelScope.launch {
            try {
                val md = apiClient.explainSentence(
                    sentence = cue.text,
                    prevSentence = neighborSentence(cue, -1),
                    nextSentence = neighborSentence(cue, +1),
                    videoTitle = _playback.value.videoTitle,
                    mode = mode,
                    settings = settings.value,
                    onStreamUpdate = { partial ->
                        _inspector.update { current ->
                            if (current is InspectorState.SentenceExplain && current.cue.id == cue.id && current.mode == mode) {
                                current.copy(loading = true, markdown = partial, fromCache = false, error = null)
                            } else current
                        }
                    },
                )
                aiExplainCache[cacheKey] = md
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
        val cueZh = cue?.let { _translations.value[it.index] }.orEmpty()
        viewModelScope.launch {
            val dictEntry = runCatching { subDict.lookup(clean) }.getOrNull()
            val fallbackMeaning = dictEntry?.senses?.firstOrNull()?.cn.orEmpty()
            val item = VocabItem(
                term = clean,
                category = cat,
                phonetic = dictEntry?.phoneticUs.orEmpty(),
                meaning = gloss.trim().ifBlank { fallbackMeaning },
                exampleSentence = cue?.text.orEmpty(),
                exampleTranslation = cueZh,
                videoId = _playback.value.videoId.orEmpty(),
                videoTitle = _playback.value.videoTitle,
                timestampSec = cue?.start ?: _playbackTimeSec.value,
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

    fun addManualVocab(
        term: String,
        category: VocabCategory,
        meaning: String,
        usageNotes: String,
        example: String,
    ) {
        if (term.trim().isEmpty()) return
        viewModelScope.launch {
            vocabRepository.saveItem(
                VocabItem(
                    term = term.trim(),
                    category = category,
                    meaning = meaning.trim(),
                    usageNotes = usageNotes.trim(),
                    exampleSentence = example.trim(),
                )
            )
            showToast("已添加「${term.trim()}」")
        }
    }

    fun editVocab(updated: VocabItem) {
        if (updated.term.trim().isEmpty()) return
        viewModelScope.launch {
            val ok = vocabRepository.updateItem(updated.copy(updatedAt = System.currentTimeMillis()))
            if (ok) {
                refreshDueClock()
                showToast("已更新「${updated.term.trim()}」")
            } else {
                showToast("词库中已存在同名词条")
            }
        }
    }

    fun submitReview(item: VocabItem, rating: ReviewRating) {
        val updated = Sm2Scheduler.review(item, rating)
        viewModelScope.launch {
            vocabRepository.updateItem(updated)
            refreshDueClock()
        }
    }

    fun submitGlideReview(
        item: VocabItem,
        rawGrade: Int,
        revealStage: Int,
        elapsedMs: Long,
    ): GlideSrsScheduler.MainScheduleResult {
        val grade = GlideSrsScheduler.resolveGrade(rawGrade, revealStage, elapsedMs)
        val result = GlideSrsScheduler.scheduleMainReview(item, grade)
        viewModelScope.launch {
            vocabRepository.updateItem(result.updatedItem)
            refreshDueClock()
        }
        if (result.autoMastered) {
            showToast("「${item.term}」已毕业，退出每日队列")
        }
        return result
    }

    fun undoReviewSnapshot(snapshot: VocabItem) {
        viewModelScope.launch {
            vocabRepository.updateItem(snapshot)
            refreshDueClock()
        }
        showToast("已撤销，回到「${snapshot.term}」")
    }

    fun setVocabMastered(item: VocabItem, mastered: Boolean) {
        val now = System.currentTimeMillis()
        val updated = item.copy(
            mastered = mastered,
            nextReviewAt = if (mastered) item.nextReviewAt else now,
            updatedAt = now,
        )
        viewModelScope.launch {
            vocabRepository.updateItem(updated)
            refreshDueClock()
        }
        showToast(if (mastered) "已标记「${item.term}」为已掌握，不再进入每日队列" else "已将「${item.term}」恢复到待复习队列")
    }

    fun selectReviewQueueOrder(order: ReviewQueueOrder) {
        updateSettings { it.copy(reviewQueueOrder = order) }
    }

    fun selectReviewAutoPlayMode(mode: ReviewAutoPlayMode) {
        updateSettings { it.copy(reviewAutoPlayMode = mode) }
    }

    fun deleteVocab(id: Long) {
        viewModelScope.launch {
            vocabRepository.deleteItem(id)
            refreshDueClock()
            showToast("已删除该词条")
        }
    }

    fun jumpToVocabSource(item: VocabItem) {
        if (item.videoId.isBlank()) {
            showToast("该词条没有关联原视频")
            return
        }
        _activeScreen.value = AppScreen.WATCH
        _playback.update { it.copy(studyMode = true) }
        // Fast SPA seek if user is already on the same video; otherwise SPA watch switch
        if (_playback.value.isWatchPage && _playback.value.videoId == item.videoId) {
            webController?.seekTo(item.timestampSec, autoPlay = true)
        } else {
            triggerWatchTransitionVeil()
            webController?.navigateToVideoSpa(item.videoId, item.timestampSec)
        }
    }

    fun exportVocabJson(): String = vocabRepository.exportToJson()

    fun importVocabJson(raw: String) {
        viewModelScope.launch {
            runCatching { vocabRepository.importFromJson(raw) }
                .onSuccess { count ->
                    refreshDueClock()
                    showToast("已导入 $count 条词汇")
                }
                .onFailure { err -> showToast("导入失败：${err.message}") }
        }
    }

    fun speak(text: String) {
        val err = ttsSpeaker.speak(text) { asyncErr ->
            showToast(asyncErr)
        }
        if (!err.isNullOrBlank()) {
            showToast(err)
        }
    }

    // ---- Settings ----

    fun updateSettings(transform: (AppSettings) -> AppSettings) {
        val prev = settings.value
        settingsStore.update(transform)
        val next = settings.value
        if (prev.apiProvider != next.apiProvider ||
            prev.apiBaseUrl != next.apiBaseUrl ||
            prev.apiKey != next.apiKey ||
            prev.apiModel != next.apiModel
        ) {
            if (_apiTestState.value.message != null) {
                _apiTestState.value = ApiTestState()
            }
        }
        if (prev.showVideoOverlay != next.showVideoOverlay) {
            _playback.update { it.copy(showVideoOverlay = next.showVideoOverlay) }
        }
        if (prev.hideNativeCaptions != next.hideNativeCaptions) {
            webController?.setHideNativeCaptions(next.hideNativeCaptions)
        }
        if (prev.autoSkipAds != next.autoSkipAds) {
            webController?.setAutoSkipAds(next.autoSkipAds)
        }
        if (prev.colorTheme != next.colorTheme) {
            pushThemeToBridge(next)
        }
        if (prev.sentenceMergeMode != next.sentenceMergeMode) {
            webController?.setSentenceMergeMode(next.sentenceMergeMode.code)
        }
        if (prev.showVideoOverlay != next.showVideoOverlay ||
            prev.overlayBackdrop != next.overlayBackdrop ||
            prev.blurOverlayTranslation != next.blurOverlayTranslation ||
            prev.sizes(landscapeWindow).overlayPx != next.sizes(landscapeWindow).overlayPx ||
            prev.videoVerticalBias != next.videoVerticalBias
        ) {
            pushOverlayConfig(next)
        }
        if (prev.targetLanguage != next.targetLanguage ||
            prev.subtitleTranslateEngine != next.subtitleTranslateEngine
        ) {
            if (_translateTestState.value.message != null) {
                _translateTestState.value = ApiTestState()
            }
            if (_playback.value.showTranslations && _cues.value.isNotEmpty()) {
                _translations.value = emptyMap()
                webController?.pushTranslations(emptyMap(), reset = true)
                startBackgroundTranslation()
            }
        }
    }

    fun updateInspectorFontScale(scale: Float) {
        updateSettings { it.copy(inspectorFontScale = scale) }
    }

    fun commitInspectorGeometry(widthDp: Float, heightDp: Float, posXFrac: Float, posYFrac: Float) {
        updateSettings {
            it.copy(
                inspectorWidthDp = widthDp,
                inspectorHeightDp = heightDp,
                inspectorPosXFrac = posXFrac,
                inspectorPosYFrac = posYFrac,
            )
        }
    }

    fun resetInspectorGeometry() {
        updateSettings {
            it.copy(
                inspectorWidthDp = 0f,
                inspectorHeightDp = 0f,
                inspectorPosXFrac = -1f,
                inspectorPosYFrac = -1f,
            )
        }
    }

    private fun pushOverlayConfig(s: AppSettings = settings.value) {
        webController?.setOverlayConfig(
            showOverlay = _playback.value.showVideoOverlay,
            showTranslations = _playback.value.showTranslations,
            backdropMode = s.overlayBackdrop.code,
            blurTranslation = s.blurOverlayTranslation,
            fontSizePx = s.sizes(landscapeWindow).overlayPx.toInt(),
            videoVerticalBias = s.videoVerticalBias,
        )
    }

    private fun pushThemeToBridge(s: AppSettings = settings.value) {
        val p = paletteForTheme(s.colorTheme)
        webController?.setThemePalette(
            isLight = p.isLight,
            canvasCss = p.webCanvasCss,
            surfaceCss = p.webSurfaceCss,
            elevatedCss = p.webElevatedCss,
            textPrimaryCss = p.webTextPrimaryCss,
            textSecondaryCss = p.webTextSecondaryCss,
            borderCss = p.webBorderCss,
            chipBgCss = p.webChipBgCss,
            accentCss = p.webAccentCss,
            accentSecondaryCss = p.webAccentSecondaryCss,
            accentOnCss = p.webAccentOnCss,
            overlayBgCss = p.webOverlayBgCss,
            overlayBorderCss = p.webOverlayBorderCss,
            overlayGlowCss = p.webOverlayGlowCss,
            overlayWordBgCss = p.webOverlayWordBgCss,
            overlayWordLineCss = p.webOverlayWordLineCss,
            overlayRadiusPx = p.shape.overlayRadiusPx,
            overlayMotionCss = p.webOverlayMotionCss,
        )
    }

    private fun pushSettingsToBridge(s: AppSettings) {
        webController?.setRules(rulesManager.currentRulesJson())
        pushThemeToBridge(s)
        webController?.setStudyMode(_playback.value.studyMode)
        webController?.setShowWebHeader(_showWebHeader.value)
        webController?.setHideNativeCaptions(s.hideNativeCaptions)
        webController?.setAutoSkipAds(s.autoSkipAds)
        webController?.setSentenceMergeMode(s.sentenceMergeMode.code)
        pushOverlayConfig(s)
    }

    fun checkRulesUpdate() {
        viewModelScope.launch {
            val updated = rulesManager.checkForUpdates(force = true)
            if (updated) {
                webController?.setRules(rulesManager.currentRulesJson())
                showToast("已更新 YouTube 适配规则 v${rulesState.value.version}")
            }
        }
    }

    fun resetRulesToBuiltin() {
        val rules = rulesManager.resetToBuiltin()
        webController?.setRules(rules)
        showToast("已恢复内置默认规则")
    }

    fun testApiConnection() {
        _apiTestState.value = ApiTestState(testing = true, message = "正在测试连接…", success = null)
        viewModelScope.launch {
            runCatching { apiClient.testConnection(settings.value) }
                .onSuccess { msg ->
                    _apiTestState.value = ApiTestState(testing = false, message = msg, success = true)
                }
                .onFailure { err ->
                    _apiTestState.value = ApiTestState(
                        testing = false,
                        message = err.message ?: "连接失败",
                        success = false,
                    )
                }
        }
    }

    fun testTranslateEngine() {
        _translateTestState.value = ApiTestState(testing = true, message = "正在测试翻译引擎…", success = null)
        viewModelScope.launch {
            runCatching { apiClient.testTranslateEngine(settings.value) }
                .onSuccess { msg ->
                    _translateTestState.value = ApiTestState(testing = false, message = msg, success = true)
                }
                .onFailure { err ->
                    _translateTestState.value = ApiTestState(
                        testing = false,
                        message = err.message ?: "翻译引擎不可用",
                        success = false,
                    )
                }
        }
    }

    fun clearWebCache() {
        webController?.clearCache()
        showToast("已清理浏览器缓存")
    }

    fun clearTranslationCache() {
        translationJob?.cancel()
        _isTranslating.value = false
        translationCache.clear()
        viewModelScope.launch {
            translationCacheStore.clearAll()
            showToast("已清理全部字幕翻译缓存")
            if (_playback.value.isWatchPage && _playback.value.showTranslations && _cues.value.isNotEmpty()) {
                _translations.value = emptyMap()
                webController?.pushTranslations(emptyMap(), reset = true)
                startBackgroundTranslation()
            }
        }
    }

    fun retranslateCurrentVideo() {
        val videoId = _playback.value.videoId
        val cueList = _cues.value
        if (videoId.isNullOrBlank() || cueList.isEmpty()) {
            showToast("当前没有可重翻的字幕")
            return
        }
        translationJob?.cancel()
        val key = translationCacheKey(videoId, _activeTrackId.value, settings.value.targetLanguage)
        translationCache.remove(key)
        _translations.value = emptyMap()
        _translateError.value = null
        webController?.pushTranslations(emptyMap(), reset = true)
        viewModelScope.launch {
            translationCacheStore.delete(key)
            if (!_playback.value.showTranslations) {
                _playback.update { it.copy(showTranslations = true) }
                pushOverlayConfig()
            }
            showToast("正在重新翻译当前视频字幕…")
            startBackgroundTranslation(videoId, _activeTrackId.value, _trackLanguage.value, cueList)
        }
    }

    override fun onCleared() {
        persistCurrentWatchProgress(force = true)
        ttsSpeaker.shutdown()
        super.onCleared()
    }

    companion object {
        private val SENSE_SPLIT_RE = Regex("[；;]+")
        private val YT_URL_RE = Regex(
            """https?://(?:www\.|m\.|music\.)?(?:youtube\.com/(?:watch\?[^\s]+|shorts/[A-Za-z0-9_-]{6,}(?:\?[^\s]+)?|live/[A-Za-z0-9_-]{6,}(?:\?[^\s]+)?)|youtu\.be/[A-Za-z0-9_-]{6,}(?:\?[^\s]+)?)""",
            RegexOption.IGNORE_CASE,
        )

        internal fun extractAiContextGloss(markdown: String): String {
            if (markdown.isBlank()) return ""
            val lines = markdown.replace("\r\n", "\n").split('\n')
            var inSection = false
            for (line in lines) {
                val t = line.trim()
                if (t.contains("在此处的意思")) {
                    inSection = true
                    continue
                }
                if (inSection) {
                    if (t.startsWith("**") || t.startsWith("#")) break
                    val clean = t.removePrefix(">").trim()
                    if (clean.isNotEmpty()) return clean.take(60)
                }
            }
            return ""
        }

        internal fun dedupeChineseSenseParts(rawSenses: List<String>): String {
            val seen = LinkedHashSet<String>()
            for (raw in rawSenses) {
                for (part in raw.split(SENSE_SPLIT_RE)) {
                    val clean = part.trim()
                    if (clean.isNotEmpty()) {
                        seen.add(clean)
                    }
                }
            }
            return seen.joinToString("；")
        }

        internal fun extractYouTubeVideoAndTime(rawText: String): Pair<String, Double>? {
            val match = YT_URL_RE.find(rawText) ?: return null
            val urlStr = match.value.trimEnd('.', ',', ')', ']', '>', '"', '\'')
            return runCatching {
                val uri = java.net.URI(urlStr)
                val host = uri.host.orEmpty().lowercase()
                val path = uri.path.orEmpty()
                val params = parseQueryParams(uri.rawQuery)
                val videoId = when {
                    host.contains("youtu.be") -> path.trim('/').substringBefore('/')
                    path == "/watch" -> params["v"].orEmpty()
                    path.startsWith("/shorts/") -> path.removePrefix("/shorts/").substringBefore('/')
                    path.startsWith("/live/") -> path.removePrefix("/live/").substringBefore('/')
                    else -> ""
                }.trim()
                if (videoId.length < 6) return null
                val rawT = params["t"] ?: params["start"]
                val sec = parseYouTubeTimeParam(rawT)
                videoId to sec
            }.getOrNull()
        }

        private fun parseQueryParams(rawQuery: String?): Map<String, String> {
            if (rawQuery.isNullOrBlank()) return emptyMap()
            val out = LinkedHashMap<String, String>()
            for (pair in rawQuery.split('&')) {
                val eq = pair.indexOf('=')
                if (eq > 0) {
                    val k = pair.substring(0, eq).trim()
                    val v = pair.substring(eq + 1).trim()
                    if (k.isNotEmpty()) out[k] = v
                }
            }
            return out
        }

        internal fun parseYouTubeTimeParam(raw: String?): Double {
            val s = raw?.trim()?.lowercase().orEmpty()
            if (s.isEmpty()) return 0.0
            s.toDoubleOrNull()?.let { return it.coerceAtLeast(0.0) }
            val h = Regex("(\\d+)h").find(s)?.groupValues?.get(1)?.toDoubleOrNull() ?: 0.0
            val m = Regex("(\\d+)m").find(s)?.groupValues?.get(1)?.toDoubleOrNull() ?: 0.0
            val sec = Regex("(\\d+)s").find(s)?.groupValues?.get(1)?.toDoubleOrNull() ?: 0.0
            return (h * 3600.0 + m * 60.0 + sec).coerceAtLeast(0.0)
        }
    }
}
