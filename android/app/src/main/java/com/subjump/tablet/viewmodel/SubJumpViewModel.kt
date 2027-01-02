package com.subjump.tablet.viewmodel

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.subjump.tablet.audio.ShadowingRecorder
import com.subjump.tablet.audio.TtsSpeaker
import com.subjump.tablet.data.AiExplainCacheStore
import com.subjump.tablet.data.CachedHomeVideo
import com.subjump.tablet.data.GlideSrsScheduler
import com.subjump.tablet.data.HomeCategoryChip
import com.subjump.tablet.data.HomeFeedCacheStore
import com.subjump.tablet.data.RulesState
import com.subjump.tablet.data.SettingsStore
import com.subjump.tablet.data.Sm2Scheduler
import com.subjump.tablet.data.SubDictEngine
import com.subjump.tablet.data.SubDictPhraseMatcher
import com.subjump.tablet.data.TranslationCacheStore
import com.subjump.tablet.data.VocabRepository
import com.subjump.tablet.data.YouTubeRulesManager
import com.subjump.tablet.model.AiExplainMode
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.LastWatchedVideo
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.ReviewAutoPlayMode
import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.ReviewRating
import com.subjump.tablet.model.ShadowingState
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
    val aiExplainCacheStore = AiExplainCacheStore(application)
    val subDict = SubDictEngine(application)
    val rulesManager = YouTubeRulesManager(application)
    val homeFeedCacheStore = HomeFeedCacheStore(application)
    val apiClient = AiApiClient()
    val ttsSpeaker = TtsSpeaker(application)
    private val shadowingRecorder = ShadowingRecorder(application)

    private var webController: YouTubeWebViewController? = null

    val settings: StateFlow<AppSettings> = settingsStore.settings
    val rulesState: StateFlow<RulesState> = rulesManager.state
    val lastWatched: StateFlow<LastWatchedVideo?> = settingsStore.lastWatched
    val watchHistory: StateFlow<List<LastWatchedVideo>> = settingsStore.watchHistory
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

    private val _initialHomeReady = MutableStateFlow(false)
    val initialHomeReady: StateFlow<Boolean> = _initialHomeReady.asStateFlow()

    private var openingVideoId: String? = null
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

    private val _playbackTimeSec = MutableStateFlow(0.0)
    val playbackTimeSec: StateFlow<Double> = _playbackTimeSec.asStateFlow()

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

    private val _subtitleStatus = MutableStateFlow(SubtitleLoadStatus.IDLE)
    val subtitleStatus: StateFlow<SubtitleLoadStatus> = _subtitleStatus.asStateFlow()

    private val _subtitleMessage = MutableStateFlow("")
    val subtitleMessage: StateFlow<String> = _subtitleMessage.asStateFlow()

    var touchOrigin = androidx.compose.ui.geometry.Offset.Zero

    private val _apiTestState = MutableStateFlow(ApiTestState())
    val apiTestState: StateFlow<ApiTestState> = _apiTestState.asStateFlow()

    private val _translateTestState = MutableStateFlow(ApiTestState())
    val translateTestState: StateFlow<ApiTestState> = _translateTestState.asStateFlow()

    private val _toastMessage = MutableStateFlow<String?>(null)
    val toastMessage: StateFlow<String?> = _toastMessage.asStateFlow()

    private val homeFeedCoordinator = HomeFeedCoordinator(
        scope = viewModelScope,
        cacheStore = homeFeedCacheStore,
        getWebController = { webController },
        isOnWatchPage = { _playback.value.isWatchPage },
        showToast = ::showToast,
    )

    private val translationCoordinator = TranslationCoordinator(
        scope = viewModelScope,
        cacheStore = translationCacheStore,
        apiClient = apiClient,
        getSettings = { settings.value },
        getPlayback = { _playback.value },
        getActiveTrackId = { _activeTrackId.value },
        getTrackLanguage = { _trackLanguage.value },
        getCues = { _cues.value },
        getWebController = { webController },
        onEnsureShowTranslations = {
            if (!_playback.value.showTranslations) {
                _playback.update { it.copy(showTranslations = true) }
                pushOverlayConfig()
            }
        },
        showToast = ::showToast,
    )

    private val inspectorCoordinator = InspectorCoordinator(
        scope = viewModelScope,
        subDict = subDict,
        apiClient = apiClient,
        aiExplainCacheStore = aiExplainCacheStore,
        vocabRepository = vocabRepository,
        getSettings = { settings.value },
        getPlayback = { _playback.value },
        getPlaybackTimeSec = { _playbackTimeSec.value },
        getActiveScreen = { _activeScreen.value },
        getCues = { _cues.value },
        getTranslations = { translationCoordinator.translations.value },
        getWebController = { webController },
        refreshDueClock = ::refreshDueClock,
        showToast = ::showToast,
    )

    private val shadowingCoordinator = ShadowingCoordinator(
        scope = viewModelScope,
        recorder = shadowingRecorder,
        getPlayback = { _playback.value },
        getCues = { _cues.value },
        getPlaybackTimeSec = { _playbackTimeSec.value },
        getWebController = { webController },
        seekToCue = ::seekToCue,
        showToast = ::showToast,
    )

    // Delegated public flows & state
    val displayedHomeVideos: StateFlow<List<CachedHomeVideo>> = homeFeedCoordinator.displayedHomeVideos
    val homeCategoryChips: StateFlow<List<HomeCategoryChip>> = homeFeedCoordinator.homeCategoryChips
    val pendingFreshHomeVideos: StateFlow<List<CachedHomeVideo>> = homeFeedCoordinator.pendingFreshHomeVideos
    val homeFeedRefreshing: StateFlow<Boolean> = homeFeedCoordinator.homeFeedRefreshing
    val feedFooter: StateFlow<FeedFooter> = homeFeedCoordinator.feedFooter
    val gridPositions: MutableMap<String, Pair<Int, Int>> get() = homeFeedCoordinator.gridPositions
    var localQueueVisible: Boolean
        get() = homeFeedCoordinator.localQueueVisible
        set(value) { homeFeedCoordinator.localQueueVisible = value }

    val translations: StateFlow<Map<Int, String>> = translationCoordinator.translations
    val translateError: StateFlow<String?> = translationCoordinator.translateError
    val isTranslating: StateFlow<Boolean> = translationCoordinator.isTranslating
    val inspector: StateFlow<InspectorState?> = inspectorCoordinator.inspector
    val shadowing: StateFlow<ShadowingState> = shadowingCoordinator.state

    private var subtitleLoadJob: Job? = null
    private var beforeSlowReplay: PlaybackState? = null
    private var toastJob: Job? = null
    private var watchTransitionJob: Job? = null
    private var landscapeWindow = true

    init {
        viewModelScope.launch { vocabRepository.refresh() }
        viewModelScope.launch { _phraseMatcher.value = subDict.preloadPhraseMatcher() }
        viewModelScope.launch {
            delay(2_500L)
            if (rulesManager.checkForUpdates(force = false)) {
                webController?.setRules(rulesManager.currentRulesJson())
            }
        }
        viewModelScope.launch {
            delay(2_400L)
            _initialHomeReady.value = true
        }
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
            inspectorCoordinator.clearPausedFlag()
            shadowingCoordinator.stopAll()
            persistCurrentWatchProgress(force = true)
            if (!_playback.value.paused && _playback.value.isWatchPage) {
                webController?.pause()
            }
        }
        _activeScreen.value = screen
    }

    fun dismissInspector(allowAutoResume: Boolean = true) = inspectorCoordinator.dismiss(allowAutoResume)
    fun popInspectorBack(): Boolean = inspectorCoordinator.popBack()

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
            "homeFeedSnapshot" -> homeFeedCoordinator.handleHomeFeedSnapshot(json)
            "homeFeedError" -> homeFeedCoordinator.handleHomeFeedError(json.optInt("generation"))
            "watchEntering" -> triggerWatchTransitionVeil()
            "watchReady" -> {
                val id = json.optString("videoId")
                if (id.isNotEmpty() && id == _playback.value.videoId &&
                    (openingVideoId == null || openingVideoId == id)) clearWatchTransitionVeil()
            }
            "pageState" -> handlePageState(json)
            "subtitleStatus" -> handleSubtitleStatus(json)
            "subtitlesLoaded" -> {
                subtitleLoadJob?.cancel()
                subtitleLoadJob = viewModelScope.launch { handleSubtitlesLoaded(json) }
            }
            "wordTapped" -> handleOverlayWordTapped(json)
            "pullRefresh" -> reloadWebPage()
            "fallbackLoadHome" -> webController?.loadHomeHard()
            "fallbackLoadUrl" -> {
                val url = json.optString("url")
                if (url.startsWith("https://")) webController?.loadUrl(url)
            }
        }
    }

    // ---- Native Home Feed Delegations ----

    fun applyPendingFreshHome() = homeFeedCoordinator.applyPendingFreshHome()
    fun refreshNativeHomeFeed() = homeFeedCoordinator.refreshNativeHomeFeed()
    fun selectHomeCategoryChip(index: Int) = homeFeedCoordinator.selectHomeCategoryChip(index)
    fun loadMoreNativeHomeFeed() = homeFeedCoordinator.loadMoreNativeHomeFeed()

    fun openCachedHomeVideo(video: CachedHomeVideo) {
        _initialHomeReady.value = true
        openingVideoId = video.videoId
        _subtitleStatus.value = SubtitleLoadStatus.LOADING
        _subtitleMessage.value = "正在加载字幕…"
        triggerWatchTransitionVeil()
        webController?.navigateToVideoSpa(video.videoId)
    }

    private fun triggerWatchTransitionVeil() {
        watchTransitionJob?.cancel()
        _watchTransitioning.value = true
        watchTransitionJob = viewModelScope.launch {
            delay(10_000L)
            openingVideoId = null
            _watchTransitioning.value = false
            if (!_playback.value.isWatchPage) showToast("视频未打开，请重试")
        }
    }

    private fun clearWatchTransitionVeil() {
        openingVideoId = null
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

        if (prev.isWatchPage && (!isWatch || videoChanged)) {
            persistCurrentWatchProgress(force = true)
            inspectorCoordinator.clearPausedFlag()
            shadowingCoordinator.resetForVideoChange()
        }

        _currentWebPath.value = path
        if (path.substringBefore('?').trimEnd('/').isNotEmpty()) {
            homeFeedCoordinator.onLeaveDiscover()
        }

        _playback.update {
            it.copy(
                currentUrl = url,
                isWatchPage = isWatch,
                paused = if (videoChanged || !isWatch) true else it.paused,
                duration = if (videoChanged || !isWatch) 0.0 else it.duration,
                videoId = videoId,
                videoTitle = title,
                studyMode = if (!isWatch) settings.value.defaultStudyMode else it.studyMode,
                activeCueIndex = if (videoChanged || !isWatch) -1 else it.activeCueIndex,
                loopCue = if (videoChanged || !isWatch) false else it.loopCue,
                loopCueIndex = if (videoChanged || !isWatch) -1 else it.loopCueIndex,
                loopCueEndIndex = if (videoChanged || !isWatch) -1 else it.loopCueEndIndex,
            )
        }

        if (isWatch && !videoId.isNullOrBlank()) {
            _continueBannerDismissed.value = false
            if (title.isNotBlank()) {
                settingsStore.saveLastWatched(videoId, title, if (videoChanged) 0.0 else _playbackTimeSec.value)
            }
        }

        if (!isWatch && (openingVideoId == null || prev.isWatchPage)) {
            clearWatchTransitionVeil()
        }
        if (!isWatch || videoChanged) {
            beforeSlowReplay?.let {
                beforeSlowReplay = null
                setPlaybackRate(it.playbackRate)
                _playback.update { now -> now.copy(autoPause = it.autoPause) }
                webController?.setAutoPause(it.autoPause)
            }
            subtitleLoadJob?.cancel()
            translationCoordinator.cancelAndReset()
            _playbackTimeSec.value = 0.0
            _wordProgress.value = WordProgressState()
            _tracks.value = emptyList()
            _activeTrackId.value = null
            _cues.value = emptyList()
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

        if (videoId.isNotBlank() && _playback.value.videoId != videoId) return
        translationCoordinator.cancelAndReset()
        _playback.update {
            it.copy(
                videoTitle = title.ifBlank { it.videoTitle },
                loopCue = false,
                loopCueIndex = -1,
                loopCueEndIndex = -1,
            )
        }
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

        webController?.pushTranslations(emptyMap(), reset = true)
        pushOverlayConfig()

        if (parsedCues.isNotEmpty() && _playback.value.showTranslations) {
            translationCoordinator.start(videoId, activeTrack, trackLang, parsedCues)
        }
    }

    private fun handlePlaybackTick(json: JSONObject) {
        val cur = _playback.value
        if (!cur.isWatchPage || json.optString("videoId") != cur.videoId) return
        val time = json.optDouble("currentTime", _playbackTimeSec.value)
        if (_playbackTimeSec.value != time) {
            _playbackTimeSec.value = time
        }

        val nextDuration = json.optDouble("duration", cur.duration)
        val nextPaused = json.optBoolean("paused", cur.paused)
        val nextRate = json.optDouble("playbackRate", cur.playbackRate.toDouble()).toFloat()
        val activeIdx = json.optInt("activeCueIndex", cur.activeCueIndex)
        val nextAd = json.optBoolean("isAd", false)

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
            if (activeIdx != cur.activeCueIndex) {
                shadowingCoordinator.syncActiveRangeIfIdle()
            }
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

    fun startBackgroundTranslation(
        videoId: String? = _playback.value.videoId,
        trackId: String? = _activeTrackId.value,
        sourceLang: String = _trackLanguage.value,
        cueList: List<SubtitleCue> = _cues.value,
    ) = translationCoordinator.start(videoId, trackId, sourceLang, cueList)

    // ---- Player Controls & A-B Multi-Cue Range Loop ----

    private fun safeSeekTimeForCue(cue: SubtitleCue): Double {
        val dur = (cue.end - cue.start).coerceAtLeast(0.0)
        val pad = if (dur > 0.08) minOf(0.035, dur * 0.2) else 0.005
        return (cue.start + pad).coerceAtLeast(0.0)
    }

    fun seekToCue(cue: SubtitleCue) {
        val targetSec = safeSeekTimeForCue(cue)
        _playbackTimeSec.value = targetSec
        _playback.update { cur ->
            val keepRange = cur.loopCue && cur.hasLoopRange &&
                cue.index in cur.loopCueIndex..cur.effectiveLoopEndIndex
            cur.copy(
                activeCueIndex = cue.index,
                loopCueIndex = when {
                    !cur.loopCue -> cur.loopCueIndex
                    keepRange -> cur.loopCueIndex
                    else -> cue.index
                },
                loopCueEndIndex = when {
                    !cur.loopCue -> cur.loopCueEndIndex
                    keepRange -> cur.effectiveLoopEndIndex
                    else -> cue.index
                },
            )
        }
        val pb = _playback.value
        if (pb.loopCue && pb.loopCueIndex >= 0) {
            webController?.setLoopCue(true, pb.loopCueIndex, pb.effectiveLoopEndIndex)
        }
        _wordProgress.value = WordProgressState(activeCueIndex = cue.index, activeWordIndex = -1, passedWordCount = 0)
        webController?.seekToCue(cue.index, targetSec, autoPlay = true)
        shadowingCoordinator.syncActiveRangeIfIdle()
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

    fun holdSlowReplay(holding: Boolean) {
        if (!holding) {
            val old = beforeSlowReplay ?: return
            beforeSlowReplay = null
            setPlaybackRate(old.playbackRate)
            _playback.update {
                it.copy(
                    loopCue = old.loopCue,
                    loopCueIndex = old.loopCueIndex,
                    loopCueEndIndex = old.loopCueEndIndex,
                    autoPause = old.autoPause,
                )
            }
            webController?.setLoopCue(old.loopCue, old.loopCueIndex, old.loopCueEndIndex)
            webController?.setAutoPause(old.autoPause)
            if (old.paused) webController?.pause()
            return
        }
        val old = _playback.value
        if (beforeSlowReplay != null || !old.isWatchPage || old.isAd) return
        val cue = _cues.value.getOrNull(old.activeCueIndex) ?: run {
            showToast("请在有字幕的句子上按住重播")
            return
        }
        beforeSlowReplay = old
        _playback.update {
            it.copy(
                loopCue = true,
                loopCueIndex = cue.index,
                loopCueEndIndex = cue.index,
                autoPause = false,
            )
        }
        webController?.setAutoPause(false)
        webController?.setLoopCue(true, cue.index, cue.index)
        setPlaybackRate(minOf(0.75f, old.playbackRate * 0.75f).coerceAtLeast(0.25f))
        seekToCue(cue)
    }

    fun setPlaybackRate(rate: Float) {
        _playback.update { it.copy(playbackRate = rate) }
        webController?.setPlaybackRate(rate)
    }

    fun toggleLoopCue() {
        val next = !_playback.value.loopCue
        val targetIdx = if (next) _playback.value.activeCueIndex.coerceAtLeast(0) else -1
        if (next && _cues.value.isEmpty()) {
            showToast("当前视频暂无字幕可循环")
            return
        }
        val clamped = if (next) targetIdx.coerceIn(0, _cues.value.lastIndex) else -1
        _playback.update {
            it.copy(
                loopCue = next,
                loopCueIndex = clamped,
                loopCueEndIndex = clamped,
                autoPause = if (next) false else it.autoPause,
            )
        }
        webController?.setLoopCue(next, clamped, clamped)
        if (next) webController?.setAutoPause(false)
        shadowingCoordinator.syncActiveRangeIfIdle()
    }

    fun setLoopRange(startCueIndex: Int, endCueIndex: Int, seekToStart: Boolean = true) {
        val cueList = _cues.value
        if (cueList.isEmpty()) return
        val range = normalizeLoopRange(startCueIndex, endCueIndex, cueList.size) ?: return
        val (s, e) = range
        _playback.update {
            it.copy(
                loopCue = true,
                loopCueIndex = s,
                loopCueEndIndex = e,
                autoPause = false,
            )
        }
        webController?.setAutoPause(false)
        webController?.setLoopCue(true, s, e)
        if (seekToStart) {
            seekToCue(cueList[s])
        }
        shadowingCoordinator.syncActiveRangeIfIdle()
        val count = e - s + 1
        showToast(if (count == 1) "单句循环：第 ${s + 1} 句" else "A-B 区间循环：第 ${s + 1}–${e + 1} 句（共 $count 句）")
    }

    fun extendLoopRangeBy(deltaEnd: Int) {
        val cur = _playback.value
        val cueList = _cues.value
        if (!cur.loopCue || cur.loopCueIndex < 0 || cueList.isEmpty()) return
        val nextEnd = (cur.effectiveLoopEndIndex + deltaEnd).coerceIn(cur.loopCueIndex, cueList.lastIndex)
        if (nextEnd == cur.effectiveLoopEndIndex) return
        setLoopRange(cur.loopCueIndex, nextEnd, seekToStart = false)
    }

    fun clearLoopRange() {
        _playback.update { it.copy(loopCue = false, loopCueIndex = -1, loopCueEndIndex = -1) }
        webController?.setLoopCue(false, -1, -1)
        shadowingCoordinator.syncActiveRangeIfIdle()
    }

    fun toggleLoopCueAt(cue: SubtitleCue) {
        val cur = _playback.value
        val sameSingle = cur.loopCue && cur.loopCueIndex == cue.index && cur.effectiveLoopEndIndex == cue.index
        if (sameSingle) {
            clearLoopRange()
            return
        }
        setLoopRange(cue.index, cue.index, seekToStart = true)
    }

    fun setLoopRangeEndAt(cue: SubtitleCue) {
        val cur = _playback.value
        if (!cur.loopCue || cur.loopCueIndex < 0) {
            setLoopRange(cue.index, cue.index, seekToStart = true)
            return
        }
        setLoopRange(cur.loopCueIndex, cue.index, seekToStart = true)
    }

    fun toggleAutoPause() {
        val next = !_playback.value.autoPause
        _playback.update {
            it.copy(
                autoPause = next,
                loopCue = if (next) false else it.loopCue,
                loopCueIndex = if (next) -1 else it.loopCueIndex,
                loopCueEndIndex = if (next) -1 else it.loopCueEndIndex,
            )
        }
        webController?.setAutoPause(next)
        if (next) webController?.setLoopCue(false, -1, -1)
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
            webController?.pushTranslations(translations.value, reset = true)
            translationCoordinator.start()
        } else {
            translationCoordinator.cancelActiveJob()
        }
    }

    fun selectTrack(trackId: String) = webController?.selectTrack(trackId)
    fun reloadSubtitles() = webController?.reloadSubtitles()

    // ---- Shadowing Controls ----

    fun toggleShadowingPanel(open: Boolean? = null) = shadowingCoordinator.togglePanel(open)
    fun startShadowingRecording() = shadowingCoordinator.startRecording()
    fun stopShadowingRecording() = shadowingCoordinator.stopRecording()
    fun playShadowingRecording() = shadowingCoordinator.playRecording()
    fun playShadowingCompare() = shadowingCoordinator.playCompareOriginalThenRecording()
    fun playShadowingOriginal() = shadowingCoordinator.playOriginalOnly()
    fun stopShadowing() = shadowingCoordinator.stopAll()

    // ---- Native Home App Shell Navigation ----

    fun goHome() {
        clearWatchTransitionVeil()
        shadowingCoordinator.resetForVideoChange()
        persistCurrentWatchProgress(force = true)
        _activeScreen.value = AppScreen.WATCH
        _currentWebPath.value = "/"
        translationCoordinator.cancelActiveJob()
        webController?.navigateHomeSpa()
    }

    fun navigateToYouTubeSection(path: String) {
        if (path == "/") {
            goHome()
            return
        }
        shadowingCoordinator.resetForVideoChange()
        persistCurrentWatchProgress(force = true)
        _activeScreen.value = AppScreen.WATCH
        _currentWebPath.value = path
        translationCoordinator.cancelActiveJob()
        webController?.navigateToPath(path)
    }

    fun searchYouTube(rawQuery: String) {
        val q = rawQuery.trim()
        if (q.isEmpty()) return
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
        if (next) showToast("已显示 YouTube 原生顶栏（可切换账号或通知）")
    }

    fun resumeLastWatched() {
        val item = lastWatched.value ?: return
        openHistoryVideo(item)
    }

    fun openHistoryVideo(item: LastWatchedVideo) {
        _activeScreen.value = AppScreen.WATCH
        _playback.update { it.copy(studyMode = settings.value.defaultStudyMode) }
        openingVideoId = item.videoId
        triggerWatchTransitionVeil()
        webController?.navigateToVideoSpa(item.videoId, item.timestampSec)
    }

    fun removeFromWatchHistory(videoId: String) {
        settingsStore.removeFromWatchHistory(videoId)
    }

    fun openSharedYouTubeText(rawText: String?): Boolean {
        val parsed = extractYouTubeVideoAndTime(rawText.orEmpty()) ?: return false
        val (videoId, startSec) = parsed
        _activeScreen.value = AppScreen.WATCH
        inspectorCoordinator.clearImmediate()
        _playback.update { it.copy(studyMode = settings.value.defaultStudyMode) }
        openingVideoId = videoId
        triggerWatchTransitionVeil()
        webController?.navigateToVideoSpa(videoId, startSec)
        showToast("正在打开 YouTube 视频…")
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
        if (openingVideoId != null && !_playback.value.isWatchPage) {
            goHome()
            return true
        }
        val ctrl = webController ?: return false
        if (ctrl.canGoBack()) {
            if (_playback.value.isWatchPage) {
                persistCurrentWatchProgress(force = true)
                shadowingCoordinator.resetForVideoChange()
                translationCoordinator.cancelActiveJob()
                ctrl.pause()
            }
            ctrl.goBack()
            return true
        }
        return false
    }

    fun reloadWebPage() {
        val onDiscoverNative = !_playback.value.isWatchPage &&
            !_showWebHeader.value &&
            (_currentWebPath.value.trim().trimEnd('/').isEmpty())
        if (onDiscoverNative) {
            homeFeedCoordinator.refreshNativeHomeFeed()
        } else {
            webController?.reloadPage()
        }
    }

    // ---- Inspector Delegations ----

    fun inspectSelection(
        term: String,
        categoryHint: VocabCategory,
        cue: SubtitleCue?,
        fallbackWord: String? = null,
        pushHistory: Boolean = false,
    ) = inspectorCoordinator.inspectSelection(term, categoryHint, cue, fallbackWord, pushHistory)

    fun askAiForLookup(forceRegenerate: Boolean = false) = inspectorCoordinator.askAiForLookup(forceRegenerate)
    fun switchInspectorToFallbackWord() = inspectorCoordinator.switchToFallbackWord()
    fun updateInspectorCategory(category: VocabCategory) = inspectorCoordinator.updateCategory(category)
    fun saveCurrentLookup(customMeaning: String? = null) = inspectorCoordinator.saveCurrentLookup(customMeaning)

    fun extractSentenceExpressions(
        cue: SubtitleCue,
        mode: AiExplainMode = AiExplainMode.WORD_BY_WORD,
        forceRegenerate: Boolean = false,
    ) = inspectorCoordinator.extractSentenceExpressions(cue, mode, forceRegenerate)

    fun switchSentenceExplainMode(mode: AiExplainMode) = inspectorCoordinator.switchSentenceExplainMode(mode)
    fun regenerateSentenceExplain() = inspectorCoordinator.regenerateSentenceExplain()
    fun lookupTermFromAi(term: String, cue: SubtitleCue?) = inspectorCoordinator.lookupTermFromAi(term, cue)
    fun saveTermFromAi(term: String, gloss: String, cue: SubtitleCue?) = inspectorCoordinator.saveTermFromAi(term, gloss, cue)

    // ---- Vocabulary & Review ----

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

    fun selectReviewQueueOrder(order: ReviewQueueOrder) = updateSettings { it.copy(reviewQueueOrder = order) }
    fun selectReviewAutoPlayMode(mode: ReviewAutoPlayMode) = updateSettings { it.copy(reviewAutoPlayMode = mode) }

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
        if (_playback.value.isWatchPage && _playback.value.videoId == item.videoId) {
            webController?.seekTo(item.timestampSec, autoPlay = true)
        } else {
            openingVideoId = item.videoId
            triggerWatchTransitionVeil()
            webController?.navigateToVideoSpa(item.videoId, item.timestampSec)
        }
    }

    fun exportVocabJson(): String = vocabRepository.exportToJson()
    fun exportVocabAnkiTsv(): String = vocabRepository.exportToAnkiTsv()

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
        val err = ttsSpeaker.speak(text) { asyncErr -> showToast(asyncErr) }
        if (!err.isNullOrBlank()) showToast(err)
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
            if (_apiTestState.value.message != null) _apiTestState.value = ApiTestState()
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
            translationCoordinator.cancelActiveJob()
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
            if (_translateTestState.value.message != null) _translateTestState.value = ApiTestState()
            translationCoordinator.cancelAndReset()
            webController?.pushTranslations(emptyMap(), reset = true)
            if (_playback.value.showTranslations && _cues.value.isNotEmpty()) translationCoordinator.start()
        }
    }

    fun updateInspectorFontScale(scale: Float) = updateSettings { it.copy(inspectorFontScale = scale) }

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
                .onSuccess { msg -> _apiTestState.value = ApiTestState(testing = false, message = msg, success = true) }
                .onFailure { err ->
                    _apiTestState.value = ApiTestState(testing = false, message = err.message ?: "连接失败", success = false)
                }
        }
    }

    fun testTranslateEngine() {
        _translateTestState.value = ApiTestState(testing = true, message = "正在测试翻译引擎…", success = null)
        viewModelScope.launch {
            runCatching { apiClient.testTranslateEngine(settings.value) }
                .onSuccess { msg -> _translateTestState.value = ApiTestState(testing = false, message = msg, success = true) }
                .onFailure { err ->
                    _translateTestState.value = ApiTestState(testing = false, message = err.message ?: "翻译引擎不可用", success = false)
                }
        }
    }

    fun clearWebCache() {
        webController?.clearCache()
        viewModelScope.launch {
            homeFeedCacheStore.clearThumbnailCache()
            ttsSpeaker.clearAudioCache()
            shadowingRecorder.clearCache()
            showToast("已清理浏览器、封面与发音录音缓存")
        }
    }

    fun clearTranslationCache() {
        inspectorCoordinator.clearPersistentCache()
        translationCoordinator.clearAllCache()
    }

    fun retranslateCurrentVideo() = translationCoordinator.retranslateCurrentVideo()

    override fun onCleared() {
        persistCurrentWatchProgress(force = true)
        ttsSpeaker.shutdown()
        shadowingCoordinator.shutdown()
        super.onCleared()
    }

    companion object {
        private val SENSE_SPLIT_RE = Regex("[；;]+")
        private val YT_URL_RE = Regex(
            """https?://(?:www\.|m\.|music\.)?(?:youtube\.com/(?:watch\?[^\s]+|shorts/[A-Za-z0-9_-]{6,}(?:\?[^\s]+)?|live/[A-Za-z0-9_-]{6,}(?:\?[^\s]+)?)|youtu\.be/[A-Za-z0-9_-]{6,}(?:\?[^\s]+)?)""",
            RegexOption.IGNORE_CASE,
        )

        internal fun normalizeLoopRange(startIndex: Int, endIndex: Int, cueCount: Int): Pair<Int, Int>? {
            if (cueCount <= 0) return null
            val last = cueCount - 1
            val a = startIndex.coerceIn(0, last)
            val b = (if (endIndex < 0) a else endIndex).coerceIn(0, last)
            return if (a <= b) a to b else b to a
        }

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
                    if (clean.isNotEmpty()) seen.add(clean)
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
