package com.subjump.tablet

import android.content.Intent
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.EditText
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.displayCutoutPadding
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.movableContentOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import com.subjump.tablet.data.SettingsStore
import com.subjump.tablet.ui.components.ContinueWatchingStrip
import com.subjump.tablet.ui.components.ControlDock
import com.subjump.tablet.ui.components.HomeBottomNavBar
import com.subjump.tablet.ui.components.HomeNavigationRail
import com.subjump.tablet.ui.components.HomeTopBar
import com.subjump.tablet.ui.components.InspectorDialog
import com.subjump.tablet.ui.components.SplitDragHandle
import com.subjump.tablet.ui.components.StartupHomeSkeletonOverlay
import com.subjump.tablet.ui.components.SubtitlePanel
import com.subjump.tablet.ui.components.WatchStageSkeletonOverlay
import com.subjump.tablet.ui.screens.ReviewScreen
import com.subjump.tablet.ui.screens.SettingsScreen
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.SubJumpStyle
import androidx.compose.ui.graphics.toArgb
import com.subjump.tablet.ui.theme.paletteForTheme
import com.subjump.tablet.ui.theme.SubJumpTheme
import com.subjump.tablet.ui.components.HomeNavDestination
import com.subjump.tablet.viewmodel.AppScreen
import com.subjump.tablet.viewmodel.InspectorState
import com.subjump.tablet.viewmodel.SubJumpViewModel
import com.subjump.tablet.webview.YouTubeWebViewController
import kotlinx.coroutines.flow.StateFlow

class MainActivity : ComponentActivity() {
    private val viewModel: SubJumpViewModel by viewModels()
    private lateinit var webController: YouTubeWebViewController

