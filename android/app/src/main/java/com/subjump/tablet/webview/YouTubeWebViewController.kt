package com.subjump.tablet.webview

import android.content.Context
import android.graphics.Color
import android.os.Build
import android.util.Log
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.ViewGroup
import android.view.View
import org.json.JSONObject
import org.mozilla.geckoview.AllowOrDeny
import org.mozilla.geckoview.ContentBlocking
import org.mozilla.geckoview.GeckoResult
import org.mozilla.geckoview.GeckoRuntime
import org.mozilla.geckoview.GeckoRuntimeSettings
import org.mozilla.geckoview.GeckoSession
import org.mozilla.geckoview.GeckoSessionSettings
import org.mozilla.geckoview.GeckoView
import org.mozilla.geckoview.StorageController
import org.mozilla.geckoview.WebExtension

internal object GeckoRuntimeSingleton {
    @Volatile
    private var instance: GeckoRuntime? = null

    private val prewarmLock = Any()
    private var prewarmedSession: GeckoSession? = null
    private var prewarmedExtension: WebExtension? = null

    fun createSessionSettings(): GeckoSessionSettings =
        GeckoSessionSettings.Builder()
            .usePrivateMode(false)
            .useTrackingProtection(false)
            .suspendMediaWhenInactive(true)
            .userAgentMode(GeckoSessionSettings.USER_AGENT_MODE_DESKTOP)
            // Use native dp viewport width so resizing between 62% split Watch and 100% Home
            // immediately reflows YouTube's grid to full width with zero stale zoom gap.
            .viewportMode(GeckoSessionSettings.VIEWPORT_MODE_MOBILE)
            .build()

    /**
     * Runs at T=0ms in Application.onCreate() the instant the user taps the app icon:
     * creates GeckoRuntime, installs the built-in bridge extension, opens a GeckoSession,
     * and immediately starts fetching YouTube Home BEFORE MainActivity even inflates.
     */
    fun prewarmAndLoadHome(context: Context) {
        val rt = get(context)
        synchronized(prewarmLock) {
            if (prewarmedSession != null) return
            val s = GeckoSession(createSessionSettings())
            s.open(rt)
            s.loadUri("https://www.youtube.com/")
            prewarmedSession = s
        }
        rt.webExtensionController
            .ensureBuiltIn(
                YouTubeWebViewController.EXTENSION_LOCATION,
                YouTubeWebViewController.EXTENSION_ID,
            )
            .accept(
                { ext ->
                    synchronized(prewarmLock) { prewarmedExtension = ext }
                },
                { err ->
                    Log.e("SubJumpGecko", "Failed to prewarm built-in extension", err)
                },
            )
    }

    fun consumePrewarmedSession(): Pair<GeckoSession?, WebExtension?> = synchronized(prewarmLock) {
        val s = prewarmedSession
        prewarmedSession = null
        s to prewarmedExtension
    }

    fun get(context: Context): GeckoRuntime {
        return instance ?: synchronized(this) {
            instance ?: GeckoRuntime.create(
                context.applicationContext,
                GeckoRuntimeSettings.Builder()
                    .javaScriptEnabled(true)
                    // Force dark color scheme so YouTube renders natively in dark mode with zero white flash
                    .preferredColorScheme(GeckoRuntimeSettings.COLOR_SCHEME_DARK)
                    // Strip unused browser subsystems to save RAM & process overhead on tablet
                    .extensionsProcessEnabled(false)
                    .fissionEnabled(false)
                    .webManifest(false)
                    .loginAutofillEnabled(false)
                    .translationsOfferPopup(false)
                    .aboutConfigEnabled(false)
                    .remoteDebuggingEnabled(false)
                    .debugLogging(false)
                    .consoleOutput(false)
                    .doubleTapZoomingEnabled(false)
                    .inputAutoZoomEnabled(false)
                    .lowMemoryDetection(true)
                    .contentBlocking(
                        ContentBlocking.Settings.Builder()
                            // Single-site YouTube app: skip downloading multi-MB SafeBrowsing tables
                            .safeBrowsing(ContentBlocking.SafeBrowsing.NONE)
                            .build()
                    )
                    .build()
            ).also { instance = it }
        }
    }
}

