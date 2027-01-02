package com.subjump.tablet.data

import android.content.Context
import com.subjump.tablet.model.ApiProvider
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.MotionProfile
import com.subjump.tablet.model.SubtitleSizes
import com.subjump.tablet.model.LastWatchedVideo
import com.subjump.tablet.model.OverlayBackdropStyle
import com.subjump.tablet.model.ReviewAutoPlayMode
import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.ScrollEasingStyle
import com.subjump.tablet.model.ScrollMotionMode
import com.subjump.tablet.model.SentenceMergeMode
import com.subjump.tablet.model.SubtitleTranslateEngine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.abs
import kotlin.math.roundToInt

class SettingsStore(context: Context) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val _settings = MutableStateFlow(load())
    val settings: StateFlow<AppSettings> = _settings.asStateFlow()

    private val contextForProgress = context.getSharedPreferences("home_progress", 0)
    private val _watchHistory = MutableStateFlow(loadWatchHistory())
    val watchHistory: StateFlow<List<LastWatchedVideo>> = _watchHistory.asStateFlow()

    private val _lastWatched = MutableStateFlow(_watchHistory.value.firstOrNull() ?: loadLegacyLastWatched())
    val lastWatched: StateFlow<LastWatchedVideo?> = _lastWatched.asStateFlow()

    private fun load(): AppSettings {
        val defaults = AppSettings()
        val storedMergeMode = prefs.getString(KEY_SENTENCE_MERGE_MODE, null)
        val resolvedMergeMode = if (storedMergeMode != null) {
            SentenceMergeMode.fromCode(storedMergeMode)
        } else if (prefs.contains(KEY_SMART_SENTENCE_MERGE) && !prefs.getBoolean(KEY_SMART_SENTENCE_MERGE, true)) {
            SentenceMergeMode.OFF
        } else {
            defaults.sentenceMergeMode
        }
        // The old shared keys remain the landscape values. Seed portrait before either can be edited.
        val landscape = SubtitleSizes(
            prefs.getFloat(KEY_FONT_SIZE, defaults.landscapeSizes.sidebarSp),
            prefs.getFloat(KEY_OVERLAY_FONT_SIZE, defaults.landscapeSizes.overlayPx),
        ).bounded()
        val portrait = SubtitleSizes(
            prefs.getFloat(KEY_PORTRAIT_FONT_SIZE, landscape.sidebarSp),
            prefs.getFloat(KEY_PORTRAIT_OVERLAY_FONT_SIZE, landscape.overlayPx),
        ).bounded()
        return AppSettings(
            preferHighRefreshRate = prefs.getBoolean(KEY_HIGH_REFRESH, defaults.preferHighRefreshRate),
            hapticsEnabled = prefs.getBoolean(KEY_HAPTICS_ENABLED, defaults.hapticsEnabled),
            tactileSoundEnabled = prefs.getBoolean(KEY_TACTILE_SOUND, defaults.tactileSoundEnabled),
            colorTheme = AppColorTheme.fromCode(prefs.getString(KEY_COLOR_THEME, defaults.colorTheme.code)),
            motionProfile = MotionProfile.fromCode(prefs.getString(KEY_MOTION_PROFILE, defaults.motionProfile.code)),
            subtitlePanelOnLeft = prefs.getBoolean(KEY_SUBTITLE_PANEL_ON_LEFT, defaults.subtitlePanelOnLeft),
            maskSidebarTranslation = prefs.getBoolean(KEY_MASK_SIDEBAR_ZH, defaults.maskSidebarTranslation),
            apiProvider = ApiProvider.fromCode(prefs.getString(KEY_API_PROVIDER, defaults.apiProvider.code)),
            apiBaseUrl = prefs.getString(KEY_API_BASE_URL, defaults.apiBaseUrl) ?: defaults.apiBaseUrl,
            apiKey = loadDecryptedApiKey(defaults.apiKey),
            apiModel = prefs.getString(KEY_API_MODEL, defaults.apiModel) ?: defaults.apiModel,
            aiThinkingEnabled = prefs.getBoolean(KEY_AI_THINKING, defaults.aiThinkingEnabled),
            subtitleTranslateEngine = SubtitleTranslateEngine.fromCode(
                prefs.getString(KEY_TRANSLATE_ENGINE, defaults.subtitleTranslateEngine.code)
            ),
            targetLanguage = prefs.getString(KEY_TARGET_LANG, defaults.targetLanguage) ?: defaults.targetLanguage,
            autoTranslate = prefs.getBoolean(KEY_AUTO_TRANSLATE, defaults.autoTranslate),
            defaultStudyMode = prefs.getBoolean(KEY_DEFAULT_STUDY_MODE, defaults.defaultStudyMode),
            showVideoOverlay = prefs.getBoolean(KEY_SHOW_VIDEO_OVERLAY, defaults.showVideoOverlay),
            overlayBackdrop = OverlayBackdropStyle.fromCode(
                prefs.getString(KEY_OVERLAY_BACKDROP, defaults.overlayBackdrop.code)
            ),
            blurOverlayTranslation = prefs.getBoolean(KEY_BLUR_OVERLAY_ZH, defaults.blurOverlayTranslation),
            scrollMotionMode = ScrollMotionMode.fromCode(
                prefs.getString(KEY_SCROLL_MOTION, defaults.scrollMotionMode.code)
            ),
            scrollEasingStyle = ScrollEasingStyle.fromCode(
                prefs.getString(KEY_SCROLL_EASING_STYLE, defaults.scrollEasingStyle.code)
            ),
            dimInactiveCues = prefs.getBoolean(KEY_DIM_INACTIVE_CUES, defaults.dimInactiveCues),
            phraseUnderlineEnabled = prefs.getBoolean(KEY_PHRASE_UNDERLINE, defaults.phraseUnderlineEnabled),
            sentenceMergeMode = resolvedMergeMode,
            autoSkipAds = prefs.getBoolean(KEY_AUTO_SKIP_ADS, defaults.autoSkipAds),
            hideNativeCaptions = prefs.getBoolean(KEY_HIDE_NATIVE_CAPTIONS, defaults.hideNativeCaptions),
            autoResumeAfterLookup = prefs.getBoolean(KEY_AUTO_RESUME_LOOKUP, defaults.autoResumeAfterLookup),
            landscapeSizes = landscape,
            portraitSizes = portrait,
            landscapeSplitRatio = prefs.getFloat(KEY_LANDSCAPE_SPLIT_RATIO, defaults.landscapeSplitRatio)
                .coerceIn(LANDSCAPE_SPLIT_MIN, LANDSCAPE_SPLIT_MAX),
            portraitSplitRatio = prefs.getFloat(KEY_PORTRAIT_SPLIT_RATIO, defaults.portraitSplitRatio)
                .coerceIn(PORTRAIT_SPLIT_MIN, PORTRAIT_SPLIT_MAX),
            videoVerticalBias = prefs.getFloat(KEY_VIDEO_VERTICAL_BIAS, defaults.videoVerticalBias)
                .coerceIn(VIDEO_VERTICAL_BIAS_MIN, VIDEO_VERTICAL_BIAS_MAX),
            reviewQueueOrder = ReviewQueueOrder.fromCode(
                prefs.getString(KEY_REVIEW_ORDER, defaults.reviewQueueOrder.code)
            ),
            reviewAutoPlayMode = ReviewAutoPlayMode.fromCode(
                prefs.getString(KEY_REVIEW_AUTO_PLAY, defaults.reviewAutoPlayMode.code)
            ),
            speedPreset1 = normalizeSpeedPreset(prefs.getFloat(KEY_SPEED_PRESET_1, defaults.speedPreset1)),
            speedPreset2 = normalizeSpeedPreset(prefs.getFloat(KEY_SPEED_PRESET_2, defaults.speedPreset2)),
            speedPreset3 = normalizeSpeedPreset(prefs.getFloat(KEY_SPEED_PRESET_3, defaults.speedPreset3)),
            inspectorFontScale = prefs.getFloat(KEY_INSPECTOR_FONT_SCALE, defaults.inspectorFontScale)
                .coerceIn(INSPECTOR_FONT_SCALE_MIN, INSPECTOR_FONT_SCALE_MAX),
            inspectorWidthDp = prefs.getFloat(KEY_INSPECTOR_WIDTH_DP, defaults.inspectorWidthDp)
                .let { if (it <= 0f) 0f else it.coerceIn(INSPECTOR_WIDTH_MIN_DP, INSPECTOR_WIDTH_MAX_DP) },
            inspectorHeightDp = prefs.getFloat(KEY_INSPECTOR_HEIGHT_DP, defaults.inspectorHeightDp)
                .let { if (it <= 0f) 0f else it.coerceIn(INSPECTOR_HEIGHT_MIN_DP, INSPECTOR_HEIGHT_MAX_DP) },
            inspectorPosXFrac = prefs.getFloat(KEY_INSPECTOR_POS_X_FRAC, defaults.inspectorPosXFrac)
                .let { if (it < 0f) -1f else it.coerceIn(0f, 1f) },
            inspectorPosYFrac = prefs.getFloat(KEY_INSPECTOR_POS_Y_FRAC, defaults.inspectorPosYFrac)
                .let { if (it < 0f) -1f else it.coerceIn(0f, 1f) },
        )
    }

    private fun loadDecryptedApiKey(defaultVal: String): String {
        val raw = prefs.getString(KEY_API_KEY, null) ?: return defaultVal
        if (raw.isBlank()) return ""
        val plain = ApiKeyCipher.decrypt(raw)
        if (plain.isNotEmpty() && !ApiKeyCipher.isEncrypted(raw)) {
            // Transparent one-time upgrade of legacy plaintext API key to Keystore AES-GCM
            val encrypted = ApiKeyCipher.encrypt(plain)
            if (ApiKeyCipher.isEncrypted(encrypted)) {
                prefs.edit().putString(KEY_API_KEY, encrypted).apply()
            }
        }
        return plain
    }

    private fun loadLegacyLastWatched(): LastWatchedVideo? {
        val id = prefs.getString(KEY_LAST_VIDEO_ID, null)?.trim().orEmpty()
        if (id.isEmpty()) return null
        val title = prefs.getString(KEY_LAST_VIDEO_TITLE, "").orEmpty()
        val timeSec = prefs.getFloat(KEY_LAST_VIDEO_TIME, 0f).toDouble().coerceAtLeast(0.0)
        val updatedAt = prefs.getLong(KEY_LAST_VIDEO_AT, 0L)
        return LastWatchedVideo(
            videoId = id,
            title = title,
            timestampSec = timeSec,
            updatedAt = updatedAt,
            durationSec = prefs.getFloat(KEY_LAST_VIDEO_DURATION, 0f).toDouble(),
        )
    }

    private fun loadWatchHistory(): List<LastWatchedVideo> {
        val raw = prefs.getString(KEY_WATCH_HISTORY_JSON, null)
        val parsed = if (!raw.isNullOrBlank()) parseWatchHistoryJson(raw) else emptyList()
        if (parsed.isNotEmpty()) return parsed
        return listOfNotNull(loadLegacyLastWatched())
    }

    private fun persistWatchHistory(list: List<LastWatchedVideo>) {
        prefs.edit()
            .putString(KEY_WATCH_HISTORY_JSON, serializeWatchHistoryJson(list))
            .apply()
    }

    fun update(transform: (AppSettings) -> AppSettings) {
        val prev = _settings.value
        val rawNext = transform(prev)
        val next = rawNext.copy(
            landscapeSizes = rawNext.landscapeSizes.bounded(),
            portraitSizes = rawNext.portraitSizes.bounded(),
            landscapeSplitRatio = rawNext.landscapeSplitRatio.coerceIn(LANDSCAPE_SPLIT_MIN, LANDSCAPE_SPLIT_MAX),
            portraitSplitRatio = rawNext.portraitSplitRatio.coerceIn(PORTRAIT_SPLIT_MIN, PORTRAIT_SPLIT_MAX),
            videoVerticalBias = rawNext.videoVerticalBias.coerceIn(VIDEO_VERTICAL_BIAS_MIN, VIDEO_VERTICAL_BIAS_MAX),
            speedPreset1 = normalizeSpeedPreset(rawNext.speedPreset1),
            speedPreset2 = normalizeSpeedPreset(rawNext.speedPreset2),
            speedPreset3 = normalizeSpeedPreset(rawNext.speedPreset3),
            inspectorFontScale = rawNext.inspectorFontScale.coerceIn(INSPECTOR_FONT_SCALE_MIN, INSPECTOR_FONT_SCALE_MAX),
            inspectorWidthDp = if (rawNext.inspectorWidthDp <= 0f) 0f else rawNext.inspectorWidthDp.coerceIn(INSPECTOR_WIDTH_MIN_DP, INSPECTOR_WIDTH_MAX_DP),
            inspectorHeightDp = if (rawNext.inspectorHeightDp <= 0f) 0f else rawNext.inspectorHeightDp.coerceIn(INSPECTOR_HEIGHT_MIN_DP, INSPECTOR_HEIGHT_MAX_DP),
            inspectorPosXFrac = if (rawNext.inspectorPosXFrac < 0f) -1f else rawNext.inspectorPosXFrac.coerceIn(0f, 1f),
            inspectorPosYFrac = if (rawNext.inspectorPosYFrac < 0f) -1f else rawNext.inspectorPosYFrac.coerceIn(0f, 1f),
        )
        if (next == prev) return
        _settings.value = next
        prefs.edit()
            .putBoolean(KEY_HIGH_REFRESH, next.preferHighRefreshRate)
            .putBoolean(KEY_HAPTICS_ENABLED, next.hapticsEnabled)
            .putBoolean(KEY_TACTILE_SOUND, next.tactileSoundEnabled)
            .putString(KEY_COLOR_THEME, next.colorTheme.code)
            .putString(KEY_MOTION_PROFILE, next.motionProfile.code)
            .putBoolean(KEY_SUBTITLE_PANEL_ON_LEFT, next.subtitlePanelOnLeft)
            .putBoolean(KEY_MASK_SIDEBAR_ZH, next.maskSidebarTranslation)
            .putString(KEY_API_PROVIDER, next.apiProvider.code)
            .putString(KEY_API_BASE_URL, next.apiBaseUrl.trim())
            .putString(KEY_API_KEY, ApiKeyCipher.encrypt(next.apiKey.trim()))
            .putString(KEY_API_MODEL, next.apiModel.trim())
            .putBoolean(KEY_AI_THINKING, next.aiThinkingEnabled)
            .putString(KEY_TRANSLATE_ENGINE, next.subtitleTranslateEngine.code)
            .putString(KEY_TARGET_LANG, next.targetLanguage)
            .putBoolean(KEY_AUTO_TRANSLATE, next.autoTranslate)
            .putBoolean(KEY_DEFAULT_STUDY_MODE, next.defaultStudyMode)
            .putBoolean(KEY_SHOW_VIDEO_OVERLAY, next.showVideoOverlay)
            .putString(KEY_OVERLAY_BACKDROP, next.overlayBackdrop.code)
            .putBoolean(KEY_BLUR_OVERLAY_ZH, next.blurOverlayTranslation)
            .putString(KEY_SCROLL_MOTION, next.scrollMotionMode.code)
            .putString(KEY_SCROLL_EASING_STYLE, next.scrollEasingStyle.code)
            .putBoolean(KEY_DIM_INACTIVE_CUES, next.dimInactiveCues)
            .putBoolean(KEY_PHRASE_UNDERLINE, next.phraseUnderlineEnabled)
            .putString(KEY_SENTENCE_MERGE_MODE, next.sentenceMergeMode.code)
            .putBoolean(KEY_SMART_SENTENCE_MERGE, next.sentenceMergeMode != SentenceMergeMode.OFF)
            .putBoolean(KEY_AUTO_SKIP_ADS, next.autoSkipAds)
            .putBoolean(KEY_HIDE_NATIVE_CAPTIONS, next.hideNativeCaptions)
            .putBoolean(KEY_AUTO_RESUME_LOOKUP, next.autoResumeAfterLookup)
            .putFloat(KEY_FONT_SIZE, next.landscapeSizes.sidebarSp)
            .putFloat(KEY_OVERLAY_FONT_SIZE, next.landscapeSizes.overlayPx)
            .putFloat(KEY_PORTRAIT_FONT_SIZE, next.portraitSizes.sidebarSp)
            .putFloat(KEY_PORTRAIT_OVERLAY_FONT_SIZE, next.portraitSizes.overlayPx)
            .putFloat(KEY_LANDSCAPE_SPLIT_RATIO, next.landscapeSplitRatio)
            .putFloat(KEY_PORTRAIT_SPLIT_RATIO, next.portraitSplitRatio)
            .putFloat(KEY_VIDEO_VERTICAL_BIAS, next.videoVerticalBias)
            .putString(KEY_REVIEW_ORDER, next.reviewQueueOrder.code)
            .putString(KEY_REVIEW_AUTO_PLAY, next.reviewAutoPlayMode.code)
            .putFloat(KEY_SPEED_PRESET_1, next.speedPreset1)
            .putFloat(KEY_SPEED_PRESET_2, next.speedPreset2)
            .putFloat(KEY_SPEED_PRESET_3, next.speedPreset3)
            .putFloat(KEY_INSPECTOR_FONT_SCALE, next.inspectorFontScale)
            .putFloat(KEY_INSPECTOR_WIDTH_DP, next.inspectorWidthDp)
            .putFloat(KEY_INSPECTOR_HEIGHT_DP, next.inspectorHeightDp)
            .putFloat(KEY_INSPECTOR_POS_X_FRAC, next.inspectorPosXFrac)
            .putFloat(KEY_INSPECTOR_POS_Y_FRAC, next.inspectorPosYFrac)
            .apply()
    }

    fun saveLastWatched(videoId: String, title: String, timestampSec: Double, force: Boolean = false, durationSec: Double = 0.0) {
        val cleanId = videoId.trim()
        if (cleanId.isEmpty()) return
        val strippedTitle = title.trim().removeSuffix("- YouTube").trim()
        val cleanTitle = if (strippedTitle.equals("YouTube", ignoreCase = true)) "" else strippedTitle
        val clampedTime = timestampSec.coerceAtLeast(0.0)
        val prev = _lastWatched.value
        val sameVideo = prev?.videoId == cleanId
        val titleImproved = cleanTitle.isNotEmpty() && cleanTitle != prev?.title
        val timeChangedEnough = prev == null || abs(clampedTime - prev.timestampSec) >= 5.0
        val duration = durationSec.takeIf { it.isFinite() && it > 0.0 } ?: if (sameVideo) prev.durationSec else 0.0
        if (!force && sameVideo && !titleImproved && !timeChangedEnough && abs(duration - prev.durationSec) < 0.5) return

        val existing = _watchHistory.value.firstOrNull { it.videoId == cleanId }
        val resolvedTitle = cleanTitle.ifEmpty {
            if (sameVideo) prev.title else existing?.title.orEmpty()
        }
        val resolvedDuration = if (duration > 0.0) duration else existing?.durationSec ?: 0.0
        val entry = LastWatchedVideo(
            videoId = cleanId,
            title = resolvedTitle,
            timestampSec = clampedTime,
            durationSec = resolvedDuration,
            updatedAt = System.currentTimeMillis(),
        )
        if (resolvedDuration > 0 && clampedTime > 0) {
            contextForProgress.edit().putFloat(cleanId, (clampedTime / resolvedDuration).toFloat().coerceIn(0f, 1f)).apply()
        }
        _lastWatched.value = entry
        val nextHistory = upsertWatchHistory(_watchHistory.value, entry, MAX_WATCH_HISTORY)
        _watchHistory.value = nextHistory
        prefs.edit()
            .putString(KEY_LAST_VIDEO_ID, entry.videoId)
            .putString(KEY_LAST_VIDEO_TITLE, entry.title)
            .putFloat(KEY_LAST_VIDEO_DURATION, entry.durationSec.toFloat())
            .putFloat(KEY_LAST_VIDEO_TIME, entry.timestampSec.toFloat())
            .putLong(KEY_LAST_VIDEO_AT, entry.updatedAt)
            .putString(KEY_WATCH_HISTORY_JSON, serializeWatchHistoryJson(nextHistory))
            .apply()
    }

    fun removeFromWatchHistory(videoId: String) {
        val next = _watchHistory.value.filterNot { it.videoId == videoId }
        _watchHistory.value = next
        if (_lastWatched.value?.videoId == videoId) {
            _lastWatched.value = next.firstOrNull()
        }
        persistWatchHistory(next)
    }

    fun clearWatchHistory() {
        _watchHistory.value = emptyList()
        clearLastWatched()
        prefs.edit().remove(KEY_WATCH_HISTORY_JSON).apply()
    }

    fun clearLastWatched() {
        _lastWatched.value = null
        prefs.edit()
            .remove(KEY_LAST_VIDEO_ID)
            .remove(KEY_LAST_VIDEO_TITLE)
            .remove(KEY_LAST_VIDEO_DURATION)
            .remove(KEY_LAST_VIDEO_TIME)
            .remove(KEY_LAST_VIDEO_AT)
            .apply()
    }

    companion object {
        const val LANDSCAPE_SPLIT_MIN = 0.44f
        const val LANDSCAPE_SPLIT_MAX = 0.76f
        const val DEFAULT_LANDSCAPE_SPLIT = 0.62f

        const val PORTRAIT_SPLIT_MIN = 0.24f
        const val PORTRAIT_SPLIT_MAX = 0.70f
        const val DEFAULT_PORTRAIT_SPLIT = 0.42f

        const val VIDEO_VERTICAL_BIAS_MIN = 0.0f
        const val VIDEO_VERTICAL_BIAS_MAX = 1.0f
        const val DEFAULT_VIDEO_VERTICAL_BIAS = 1f / 3f

        const val SPEED_PRESET_MIN = 0.25f
        const val SPEED_PRESET_MAX = 2.0f
        const val DEFAULT_SPEED_PRESET_1 = 0.5f
        const val DEFAULT_SPEED_PRESET_2 = 1.0f
        const val DEFAULT_SPEED_PRESET_3 = 1.5f

        fun normalizeSpeedPreset(rate: Float): Float {
            if (!rate.isFinite()) return DEFAULT_SPEED_PRESET_2
            val clamped = rate.coerceIn(SPEED_PRESET_MIN, SPEED_PRESET_MAX)
            return ((clamped * 20f).roundToInt() / 20f).coerceIn(SPEED_PRESET_MIN, SPEED_PRESET_MAX)
        }

        const val INSPECTOR_FONT_SCALE_MIN = 0.80f
        const val INSPECTOR_FONT_SCALE_MAX = 1.45f
        const val INSPECTOR_WIDTH_MIN_DP = 292f
        const val INSPECTOR_WIDTH_MAX_DP = 680f
        const val INSPECTOR_HEIGHT_MIN_DP = 300f
        const val INSPECTOR_HEIGHT_MAX_DP = 760f

        private const val PREFS_NAME = "subjump_tablet_settings"
        private const val KEY_HIGH_REFRESH = "prefer_high_refresh"
        private const val KEY_HAPTICS_ENABLED = "haptics_enabled"
        private const val KEY_TACTILE_SOUND = "tactile_sound_enabled"
        private const val KEY_COLOR_THEME = "color_theme"
        private const val KEY_MOTION_PROFILE = "motion_profile"
        private const val KEY_SUBTITLE_PANEL_ON_LEFT = "subtitle_panel_on_left"
        private const val KEY_MASK_SIDEBAR_ZH = "mask_sidebar_zh"
        private const val KEY_API_PROVIDER = "api_provider"
        private const val KEY_API_BASE_URL = "api_base_url"
        private const val KEY_API_KEY = "api_key"
        private const val KEY_API_MODEL = "api_model"
        private const val KEY_AI_THINKING = "ai_thinking_enabled"
        private const val KEY_TRANSLATE_ENGINE = "translate_engine"
        private const val KEY_TARGET_LANG = "target_lang"
        private const val KEY_AUTO_TRANSLATE = "auto_translate"
        private const val KEY_DEFAULT_STUDY_MODE = "default_study_mode"
        private const val KEY_SHOW_VIDEO_OVERLAY = "show_video_overlay"
        private const val KEY_OVERLAY_BACKDROP = "overlay_backdrop"
        private const val KEY_BLUR_OVERLAY_ZH = "blur_overlay_zh"
        private const val KEY_SCROLL_MOTION = "scroll_motion"
        private const val KEY_SCROLL_EASING_STYLE = "scroll_easing_style"
        private const val KEY_DIM_INACTIVE_CUES = "dim_inactive_cues"
        private const val KEY_PHRASE_UNDERLINE = "phrase_underline"
        private const val KEY_SMART_SENTENCE_MERGE = "smart_sentence_merge"
        private const val KEY_SENTENCE_MERGE_MODE = "sentence_merge_mode"
        private const val KEY_AUTO_SKIP_ADS = "auto_skip_ads"
        private const val KEY_HIDE_NATIVE_CAPTIONS = "hide_native_captions"
        private const val KEY_AUTO_RESUME_LOOKUP = "auto_resume_lookup"
        private const val KEY_PORTRAIT_FONT_SIZE = "portrait_font_sp"
        private const val KEY_PORTRAIT_OVERLAY_FONT_SIZE = "portrait_overlay_px"
        private const val KEY_FONT_SIZE = "font_size"
        private const val KEY_OVERLAY_FONT_SIZE = "overlay_font_size_px"
        private const val KEY_LANDSCAPE_SPLIT_RATIO = "landscape_split_ratio"
        private const val KEY_PORTRAIT_SPLIT_RATIO = "portrait_split_ratio"
        private const val KEY_VIDEO_VERTICAL_BIAS = "video_vertical_bias"
        private const val KEY_REVIEW_ORDER = "review_queue_order"
        private const val KEY_REVIEW_AUTO_PLAY = "review_auto_play_mode"
        private const val KEY_SPEED_PRESET_1 = "speed_preset_1"
        private const val KEY_SPEED_PRESET_2 = "speed_preset_2"
        private const val KEY_SPEED_PRESET_3 = "speed_preset_3"
        private const val KEY_INSPECTOR_FONT_SCALE = "inspector_font_scale"
        private const val KEY_INSPECTOR_WIDTH_DP = "inspector_width_dp"
        private const val KEY_INSPECTOR_HEIGHT_DP = "inspector_height_dp"
        private const val KEY_INSPECTOR_POS_X_FRAC = "inspector_pos_x_frac"
        private const val KEY_INSPECTOR_POS_Y_FRAC = "inspector_pos_y_frac"

        private const val KEY_LAST_VIDEO_ID = "last_video_id"
        private const val KEY_LAST_VIDEO_TITLE = "last_video_title"
        private const val KEY_LAST_VIDEO_DURATION = "last_video_duration"
        private const val KEY_LAST_VIDEO_TIME = "last_video_time"
        private const val KEY_LAST_VIDEO_AT = "last_video_at"
        private const val KEY_WATCH_HISTORY_JSON = "watch_history_v1"
        const val MAX_WATCH_HISTORY = 16

        internal fun upsertWatchHistory(
            existing: List<LastWatchedVideo>,
            entry: LastWatchedVideo,
            limit: Int = MAX_WATCH_HISTORY,
        ): List<LastWatchedVideo> {
            val filtered = existing.filterNot { it.videoId == entry.videoId }
            return (listOf(entry) + filtered).take(limit.coerceAtLeast(1))
        }

        internal fun serializeWatchHistoryJson(list: List<LastWatchedVideo>): String {
            val arr = JSONArray()
            for (item in list) {
                arr.put(
                    JSONObject()
                        .put("id", item.videoId)
                        .put("title", item.title)
                        .put("time", item.timestampSec)
                        .put("duration", item.durationSec)
                        .put("at", item.updatedAt)
                )
            }
            return arr.toString()
        }

        internal fun parseWatchHistoryJson(raw: String): List<LastWatchedVideo> = runCatching {
            val arr = JSONArray(raw)
            buildList(arr.length()) {
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    val id = o.optString("id").trim()
                    if (id.isEmpty()) continue
                    add(
                        LastWatchedVideo(
                            videoId = id,
                            title = o.optString("title"),
                            timestampSec = o.optDouble("time", 0.0).coerceAtLeast(0.0),
                            updatedAt = o.optLong("at", 0L),
                            durationSec = o.optDouble("duration", 0.0).coerceAtLeast(0.0),
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }
}