    private var isFullscreen by mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),
        )
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
        }

        webController = YouTubeWebViewController(
            context = this,
            initialCanvas = paletteForTheme(viewModel.settings.value.colorTheme).canvas.toArgb(),
            onBridgeMessage = { payload ->
                if (payload.optString("type") == "haptic") {
                    runOnUiThread {
                        SubJumpHaptics.tick(window.decorView)
                    }
                } else {
                    viewModel.handleBridgeMessage(payload)
                }
            },
            onFullscreenChanged = { full ->
                runOnUiThread { isFullscreen = full }
            },
            onLoadProgressChanged = { progress ->
                viewModel.updatePageLoadProgress(progress)
            },
            onCanGoBackChanged = { canGoBack ->
                viewModel.updateCanGoBack(canGoBack)
            },
        )
        viewModel.attachWebController(webController, resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE)
        handleIncomingIntent(intent)

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (isFullscreen) {
                        webController.exitFullscreen()
                        isFullscreen = false
                        return
                    }
                    if (viewModel.inspector.value != null) {
                        if (!viewModel.popInspectorBack()) {
                            viewModel.dismissInspector()
                        }
                        return
                    }
                    if (viewModel.activeScreen.value != AppScreen.WATCH) {
                        viewModel.navigateTo(AppScreen.WATCH)
                        return
                    }
                    if (viewModel.goBackWebView()) {
                        return
                    }
                    moveTaskToBack(true)
                }
            }
        )

        setContent {
            val settings by viewModel.settings.collectAsState()
            LaunchedEffect(settings.preferHighRefreshRate) { applyHighRefreshRate() }
            SubJumpTheme(
                colorTheme = settings.colorTheme,
                motionProfile = settings.motionProfile,
                hapticsEnabled = settings.hapticsEnabled,
                tactileSoundEnabled = settings.tactileSoundEnabled,
            ) {
                SubJumpAppRoot(
                    viewModel = viewModel,
                    webController = webController,
                    isFullscreen = isFullscreen,
                    onLightSystemBarsChanged = { isLight ->
                        val insetsCtrl = WindowCompat.getInsetsController(window, window.decorView)
                        insetsCtrl.isAppearanceLightStatusBars = isLight
                        insetsCtrl.isAppearanceLightNavigationBars = isLight
                    },
                    onKeepScreenOnChanged = { keepOn ->
                        if (keepOn) {
                            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        } else {
                            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                        }
                    },
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        if (intent.action == Intent.ACTION_SEND && intent.type == "text/plain") {
            val shared = intent.getStringExtra(Intent.EXTRA_TEXT)
            if (!shared.isNullOrBlank()) {
                val handled = viewModel.openSharedYouTubeText(shared)
                if (!handled) {
                    viewModel.showToast("未在分享内容中识别到 YouTube 链接")
                }
            }
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
            val keyCode = event.keyCode
            if (keyCode == KeyEvent.KEYCODE_ESCAPE) {
                when {
                    isFullscreen -> {
                        webController.exitFullscreen()
                        isFullscreen = false
                        return true
                    }
                    viewModel.inspector.value != null -> {
                        if (!viewModel.popInspectorBack()) {
                            viewModel.dismissInspector(allowAutoResume = true)
                        }
                        return true
                    }
                    viewModel.activeScreen.value != AppScreen.WATCH -> {
                        viewModel.navigateTo(AppScreen.WATCH)
                        return true
                    }
                }
            }

            // Hardware keyboard study shortcuts when watching a video and no text input has focus
            val inStudyWatch = viewModel.activeScreen.value == AppScreen.WATCH &&
                viewModel.inspector.value == null &&
                viewModel.playback.value.isWatchPage &&
                currentFocus !is EditText
            if (inStudyWatch && !event.isCtrlPressed && !event.isAltPressed && !event.isMetaPressed) {
                when (keyCode) {
                    KeyEvent.KEYCODE_SPACE -> {
                        viewModel.togglePlay()
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_LEFT, KeyEvent.KEYCODE_A -> {
                        viewModel.prevCue()
                        return true
                    }
                    KeyEvent.KEYCODE_DPAD_RIGHT, KeyEvent.KEYCODE_D -> {
                        viewModel.nextCue()
                        return true
                    }
                    KeyEvent.KEYCODE_R -> {
                        viewModel.replayCue()
                        return true
                    }
                    KeyEvent.KEYCODE_L -> {
                        viewModel.toggleLoopCue()
                        return true
                    }
                    KeyEvent.KEYCODE_P -> {
                        viewModel.toggleAutoPause()
                        return true
                    }
                    KeyEvent.KEYCODE_B -> {
                        viewModel.toggleShowTranslations()
                        return true
                    }
                    KeyEvent.KEYCODE_H -> {
                        viewModel.toggleMaskSidebarTranslation()
                        return true
                    }
                    KeyEvent.KEYCODE_V -> {
                        viewModel.toggleVideoOverlay()
                        return true
                    }
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onResume() {
        super.onResume()
        applyHighRefreshRate()
        viewModel.refreshDueClock()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus && ::webController.isInitialized) applyHighRefreshRate()
    }

    @Suppress("DEPRECATION")
    private fun applyHighRefreshRate() {
        val root = window.decorView
        val activeDisplay = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else windowManager.defaultDisplay
        if (activeDisplay == null) return
        val currentMode = activeDisplay.mode
        val preferred = activeDisplay.supportedModes.filter {
            it.physicalWidth == currentMode.physicalWidth && it.physicalHeight == currentMode.physicalHeight
        }.maxOfOrNull { it.refreshRate }?.coerceAtMost(120f) ?: return
        val highRefresh = viewModel.settings.value.preferHighRefreshRate && preferred > 60.5f
        val params = window.attributes
        val requested = if (highRefresh) preferred else 0f
        if (params.preferredRefreshRate != requested || params.preferredDisplayModeId != 0) {
            params.preferredDisplayModeId = 0
            params.preferredRefreshRate = requested
            window.attributes = params
        }
        webController.requestFrameRate(requested)
        if (Build.VERSION.SDK_INT >= 35) {
            window.setFrameRateBoostOnTouchEnabled(true)
            window.setFrameRatePowerSavingsBalanced(!highRefresh)
            root.requestedFrameRate = if (highRefresh) preferred else android.view.View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
            webController.geckoView.requestedFrameRate = root.requestedFrameRate
        }
    }

    override fun onDestroy() {
        webController.destroy()
        super.onDestroy()
    }
}

@Composable
private fun SubJumpAppRoot(
    viewModel: SubJumpViewModel,
    webController: YouTubeWebViewController,
    isFullscreen: Boolean,
    onLightSystemBarsChanged: (Boolean) -> Unit,
    onKeepScreenOnChanged: (Boolean) -> Unit,
) {
    val activeScreen by viewModel.activeScreen.collectAsState()
    val currentWebPath by viewModel.currentWebPath.collectAsState()
    val canGoBack by viewModel.canGoBack.collectAsState()
    val showWebHeader by viewModel.showWebHeader.collectAsState()
    val lastWatched by viewModel.lastWatched.collectAsState()
    val continueDismissed by viewModel.continueBannerDismissed.collectAsState()
    val initialHomeReady by viewModel.initialHomeReady.collectAsState()
    val watchTransitioning by viewModel.watchTransitioning.collectAsState()
    val playback by viewModel.playback.collectAsState()
    val phraseMatcher by viewModel.phraseMatcher.collectAsState()
    val tracks by viewModel.tracks.collectAsState()
    val activeTrackId by viewModel.activeTrackId.collectAsState()
    val cues by viewModel.cues.collectAsState()
    val translations by viewModel.translations.collectAsState()
    val subtitleStatus by viewModel.subtitleStatus.collectAsState()
    val subtitleMessage by viewModel.subtitleMessage.collectAsState()
    val translateError by viewModel.translateError.collectAsState()
    val isTranslating by viewModel.isTranslating.collectAsState()
    val savedTermsLower by viewModel.savedTermsLower.collectAsState()
    val dueCount by viewModel.dueCount.collectAsState()
    val settings by viewModel.settings.collectAsState()

    val config = LocalConfiguration.current
    val density = LocalDensity.current
    val isLandscape = config.orientation == Configuration.ORIENTATION_LANDSCAPE
    val showHomeShell = !playback.isWatchPage && !isFullscreen
    val showSplitStudy = playback.isWatchPage && playback.studyMode && !isFullscreen
    val subtitleOnLeft = isLandscape && showSplitStudy && settings.subtitlePanelOnLeft
    val expandedRail = isLandscape && config.screenWidthDp >= 960
    val showContinueStrip = showHomeShell &&
        HomeNavDestination.fromWebPath(currentWebPath) == HomeNavDestination.DISCOVER &&
        lastWatched != null &&
        !continueDismissed

    var dragPreviewRatio by remember { mutableStateOf<Float?>(null) }

    LaunchedEffect(isLandscape) { viewModel.updateWindowOrientation(isLandscape) }
    LaunchedEffect(isLandscape, showSplitStudy, settings.subtitlePanelOnLeft) {
        dragPreviewRatio = null
    }

    // Dynamically match system status/navigation bar icons to light (Warm Paper) vs dark themes
    LaunchedEffect(settings.colorTheme.isLight) {
        onLightSystemBarsChanged(settings.colorTheme.isLight)
    }

    val shouldKeepScreenOn = activeScreen == AppScreen.WATCH && playback.isWatchPage && !playback.paused
    LaunchedEffect(shouldKeepScreenOn) {
        onKeepScreenOnChanged(shouldKeepScreenOn)
    }

    LaunchedEffect(activeScreen) {
        webController.setVisibleAndActive(activeScreen == AppScreen.WATCH)
    }

    val landscapeRatio = settings.landscapeSplitRatio.coerceIn(
        SettingsStore.LANDSCAPE_SPLIT_MIN,
        SettingsStore.LANDSCAPE_SPLIT_MAX,
    )
    val portraitRatio = settings.portraitSplitRatio.coerceIn(
        SettingsStore.PORTRAIT_SPLIT_MIN,
        SettingsStore.PORTRAIT_SPLIT_MAX,
    )

    // movableContentOf keeps GeckoView's AndroidView alive with zero Surface destruction when flipping Left <-> Right!
    val movableWebStage = remember(webController) {
        movableContentOf<WebStageState> { state ->
            Box(modifier = state.modifier.background(SubJumpColors.Canvas)) {
                PersistentWebViewHost(
                    webController = webController,
                    layoutNonce = state.layoutNonce,
                )

                androidx.compose.animation.AnimatedVisibility(
                    visible = state.isWatchTransitioning,
                    enter = fadeIn(tween(70)),
                    exit = fadeOut(tween(200)),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    WatchStageSkeletonOverlay()
                }

                androidx.compose.animation.AnimatedVisibility(
                    visible = state.showStartupSkeleton,
                    exit = fadeOut(tween(160)),
                    modifier = Modifier.fillMaxSize(),
                ) {
                    StartupHomeSkeletonOverlay(isLandscape = state.isLandscape)
                }

                PageLoadingBarHost(
                    progressFlow = viewModel.pageLoadProgress,
                    initialHomeReady = state.initialHomeReady,
                    modifier = Modifier.align(Alignment.TopStart),
                )
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SubJumpColors.Canvas)
            .statusBarsPadding()
            .navigationBarsPadding()
            .displayCutoutPadding(),
    ) {
        if (isLandscape) {
            Row(modifier = Modifier.fillMaxSize()) {
                if (showHomeShell) {
                    HomeNavigationRail(
                        currentWebPath = currentWebPath,
                        dueCount = dueCount,
                        expanded = expandedRail,
                        resume = lastWatched.takeIf { showContinueStrip },
                        onResume = viewModel::resumeLastWatched,
                        onDismiss = viewModel::dismissContinueBanner,
                        onSelectDestination = viewModel::navigateToYouTubeSection,
                        onOpenReview = { viewModel.navigateTo(AppScreen.REVIEW) },
                        onOpenSettings = { viewModel.navigateTo(AppScreen.SETTINGS) },
                    )
                }

                Column(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    if (showHomeShell) {
                        HomeTopBar(
                            canGoBack = canGoBack,
                            currentWebPath = currentWebPath,
                            showWebHeader = showWebHeader,
                            currentTheme = settings.colorTheme,
                            onBack = { viewModel.goBackWebView() },
                            onReload = { viewModel.reloadWebPage() },
                            onSearch = viewModel::searchYouTube,
                            onSelectTheme = viewModel::selectColorTheme,
                            onToggleWebHeader = viewModel::toggleWebHeader,
                        )
                        ContinueWatchingStrip(
                            lastWatched = lastWatched,
                            visible = showContinueStrip && !expandedRail,
                            onResume = viewModel::resumeLastWatched,
                            onDismiss = viewModel::dismissContinueBanner,
                        )
                    }

                    var stageOriginXPx by remember { mutableFloatStateOf(0f) }
                    val activeLandscapeRatio = (dragPreviewRatio ?: landscapeRatio).coerceIn(
                        SettingsStore.LANDSCAPE_SPLIT_MIN,
                        SettingsStore.LANDSCAPE_SPLIT_MAX,
                    )
                    BoxWithConstraints(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth()
                            .onGloballyPositioned { coords -> stageOriginXPx = coords.positionInWindow().x },
                    ) {
                        val stageWidthPx = with(density) { maxWidth.toPx() }
                        Row(modifier = Modifier.fillMaxSize()) {
                            if (showSplitStudy && subtitleOnLeft) {
                                // Left-handed / Right-stylus Layout: Subtitles on Left, Video on Right
                                SubtitlePanel(
                                    isLandscape = true,
                                    tracks = tracks,
                                    activeTrackId = activeTrackId,
                                    cues = cues,
                                    translations = translations,
                                    activeCueIndex = playback.activeCueIndex,
                                    loopCueIndex = if (playback.loopCue) playback.loopCueIndex else -1,
                                    wordProgressFlow = viewModel.wordProgress,
                                    currentTimeFlow = viewModel.playbackTimeSec,
                                    phraseMatcher = phraseMatcher,
                                    settings = settings,
                                    status = subtitleStatus,
                                    statusMessage = subtitleMessage,
                                    translateError = translateError,
                                    isTranslating = isTranslating,
                                    showTranslations = playback.showTranslations,
                                    showVideoOverlay = playback.showVideoOverlay,
                                    savedTermsLower = savedTermsLower,
                                    onSelectTrack = viewModel::selectTrack,
                                    onReload = viewModel::reloadSubtitles,
                                    onRetranslate = viewModel::retranslateCurrentVideo,
                                    onCopiedCue = { viewModel.showToast("已复制该句字幕") },
                                    onToggleTranslations = viewModel::toggleShowTranslations,
                                    onToggleVideoOverlay = viewModel::toggleVideoOverlay,
                                    onToggleMaskTranslations = viewModel::toggleMaskSidebarTranslation,
                                    onSeekToCue = viewModel::seekToCue,
                                    onToggleLoopCueAt = viewModel::toggleLoopCueAt,
                                    onWordTapped = viewModel::inspectSelection,
                                    onExtractSentence = viewModel::extractSentenceExpressions,
                                    onUpdateSettings = viewModel::updateSettings,
                                    modifier = Modifier.weight(1f - activeLandscapeRatio).fillMaxHeight(),
                                )
                                SplitDragHandle(
                                    isLandscape = true,
                                    currentRatio = activeLandscapeRatio,
                                    minRatio = SettingsStore.LANDSCAPE_SPLIT_MIN,
                                    maxRatio = SettingsStore.LANDSCAPE_SPLIT_MAX,
                                    stageOriginInWindowPx = stageOriginXPx,
                                    containerSpanPx = stageWidthPx,
                                    invertHorizontal = true,
                                    onPreviewRatioChange = { dragPreviewRatio = it },
                                    onCommitRatio = { ratio -> viewModel.updateSplitRatio(isLandscape = true, ratio = ratio) },
                                    onResetRatio = { viewModel.resetSplitRatio(isLandscape = true) },
                                )
                            }

                            movableWebStage(
                                WebStageState(
                                    modifier = Modifier
                                        .weight(if (showSplitStudy) activeLandscapeRatio else 1f)
                                        .fillMaxHeight(),
                                    layoutNonce = if (showSplitStudy) landscapeRatio else 1f,
                                    isWatchTransitioning = watchTransitioning && !isFullscreen,
                                    showStartupSkeleton = !initialHomeReady && showHomeShell && activeScreen == AppScreen.WATCH,
                                    isLandscape = true,
                                    initialHomeReady = initialHomeReady,
                                )
                            )

                            if (showSplitStudy && !subtitleOnLeft) {
                                SplitDragHandle(
                                    isLandscape = true,
                                    currentRatio = activeLandscapeRatio,
                                    minRatio = SettingsStore.LANDSCAPE_SPLIT_MIN,
                                    maxRatio = SettingsStore.LANDSCAPE_SPLIT_MAX,
                                    stageOriginInWindowPx = stageOriginXPx,
                                    containerSpanPx = stageWidthPx,
                                    invertHorizontal = false,
                                    onPreviewRatioChange = { dragPreviewRatio = it },
                                    onCommitRatio = { ratio -> viewModel.updateSplitRatio(isLandscape = true, ratio = ratio) },
                                    onResetRatio = { viewModel.resetSplitRatio(isLandscape = true) },
                                )
                                SubtitlePanel(
                                    isLandscape = true,
                                    tracks = tracks,
                                    activeTrackId = activeTrackId,
                                    cues = cues,
                                    translations = translations,
                                    activeCueIndex = playback.activeCueIndex,
                                    loopCueIndex = if (playback.loopCue) playback.loopCueIndex else -1,
                                    wordProgressFlow = viewModel.wordProgress,
                                    currentTimeFlow = viewModel.playbackTimeSec,
                                    phraseMatcher = phraseMatcher,
                                    settings = settings,
                                    status = subtitleStatus,
                                    statusMessage = subtitleMessage,
                                    translateError = translateError,
                                    isTranslating = isTranslating,
                                    showTranslations = playback.showTranslations,
                                    showVideoOverlay = playback.showVideoOverlay,
                                    savedTermsLower = savedTermsLower,
                                    onSelectTrack = viewModel::selectTrack,
                                    onReload = viewModel::reloadSubtitles,
                                    onRetranslate = viewModel::retranslateCurrentVideo,
                                    onCopiedCue = { viewModel.showToast("已复制该句字幕") },
                                    onToggleTranslations = viewModel::toggleShowTranslations,
                                    onToggleVideoOverlay = viewModel::toggleVideoOverlay,
                                    onToggleMaskTranslations = viewModel::toggleMaskSidebarTranslation,
                                    onSeekToCue = viewModel::seekToCue,
                                    onToggleLoopCueAt = viewModel::toggleLoopCueAt,
                                    onWordTapped = viewModel::inspectSelection,
                                    onExtractSentence = viewModel::extractSentenceExpressions,
                                    onUpdateSettings = viewModel::updateSettings,
                                    modifier = Modifier.weight(1f - activeLandscapeRatio).fillMaxHeight(),
                                )
                            }
                        }
                    }

                    if (playback.isWatchPage && !isFullscreen) {
                        ControlDock(
                            playback = playback,
                            playbackTimeFlow = viewModel.playbackTimeSec,
                            speedPresets = settings.speedPresets,
                            dueCount = dueCount,
                            isLandscape = true,
                            subtitleOnLeft = settings.subtitlePanelOnLeft,
                            maskSidebarTranslation = settings.maskSidebarTranslation,
                            onHome = viewModel::goHome,
                            onToggleStudyMode = viewModel::toggleStudyMode,
                            onSwapSplitSide = viewModel::toggleSubtitlePanelSide,
                            onSeekToSeconds = viewModel::seekToSeconds,
                            onPrevCue = viewModel::prevCue,
                            onReplayCue = viewModel::replayCue,
                            onTogglePlay = viewModel::togglePlay,
                            onNextCue = viewModel::nextCue,
                            onToggleLoop = viewModel::toggleLoopCue,
                            onToggleAutoPause = viewModel::toggleAutoPause,
                            onSelectSpeed = viewModel::setPlaybackRate,
                            onToggleMaskSidebar = viewModel::toggleMaskSidebarTranslation,
                            onOpenReview = { viewModel.navigateTo(AppScreen.REVIEW) },
                            onOpenSettings = { viewModel.navigateTo(AppScreen.SETTINGS) },
                        )
                    }
                }
            }
        } else {
            // Portrait: Top Bar + Draggable Vertical Split Stage + Two-Tier Thumb Dock / Home Bottom Nav
            Column(modifier = Modifier.fillMaxSize()) {
                if (showHomeShell) {
                    HomeTopBar(
                        canGoBack = canGoBack,
                        currentWebPath = currentWebPath,
                        showWebHeader = showWebHeader,
                        currentTheme = settings.colorTheme,
                        onBack = { viewModel.goBackWebView() },
                        onReload = { viewModel.reloadWebPage() },
                        onSearch = viewModel::searchYouTube,
                        onSelectTheme = viewModel::selectColorTheme,
                        onToggleWebHeader = viewModel::toggleWebHeader,
                    )
                    ContinueWatchingStrip(
                        lastWatched = lastWatched,
                        visible = showContinueStrip,
                        onResume = viewModel::resumeLastWatched,
                        onDismiss = viewModel::dismissContinueBanner,
                    )
                }

                var stageOriginYPx by remember { mutableFloatStateOf(0f) }
                val activePortraitRatio = (dragPreviewRatio ?: portraitRatio).coerceIn(
                    SettingsStore.PORTRAIT_SPLIT_MIN,
                    SettingsStore.PORTRAIT_SPLIT_MAX,
                )
                BoxWithConstraints(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .onGloballyPositioned { coords -> stageOriginYPx = coords.positionInWindow().y },
                ) {
                    val stageHeightPx = with(density) { maxHeight.toPx() }
                    Column(modifier = Modifier.fillMaxSize()) {
                        movableWebStage(
                            WebStageState(
                                modifier = Modifier
                                    .weight(if (showSplitStudy) activePortraitRatio else 1f)
                                    .fillMaxWidth(),
                                layoutNonce = if (showSplitStudy) portraitRatio else 1f,
                                isWatchTransitioning = watchTransitioning && !isFullscreen,
                                showStartupSkeleton = !initialHomeReady && showHomeShell && activeScreen == AppScreen.WATCH,
                                isLandscape = false,
                                initialHomeReady = initialHomeReady,
                            )
                        )

                        if (showSplitStudy) {
                            SplitDragHandle(
                                isLandscape = false,
                                currentRatio = activePortraitRatio,
                                minRatio = SettingsStore.PORTRAIT_SPLIT_MIN,
                                maxRatio = SettingsStore.PORTRAIT_SPLIT_MAX,
                                stageOriginInWindowPx = stageOriginYPx,
                                containerSpanPx = stageHeightPx,
                                onPreviewRatioChange = { dragPreviewRatio = it },
                                onCommitRatio = { ratio -> viewModel.updateSplitRatio(isLandscape = false, ratio = ratio) },
                                onResetRatio = { viewModel.resetSplitRatio(isLandscape = false) },
                            )
                            SubtitlePanel(
                                isLandscape = false,
                                tracks = tracks,
                                activeTrackId = activeTrackId,
                                cues = cues,
                                translations = translations,
                                activeCueIndex = playback.activeCueIndex,
                                loopCueIndex = if (playback.loopCue) playback.loopCueIndex else -1,
                                wordProgressFlow = viewModel.wordProgress,
                                currentTimeFlow = viewModel.playbackTimeSec,
                                phraseMatcher = phraseMatcher,
                                settings = settings,
                                status = subtitleStatus,
                                statusMessage = subtitleMessage,
                                translateError = translateError,
                                isTranslating = isTranslating,
                                showTranslations = playback.showTranslations,
                                showVideoOverlay = playback.showVideoOverlay,
                                savedTermsLower = savedTermsLower,
                                onSelectTrack = viewModel::selectTrack,
                                onReload = viewModel::reloadSubtitles,
                                onRetranslate = viewModel::retranslateCurrentVideo,
                                onCopiedCue = { viewModel.showToast("已复制该句字幕") },
                                onToggleTranslations = viewModel::toggleShowTranslations,
                                onToggleVideoOverlay = viewModel::toggleVideoOverlay,
                                onToggleMaskTranslations = viewModel::toggleMaskSidebarTranslation,
                                onSeekToCue = viewModel::seekToCue,
                                onToggleLoopCueAt = viewModel::toggleLoopCueAt,
                                onWordTapped = viewModel::inspectSelection,
                                onExtractSentence = viewModel::extractSentenceExpressions,
                                onUpdateSettings = viewModel::updateSettings,
                                modifier = Modifier.weight(1f - activePortraitRatio).fillMaxWidth(),
                            )
                        }
                    }
                }

                if (playback.isWatchPage && !isFullscreen) {
                    ControlDock(
                        playback = playback,
                        playbackTimeFlow = viewModel.playbackTimeSec,
                        speedPresets = settings.speedPresets,
                        dueCount = dueCount,
                        isLandscape = false,
                        subtitleOnLeft = false,
                        maskSidebarTranslation = settings.maskSidebarTranslation,
                        onHome = viewModel::goHome,
                        onToggleStudyMode = viewModel::toggleStudyMode,
                        onSwapSplitSide = viewModel::toggleSubtitlePanelSide,
                        onSeekToSeconds = viewModel::seekToSeconds,
                        onPrevCue = viewModel::prevCue,
                        onReplayCue = viewModel::replayCue,
                        onTogglePlay = viewModel::togglePlay,
                        onNextCue = viewModel::nextCue,
                        onToggleLoop = viewModel::toggleLoopCue,
                        onToggleAutoPause = viewModel::toggleAutoPause,
                        onSelectSpeed = viewModel::setPlaybackRate,
                        onToggleMaskSidebar = viewModel::toggleMaskSidebarTranslation,
                        onOpenReview = { viewModel.navigateTo(AppScreen.REVIEW) },
                        onOpenSettings = { viewModel.navigateTo(AppScreen.SETTINGS) },
                    )
                } else if (showHomeShell) {
                    HomeBottomNavBar(
                        currentWebPath = currentWebPath,
                        dueCount = dueCount,
                        onSelectDestination = viewModel::navigateToYouTubeSection,
                        onOpenReview = { viewModel.navigateTo(AppScreen.REVIEW) },
                        onOpenSettings = { viewModel.navigateTo(AppScreen.SETTINGS) },
                    )
                }
            }
        }

        // Layered spatial spring overlays (each isolated in its own StateFlow scope for 0 root recompositions)
        ReviewOverlayHost(
            visible = activeScreen == AppScreen.REVIEW,
            viewModel = viewModel,
            isFromWatchPage = playback.isWatchPage,
            queueOrder = settings.reviewQueueOrder,
            autoPlayMode = settings.reviewAutoPlayMode,
        )

        SettingsOverlayHost(
            visible = activeScreen == AppScreen.SETTINGS,
            viewModel = viewModel,
            hasCurrentVideo = playback.isWatchPage && cues.isNotEmpty(),
        )

        InspectorOverlayHost(
            viewModel = viewModel,
            subtitleOnLeft = subtitleOnLeft,
        )

        ToastOverlayHost(
            toastMessageFlow = viewModel.toastMessage,
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(top = 14.dp),
        )
    }
}

@Composable
private fun ReviewOverlayHost(
    visible: Boolean,
    viewModel: SubJumpViewModel,
    isFromWatchPage: Boolean,
    queueOrder: com.subjump.tablet.model.ReviewQueueOrder,
    autoPlayMode: com.subjump.tablet.model.ReviewAutoPlayMode,
) {
    AnimatedVisibility(
        visible = visible,
        enter = if (SubJumpMotion.isMinimal) {
            fadeIn(tween(90))
        } else {
            fadeIn(tween(170)) +
                scaleIn(initialScale = 0.965f, animationSpec = SubJumpMotion.ModalEnter) +
                slideInVertically(tween(200)) { it / 28 }
        },
        exit = if (SubJumpMotion.isMinimal) {
            fadeOut(tween(80))
        } else {
            fadeOut(tween(120)) + scaleOut(targetScale = 0.98f, animationSpec = tween(120))
        },
    ) {
        val vocabItems by viewModel.vocabItems.collectAsState()
        ReviewScreen(
            items = vocabItems,
            isFromWatchPage = isFromWatchPage,
            queueOrder = queueOrder,
            autoPlayMode = autoPlayMode,
            onBack = { viewModel.navigateTo(AppScreen.WATCH) },
            onSpeak = viewModel::speak,
            onSelectOrder = viewModel::selectReviewQueueOrder,
            onSelectAutoPlay = viewModel::selectReviewAutoPlayMode,
            onGlideGrade = viewModel::submitGlideReview,
            onUndoSnapshot = viewModel::undoReviewSnapshot,
            onSetMastered = viewModel::setVocabMastered,
            onEditItem = viewModel::editVocab,
            onDeleteItem = viewModel::deleteVocab,
            onJumpToVideo = viewModel::jumpToVocabSource,
            onAddManual = viewModel::addManualVocab,
            onExportJson = viewModel::exportVocabJson,
            onImportJson = viewModel::importVocabJson,
            onCopiedJson = { viewModel.showToast("已复制全部词库 JSON（含记忆曲线进度）") },
        )
    }
}

@Composable
private fun SettingsOverlayHost(
    visible: Boolean,
    viewModel: SubJumpViewModel,
    hasCurrentVideo: Boolean,
) {
    AnimatedVisibility(
        visible = visible,
        enter = if (SubJumpMotion.isMinimal) {
            fadeIn(tween(90))
        } else {
            fadeIn(tween(170)) +
                scaleIn(initialScale = 0.965f, animationSpec = SubJumpMotion.ModalEnter) +
                slideInVertically(tween(200)) { it / 28 }
        },
        exit = if (SubJumpMotion.isMinimal) {
            fadeOut(tween(80))
        } else {
            fadeOut(tween(120)) + scaleOut(targetScale = 0.98f, animationSpec = tween(120))
        },
    ) {
        val settings by viewModel.settings.collectAsState()
        val apiTestState by viewModel.apiTestState.collectAsState()
        val translateTestState by viewModel.translateTestState.collectAsState()
        val rulesState by viewModel.rulesState.collectAsState()
        SettingsScreen(
            settings = settings,
            apiTestState = apiTestState,
            translateTestState = translateTestState,
            rulesState = rulesState,
            hasCurrentVideo = hasCurrentVideo,
            onBack = { viewModel.navigateTo(AppScreen.WATCH) },
            onUpdateSettings = viewModel::updateSettings,
            onTestApi = viewModel::testApiConnection,
            onTestTranslateEngine = viewModel::testTranslateEngine,
            onCheckRulesUpdate = viewModel::checkRulesUpdate,
            onResetRules = viewModel::resetRulesToBuiltin,
            onResetInspectorGeometry = viewModel::resetInspectorGeometry,
            onClearCache = viewModel::clearWebCache,
            onClearTranslationCache = viewModel::clearTranslationCache,
            onRetranslateCurrent = {
                viewModel.navigateTo(AppScreen.WATCH)
                viewModel.retranslateCurrentVideo()
            },
        )
    }
}

@Composable
private fun InspectorOverlayHost(
    viewModel: SubJumpViewModel,
    subtitleOnLeft: Boolean,
) {
    val inspector by viewModel.inspector.collectAsState()
    val currentInspector = inspector ?: return
    val translations by viewModel.translations.collectAsState()
    val playback by viewModel.playback.collectAsState()
    val settings by viewModel.settings.collectAsState()

    val inspectorCue = when (currentInspector) {
        is InspectorState.WordLookup -> currentInspector.cue
        is InspectorState.SentenceExplain -> currentInspector.cue
    }
    val inspectorCueZh = inspectorCue?.let { translations[it.index] }
    val isInspectorCueLooping = inspectorCue != null && playback.loopCue && playback.loopCueIndex == inspectorCue.index

    InspectorDialog(
        state = currentInspector,
        cueTranslation = inspectorCueZh,
        isCueLooping = isInspectorCueLooping,
        anchorLeft = subtitleOnLeft,
        fontScale = settings.inspectorFontScale,
        savedWidthDp = settings.inspectorWidthDp,
        savedHeightDp = settings.inspectorHeightDp,
        savedPosXFrac = settings.inspectorPosXFrac,
        savedPosYFrac = settings.inspectorPosYFrac,
        onChangeFontScale = viewModel::updateInspectorFontScale,
        onCommitGeometry = viewModel::commitInspectorGeometry,
        onResetGeometry = viewModel::resetInspectorGeometry,
        onDismiss = { viewModel.dismissInspector(allowAutoResume = true) },
        onGoBack = { viewModel.popInspectorBack() },
        onSpeak = viewModel::speak,
        onSelectCategory = viewModel::updateInspectorCategory,
        onSwitchFallback = viewModel::switchInspectorToFallbackWord,
        onAskAiForLookup = { force -> viewModel.askAiForLookup(forceRegenerate = force) },
        onSaveLookup = { viewModel.saveCurrentLookup() },
        onSwitchExplainMode = viewModel::switchSentenceExplainMode,
        onRegenerateExplain = viewModel::regenerateSentenceExplain,
        onLookupTermFromAi = viewModel::lookupTermFromAi,
        onSaveTermFromAi = viewModel::saveTermFromAi,
        onToggleLoopCue = { cue ->
            viewModel.dismissInspector(allowAutoResume = false)
            viewModel.toggleLoopCueAt(cue)
        },
        onOpenSettings = {
            viewModel.dismissInspector(allowAutoResume = false)
            viewModel.navigateTo(AppScreen.SETTINGS)
        },
    )
}

@Composable
private fun ToastOverlayHost(
    toastMessageFlow: StateFlow<String?>,
    modifier: Modifier = Modifier,
) {
    val toastMessage by toastMessageFlow.collectAsState()
    // Dynamic Island-inspired spring drop toast isolated from root recomposition
    AnimatedVisibility(
        visible = !toastMessage.isNullOrBlank(),
        enter = fadeIn(tween(130)) +
            scaleIn(initialScale = 0.84f, animationSpec = SubJumpMotion.SnappyPop) +
            slideInVertically(tween(180)) { -it },
        exit = fadeOut(tween(110)) +
            scaleOut(targetScale = 0.90f, animationSpec = tween(110)) +
            slideOutVertically(tween(130)) { -it / 2 },
        modifier = modifier,
    ) {
        Surface(
            shape = CircleShape,
            color = SubJumpColors.PopoverSurface,
            border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
            shadowElevation = 14.dp,
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 15.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(7.dp),
            ) {
                Icon(
                    imageVector = SubJumpIcons.CheckCircle,
                    contentDescription = null,
                    tint = SubJumpColors.Accent,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    text = toastMessage.orEmpty(),
                    color = SubJumpColors.TextPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        }
    }
}

private data class WebStageState(
    val modifier: Modifier,
    val layoutNonce: Float,
    val isWatchTransitioning: Boolean,
    val showStartupSkeleton: Boolean,
    val isLandscape: Boolean,
    val initialHomeReady: Boolean,
)

@Composable
private fun PageLoadingBarHost(
    progressFlow: StateFlow<Int>,
    initialHomeReady: Boolean,
    modifier: Modifier = Modifier,
) {
    val pageLoadProgress by progressFlow.collectAsState()
    val visible = initialHomeReady && pageLoadProgress in 1..99
    val animatedProgressState = animateFloatAsState(
        targetValue = (pageLoadProgress / 100f).coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 180, easing = FastOutSlowInEasing),
        label = "page_load_progress",
    )

    AnimatedVisibility(
        visible = visible,
        enter = fadeIn(tween(120)),
        exit = fadeOut(tween(220)),
        modifier = modifier.fillMaxWidth(),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(2.dp)
                .background(SubJumpColors.Border),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        scaleX = animatedProgressState.value
                        transformOrigin = TransformOrigin(0f, 0.5f)
                    }
                    .background(SubJumpStyle.AccentGradient),
            )
        }
    }
}

@Composable
private fun PersistentWebViewHost(
    webController: YouTubeWebViewController,
    layoutNonce: Float,
) {
    val lastAppliedNonce = remember { mutableFloatStateOf(-1f) }
    AndroidView(
        factory = {
            (webController.geckoView.parent as? ViewGroup)?.removeView(webController.geckoView)
            lastAppliedNonce.floatValue = layoutNonce
            webController.geckoView
        },
        update = { view ->
            // Only trigger GeckoView relayout when split ratio / layout actually changed!
            if (layoutNonce > 0f && lastAppliedNonce.floatValue != layoutNonce) {
                lastAppliedNonce.floatValue = layoutNonce
                view.requestLayout()
            }
        },
        modifier = Modifier.fillMaxSize(),
    )
}