class YouTubeWebViewController(
    context: Context,
    initialCanvas: Int,
    private val onBridgeMessage: (JSONObject) -> Unit,
    private val onFullscreenChanged: (Boolean) -> Unit,
    private val onLoadProgressChanged: (Int) -> Unit = {},
    private val onCanGoBackChanged: (Boolean) -> Unit = {},
) {
    private val runtime: GeckoRuntime = GeckoRuntimeSingleton.get(context)
    private val adoptedPrewarm: Pair<GeckoSession?, WebExtension?> = GeckoRuntimeSingleton.consumePrewarmedSession()
    private val wasPrewarmed: Boolean = adoptedPrewarm.first != null
    private val session: GeckoSession = adoptedPrewarm.first ?: GeckoSession(GeckoRuntimeSingleton.createSessionSettings())

    val geckoView: GeckoView = GeckoView(context).apply {
        setBackgroundColor(initialCanvas)
        coverUntilFirstPaint(initialCanvas)
        addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            val newW = right - left
            val newH = bottom - top
            val oldW = oldRight - oldLeft
            val oldH = oldBottom - oldTop
            if (newW > 0 && newH > 0 && (newW != oldW || newH != oldH)) {
                sendCommand(JSONObject().put("action", "forceResize"))
            }
        }
    }

    @Volatile
    private var canGoBackFlag: Boolean = false

    private val portLock = Any()
    private var activePort: WebExtension.Port? = null
    private val pendingCommands = mutableListOf<JSONObject>()

    init {
        session.contentDelegate = object : GeckoSession.ContentDelegate {
            override fun onFullScreen(session: GeckoSession, fullScreen: Boolean) {
                onFullscreenChanged(fullScreen)
            }
        }

        session.progressDelegate = object : GeckoSession.ProgressDelegate {
            override fun onPageStart(session: GeckoSession, url: String) {
                onLoadProgressChanged(12)
            }

            override fun onProgressChange(session: GeckoSession, progress: Int) {
                onLoadProgressChanged(progress.coerceIn(0, 100))
            }

            override fun onPageStop(session: GeckoSession, success: Boolean) {
                onLoadProgressChanged(100)
            }
        }

        session.navigationDelegate = object : GeckoSession.NavigationDelegate {
            override fun onCanGoBack(session: GeckoSession, canGoBack: Boolean) {
                canGoBackFlag = canGoBack
                onCanGoBackChanged(canGoBack)
            }

            override fun onLoadRequest(
                session: GeckoSession,
                request: GeckoSession.NavigationDelegate.LoadRequest,
            ): GeckoResult<AllowOrDeny> {
                // Keep OAuth / target=_blank popups in the same session so Google login stays seamless
                if (request.target == GeckoSession.NavigationDelegate.TARGET_WINDOW_NEW) {
                    session.loadUri(request.uri)
                    return GeckoResult.fromValue(AllowOrDeny.DENY)
                }
                return GeckoResult.fromValue(AllowOrDeny.ALLOW)
            }
        }

        session.permissionDelegate = object : GeckoSession.PermissionDelegate {
            override fun onContentPermissionRequest(
                session: GeckoSession,
                perm: GeckoSession.PermissionDelegate.ContentPermission,
            ): GeckoResult<Int> {
                return when (perm.permission) {
                    GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_AUDIBLE,
                    GeckoSession.PermissionDelegate.PERMISSION_AUTOPLAY_INAUDIBLE,
                    GeckoSession.PermissionDelegate.PERMISSION_MEDIA_KEY_SYSTEM_ACCESS,
                    GeckoSession.PermissionDelegate.PERMISSION_STORAGE_ACCESS,
                    -> GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_ALLOW)
                    else -> GeckoResult.fromValue(GeckoSession.PermissionDelegate.ContentPermission.VALUE_DENY)
                }
            }
        }

        if (!wasPrewarmed) {
            session.open(runtime)
        }
        geckoView.setSession(session)
        installBuiltInBridgeExtension(adoptedPrewarm.second)
        if (!wasPrewarmed) {
            session.loadUri(YOUTUBE_HOME_URL)
        }
    }

    private fun installBuiltInBridgeExtension(prewarmedExt: WebExtension?) {
        val portDelegate = object : WebExtension.PortDelegate {
            override fun onPortMessage(message: Any, port: WebExtension.Port) {
                // GeckoView delivers structured JSONObject directly — avoid toString() + re-parse on 30Hz ticks
                val json = when (message) {
                    is JSONObject -> message
                    is String -> if (message.isNotBlank()) runCatching { JSONObject(message) }.getOrNull() else null
                    else -> runCatching { JSONObject(message.toString()) }.getOrNull()
                }
                if (json != null) {
                    if (synchronized(portLock) { activePort === port }) onBridgeMessage(json)
                }
            }

            override fun onDisconnect(port: WebExtension.Port) {
                synchronized(portLock) {
                    if (activePort === port) {
                        activePort = null
                    }
                }
            }
        }

        val messageDelegate = object : WebExtension.MessageDelegate {
            override fun onConnect(port: WebExtension.Port) {
                port.setDelegate(portDelegate)
                val toFlush: List<JSONObject>
                synchronized(portLock) {
                    activePort = port
                    toFlush = pendingCommands.toList()
                    pendingCommands.clear()
                }
                toFlush.forEach { cmd ->
                    runCatching { port.postMessage(cmd) }
                }
                sendCommand(JSONObject().put("action", "syncState"))
            }
        }

        if (prewarmedExt != null) {
            session.webExtensionController.setMessageDelegate(prewarmedExt, messageDelegate, NATIVE_APP_ID)
            return
        }

        runtime.webExtensionController
            .ensureBuiltIn(EXTENSION_LOCATION, EXTENSION_ID)
            .accept(
                { ext ->
                    ext?.let {
                        session.webExtensionController.setMessageDelegate(it, messageDelegate, NATIVE_APP_ID)
                    }
                },
                { err ->
                    Log.e(TAG, "Failed to install built-in SubJump GeckoView extension", err)
                }
            )
    }

    private fun sendCommand(cmd: JSONObject) {
        geckoView.post {
            val port = synchronized(portLock) { activePort }
            if (port != null) {
                runCatching { port.postMessage(cmd) }
            } else {
                synchronized(portLock) {
                    pendingCommands.add(cmd)
                    if (pendingCommands.size > 24) pendingCommands.removeAt(0)
                }
            }
        }
    }

    fun setVisibleAndActive(visible: Boolean) {
        geckoView.post {
            geckoView.visibility = if (visible) View.VISIBLE else View.INVISIBLE
            session.setActive(visible)
        }
    }

    fun exitFullscreen() {
        geckoView.post { session.exitFullScreen() }
    }

    fun seekTo(sec: Double, autoPlay: Boolean = true) =
        sendCommand(JSONObject().put("action", "seekTo").put("sec", sec).put("autoPlay", autoPlay))

    fun seekToCue(cueIndex: Int, sec: Double, autoPlay: Boolean = true) =
        sendCommand(
            JSONObject()
                .put("action", "seekToCue")
                .put("cueIndex", cueIndex)
                .put("sec", sec)
                .put("autoPlay", autoPlay)
        )

    fun togglePlay() = sendCommand(JSONObject().put("action", "togglePlay"))
    fun play() = sendCommand(JSONObject().put("action", "play"))
    fun pause() = sendCommand(JSONObject().put("action", "pause"))
    fun prevCue() = sendCommand(JSONObject().put("action", "prevCue"))
    fun nextCue() = sendCommand(JSONObject().put("action", "nextCue"))
    fun replayCue() = sendCommand(JSONObject().put("action", "replayCue"))

    fun setPlaybackRate(rate: Float) =
        sendCommand(JSONObject().put("action", "setPlaybackRate").put("rate", rate.toDouble()))

    fun setLoopCue(enabled: Boolean, cueIndex: Int = -1, endCueIndex: Int = -1) =
        sendCommand(
            JSONObject()
                .put("action", "setLoopCue")
                .put("enabled", enabled)
                .put("cueIndex", cueIndex)
                .put("endCueIndex", endCueIndex)
        )

    fun setAutoPause(enabled: Boolean) =
        sendCommand(JSONObject().put("action", "setAutoPause").put("enabled", enabled))

    fun setStudyMode(enabled: Boolean) =
        sendCommand(JSONObject().put("action", "setStudyMode").put("enabled", enabled))

    fun setShowWebHeader(show: Boolean) =
        sendCommand(JSONObject().put("action", "setShowWebHeader").put("show", show))

    fun setHideNativeCaptions(enabled: Boolean) =
        sendCommand(JSONObject().put("action", "setHideNativeCaptions").put("enabled", enabled))

    fun setAutoSkipAds(enabled: Boolean) =
        sendCommand(JSONObject().put("action", "setAutoSkipAds").put("enabled", enabled))

    fun setSentenceMergeMode(mode: String) =
        sendCommand(JSONObject().put("action", "setSentenceMergeMode").put("mode", mode))

    fun setThemePalette(
        isLight: Boolean,
        canvasCss: String,
        surfaceCss: String,
        elevatedCss: String,
        textPrimaryCss: String,
        textSecondaryCss: String,
        borderCss: String,
        chipBgCss: String,
        accentCss: String,
        accentSecondaryCss: String,
        accentOnCss: String,
        overlayBgCss: String,
        overlayBorderCss: String,
        overlayGlowCss: String,
        overlayWordBgCss: String,
        overlayWordLineCss: String,
        overlayRadiusPx: Int,
        overlayMotionCss: String,
    ) {
        geckoView.post {
            runCatching { geckoView.setBackgroundColor(Color.parseColor(canvasCss)) }
        }
        sendCommand(
            JSONObject()
                .put("action", "setThemePalette")
                .put("isLight", isLight)
                .put("canvasCss", canvasCss)
                .put("surfaceCss", surfaceCss)
                .put("elevatedCss", elevatedCss)
                .put("textPrimaryCss", textPrimaryCss)
                .put("textSecondaryCss", textSecondaryCss)
                .put("borderCss", borderCss)
                .put("chipBgCss", chipBgCss)
                .put("accentCss", accentCss)
                .put("accentSecondaryCss", accentSecondaryCss)
                .put("accentOnCss", accentOnCss)
                .put("overlayBgCss", overlayBgCss)
                .put("overlayBorderCss", overlayBorderCss)
                .put("overlayGlowCss", overlayGlowCss)
                .put("wordBgCss", overlayWordBgCss)
                .put("wordLineCss", overlayWordLineCss)
                .put("overlayRadiusPx", overlayRadiusPx)
                .put("overlayMotionCss", overlayMotionCss)
        )
    }

    fun setOverlayConfig(
        showOverlay: Boolean,
        showTranslations: Boolean,
        backdropMode: String,
        blurTranslation: Boolean,
        fontSizePx: Int = 20,
        videoVerticalBias: Float = 1f / 3f,
    ) = sendCommand(
        JSONObject()
            .put("action", "setOverlayConfig")
            .put("showOverlay", showOverlay)
            .put("showTranslations", showTranslations)
            .put("backdropMode", backdropMode)
            .put("blurTranslation", blurTranslation)
            .put("fontSizePx", fontSizePx.coerceIn(14, 34))
            .put("videoVerticalBias", videoVerticalBias.coerceIn(0f, 1f).toDouble())
    )

    fun setRules(rules: JSONObject) =
        sendCommand(JSONObject().put("action", "setRules").put("rules", rules))

    fun pushTranslations(entries: Map<Int, String>, reset: Boolean = false) {
        val mapObj = JSONObject()
        for ((idx, text) in entries) {
            mapObj.put(idx.toString(), text)
        }
        sendCommand(
            JSONObject()
                .put("action", "setTranslations")
                .put("map", mapObj)
                .put("reset", reset)
        )
    }

    fun selectTrack(trackId: String) =
        sendCommand(JSONObject().put("action", "selectTrack").put("trackId", trackId))

    fun reloadSubtitles() = sendCommand(JSONObject().put("action", "reloadSubtitles"))

    fun refreshHomeFeed() = sendCommand(JSONObject().put("action", "refreshHomeFeed"))

    fun selectHomeChip(index: Int, generation: Int) =
        sendCommand(JSONObject().put("action", "selectHomeChip").put("index", index).put("generation", generation))

    fun loadMoreHomeFeed(known: List<String>, generation: Int) =
        sendCommand(JSONObject().put("action", "loadMoreHomeFeed")
            .put("known", org.json.JSONArray(known)).put("generation", generation))

    fun navigateHomeSpa() {
        geckoView.post {
            val port = synchronized(portLock) { activePort }
            if (port != null) {
                runCatching { port.postMessage(JSONObject().put("action", "navigateHome")) }
                    .onFailure { session.loadUri(YOUTUBE_HOME_URL) }
            } else {
                session.loadUri(YOUTUBE_HOME_URL)
            }
        }
    }

    fun navigateToPath(path: String) {
        val normalized = if (path.startsWith("/")) path else "/$path"
        val fullUrl = "https://www.youtube.com$normalized"
        geckoView.post {
            val port = synchronized(portLock) { activePort }
            if (port != null) {
                runCatching {
                    port.postMessage(JSONObject().put("action", "navigatePath").put("path", normalized))
                }.onFailure {
                    session.loadUri(fullUrl)
                }
            } else {
                session.loadUri(fullUrl)
            }
        }
    }

    fun loadHomeHard() {
        geckoView.post { session.loadUri(YOUTUBE_HOME_URL) }
    }

    fun loadUrl(url: String) {
        geckoView.post { session.loadUri(url) }
    }

    fun loadVideoAt(videoId: String, timestampSec: Double) {
        val sec = timestampSec.toInt().coerceAtLeast(0)
        val url = if (sec > 0) {
            "https://www.youtube.com/watch?v=$videoId&t=${sec}s"
        } else {
            "https://www.youtube.com/watch?v=$videoId"
        }
        geckoView.post { session.loadUri(url) }
    }

    fun navigateToVideoSpa(videoId: String, timestampSec: Double = 0.0) {
        val cleanId = videoId.trim()
        if (cleanId.isEmpty()) return
        val sec = timestampSec.toInt().coerceAtLeast(0)
        geckoView.post {
            val port = synchronized(portLock) { activePort }
            if (port != null) {
                runCatching {
                    port.postMessage(
                        JSONObject()
                            .put("action", "navigateWatch")
                            .put("videoId", cleanId)
                            .put("sec", sec)
                    )
                }.onFailure {
                    loadVideoAt(cleanId, sec.toDouble())
                }
            } else {
                loadVideoAt(cleanId, sec.toDouble())
            }
        }
    }

    fun canGoBack(): Boolean = canGoBackFlag

    fun goBack() {
        geckoView.post {
            if (canGoBackFlag) session.goBack()
        }
    }

    fun reloadPage() {
        geckoView.post { session.reload() }
    }

    fun clearCache() {
        geckoView.post {
            runtime.storageController.clearData(StorageController.ClearFlags.ALL_CACHES)
        }
    }

    // Gecko renders into a separate surface. A window preference does not propagate to it.
    private var preferredRate = 0f
    private var videoHolder: SurfaceHolder? = null
    private val rateCallback = object : SurfaceHolder.Callback {
        override fun surfaceCreated(holder: SurfaceHolder) = applySurfaceRate(holder)
        override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) = Unit
        override fun surfaceDestroyed(holder: SurfaceHolder) = Unit
    }

    private fun applySurfaceRate(holder: SurfaceHolder) {
        if (Build.VERSION.SDK_INT < 30 || !holder.surface.isValid) return
        runCatching { holder.surface.setFrameRate(preferredRate, Surface.FRAME_RATE_COMPATIBILITY_DEFAULT) }
            .onFailure { Log.w(TAG, "Could not apply video surface refresh rate", it) }
    }

    fun requestFrameRate(rate: Float) {
        if (Build.VERSION.SDK_INT < 30) return
        fun findHolder(view: View): SurfaceHolder? {
            if (view is SurfaceView) return view.holder
            if (view is ViewGroup) {
                for (index in 0 until view.childCount) findHolder(view.getChildAt(index))?.let { return it }
            }
            return null
        }
        val holder = findHolder(geckoView)
        if (holder === videoHolder && preferredRate == rate) return
        preferredRate = rate
        if (holder !== videoHolder) {
            videoHolder?.removeCallback(rateCallback)
            videoHolder = holder
            holder?.addCallback(rateCallback)
        }
        holder?.let(::applySurfaceRate)
    }

    fun destroy() {
        videoHolder?.removeCallback(rateCallback)
        videoHolder = null
        synchronized(portLock) {
            activePort = null
            pendingCommands.clear()
        }
        geckoView.releaseSession()
        session.close()
    }

    companion object {
        private const val TAG = "SubJumpGecko"
        const val YOUTUBE_HOME_URL = "https://www.youtube.com/"
        const val EXTENSION_LOCATION = "resource://android/assets/subjump_ext/"
        const val EXTENSION_ID = "subjump@subjump.app"
        private const val NATIVE_APP_ID = "subjump"
    }
}
