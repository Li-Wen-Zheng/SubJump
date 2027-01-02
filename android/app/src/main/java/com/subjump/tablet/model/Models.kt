package com.subjump.tablet.model

enum class VocabCategory(val code: String, val labelZh: String) {
    WORD("word", "单词"),
    PHRASE("phrase", "词组"),
    COLLOCATION("collocation", "固定搭配");

    companion object {
        fun fromCode(code: String?): VocabCategory =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: WORD
    }
}

enum class ReviewRating(val labelZh: String) {
    AGAIN("不认识"),
    HARD("模糊"),
    GOOD("认识"),
    EASY("太简单")
}

enum class ApiProvider(val code: String, val labelZh: String) {
    OPENAI_COMPAT("openai_compat", "OpenAI 兼容接口"),
    GEMINI("gemini", "Google Gemini 原生");

    companion object {
        fun fromCode(code: String?): ApiProvider =
            entries.firstOrNull { it.code == code } ?: OPENAI_COMPAT
    }
}

enum class SubtitleTranslateEngine(
    val code: String,
    val labelZh: String,
    val shortLabelZh: String,
    val descZh: String,
    val isFreeMachine: Boolean = true,
) {
    GOOGLE_FREE("google_free", "Google 免费翻译", "Google", "稳定全面，内置备用节点防限流"),
    BING_FREE("bing_free", "必应微软翻译", "必应微软", "微软神经引擎，中英表达自然顺畅"),
    VOLC_FREE("volc_free", "火山翻译", "火山翻译", "字节跳动神经翻译，直连低延迟"),
    CAIYUN_FREE("caiyun_free", "彩云小译", "彩云小译", "原生批量翻译，英译中地道流畅"),
    YANDEX_FREE("yandex_free", "Yandex 翻译", "Yandex", "原生多句并发，抗限流稳健"),
    LLM_API("llm_api", "已配置的 AI API", "AI 大模型", "使用下方自定义的 DeepSeek/OpenAI/Gemini", isFreeMachine = false);

    companion object {
        fun fromCode(code: String?): SubtitleTranslateEngine =
            entries.firstOrNull { it.code == code } ?: GOOGLE_FREE
    }
}

enum class MotionProfile(
    val code: String,
    val labelZh: String,
    val descZh: String,
) {
    RICH("rich", "丰富灵动", "全套物理弹簧、微交互与反馈动效（推荐）"),
    BALANCED("balanced", "均衡顺滑", "适度弹性与柔和过渡，兼顾优雅与克制"),
    MINIMAL("minimal", "精简专注", "极速淡入淡出，减少弹性与装饰动效");

    companion object {
        fun fromCode(code: String?): MotionProfile =
            entries.firstOrNull { it.code == code } ?: RICH
    }
}

/** Matches desktop extension `SidebarScrollEffect` modes (all powered by 120Hz silky spring glide). */
enum class ScrollMotionMode(
    val code: String,
    val labelZh: String,
    val descriptionZh: String,
) {
    DEADZONE("deadzone", "按需滚动", "当前句接近边缘时才滚动"),
    SPRING("spring", "逐句居中", "切换到下一句时，将它移到中间"),
    TELEPROMPTER("teleprompter", "连续滚动", "随语音连续滚动，句子下方显示播放进度");

    companion object {
        fun fromCode(code: String?): ScrollMotionMode =
            entries.firstOrNull { it.code == code } ?: SPRING
    }
}

/** Velocity / easing curve preset when auto-scrolling to the next subtitle cue. */
enum class ScrollEasingStyle(
    val code: String,
    val labelZh: String,
    val descriptionZh: String,
) {
    SILK_GLIDE("silk_glide", "柔云漫滑", "超长缓冲慢速漂移 + 柔和光晕渐隐，静谧沉浸不晃眼（默认）"),
    SPRING_ELASTIC("spring_elastic", "灵动回弹", "真实物理弹簧微过冲与轻回弹，切句 Q 弹有生命力"),
    CRISP_SNAP("crisp_snap", "干脆利落", "极短耗时零拖尾瞬时切句，适合高倍速或快语速刷片");

    companion object {
        fun fromCode(code: String?): ScrollEasingStyle =
            entries.firstOrNull { it.code == code } ?: SILK_GLIDE
    }
}

/** Three-tier smart subtitle segmentation mode. */
enum class SentenceMergeMode(
    val code: String,
    val labelZh: String,
    val descriptionZh: String,
) {
    OFF("off", "关闭", "保留 YouTube 原始逐条字幕，不做拼接"),
    BALANCED("balanced", "适中", "按逗号与合适长度智能断句，避免单条过长（推荐）"),
    SENTENCE("sentence", "完整", "按句末标点自动拼接为完整长句");

    companion object {
        fun fromCode(code: String?): SentenceMergeMode =
            entries.firstOrNull { it.code == code } ?: BALANCED
    }
}

/** Keep persisted codes stable when changing theme names and colors. */
enum class AppColorTheme(
    val code: String,
    val labelZh: String,
    val subtitleZh: String,
    val isLight: Boolean = false,
) {
    OBSIDIAN("obsidian", "石墨", "炭灰与杏橙"),
    OCEAN("ocean", "深海", "藏蓝与青绿"),
    PAPER("paper", "暖纸", "米白与砖红", isLight = true);

    fun next(): AppColorTheme {
        val all = entries
        return all[(ordinal + 1) % all.size]
    }

    companion object {
        fun fromCode(code: String?): AppColorTheme = when (code?.trim()?.lowercase()) {
            "ocean" -> OCEAN
            "paper", "emerald" -> PAPER
            else -> entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: OBSIDIAN
        }
    }
}

enum class AiExplainMode(val code: String, val labelZh: String) {
    WORD_BY_WORD("explain", "逐词拆解"),
    BACKBONE("backbone", "拆分主干");
}

enum class ReviewQueueOrder(val code: String, val labelZh: String, val descZh: String) {
    ADDED_DESC("added-desc", "加入时间", "最新加入的词优先出现（默认）"),
    ADDED_ASC("added-asc", "最早加入", "按最早加入时间顺序出现"),
    RANDOM("random", "随机顺序", "打乱待复习卡片，每次重新洗牌"),
    ALPHA("alpha", "字母表", "按单词 A–Z 字母顺序出现"),
    DUE("due", "记忆到期", "按记忆稳定度与到期时间优先");

    companion object {
        fun fromCode(code: String?): ReviewQueueOrder =
            entries.firstOrNull { it.code == code } ?: ADDED_DESC
    }
}

enum class ReviewAutoPlayMode(val code: String, val labelZh: String, val shortLabelZh: String) {
    SENTENCE("sentence", "默认读原句", "读原句"),
    WORD("word", "默认读单词", "读单词"),
    OFF("off", "关闭自动读", "关自动读");

    companion object {
        fun fromCode(code: String?): ReviewAutoPlayMode =
            entries.firstOrNull { it.code == code } ?: OFF
    }
}

/** Matches desktop extension `OverlayBgMode`. */
enum class OverlayBackdropStyle(val code: String, val labelZh: String) {
    FROSTED("frosted", "轻磨砂"),
    SOFT_PILL("soft-pill", "柔暗底"),
    GRADIENT("gradient", "渐隐带"),
    TRANSPARENT("transparent", "纯透明");

    companion object {
        fun fromCode(code: String?): OverlayBackdropStyle =
            entries.firstOrNull { it.code == code } ?: FROSTED
    }
}

data class ApiPreset(
    val name: String,
    val provider: ApiProvider,
    val baseUrl: String,
    val defaultModel: String,
)

val BUILTIN_API_PRESETS = listOf(
    ApiPreset("DeepSeek", ApiProvider.OPENAI_COMPAT, "https://api.deepseek.com/v1", "deepseek-chat"),
    ApiPreset("OpenAI", ApiProvider.OPENAI_COMPAT, "https://api.openai.com/v1", "gpt-4o-mini"),
    ApiPreset("硅基流动", ApiProvider.OPENAI_COMPAT, "https://api.siliconflow.cn/v1", "Qwen/Qwen2.5-7B-Instruct"),
    ApiPreset("Gemini 原生", ApiProvider.GEMINI, "https://generativelanguage.googleapis.com/v1beta", "gemini-2.5-flash"),
    ApiPreset("本地 Ollama", ApiProvider.OPENAI_COMPAT, "http://127.0.0.1:11434/v1", "qwen2.5:7b"),
)

data class SubtitleTrack(
    val id: String,
    val language: String,
    val label: String,
    val kind: String,
)

data class SubtitleCue(
    val index: Int,
    val id: String,
    val start: Double,
    val end: Double,
    val text: String,
    val wordTokens: List<String> = emptyList(),
)

data class WordProgressState(
    val activeCueIndex: Int = -1,
    val activeWordIndex: Int = -1,
    val passedWordCount: Int = 0,
)

data class PlaybackState(
    val currentUrl: String = "https://www.youtube.com/",
    val isWatchPage: Boolean = false,
    val videoId: String? = null,
    val videoTitle: String = "",
    val currentTime: Double = 0.0,
    val duration: Double = 0.0,
    val paused: Boolean = true,
    val playbackRate: Float = 1.0f,
    val activeCueIndex: Int = -1,
    val isAd: Boolean = false,
    val loopCue: Boolean = false,
    val loopCueIndex: Int = -1,
    val loopCueEndIndex: Int = -1,
    val autoPause: Boolean = false,
    val studyMode: Boolean = true,
    val showVideoOverlay: Boolean = true,
    val showTranslations: Boolean = true,
) {
    val effectiveLoopEndIndex: Int
        get() = if (loopCueEndIndex >= loopCueIndex) loopCueEndIndex else loopCueIndex

    val hasLoopRange: Boolean
        get() = loopCue && loopCueIndex >= 0 && effectiveLoopEndIndex > loopCueIndex
}

enum class ShadowingPhase {
    IDLE,
    RECORDING,
    PLAYING_ORIGINAL,
    PLAYING_RECORDING,
}

data class ShadowingState(
    val panelOpen: Boolean = false,
    val phase: ShadowingPhase = ShadowingPhase.IDLE,
    val startCueIndex: Int = -1,
    val endCueIndex: Int = -1,
    val recordingDurationMs: Long = 0L,
    val amplitude: Float = 0f,
    val hasRecording: Boolean = false,
    val recordedRangeKey: String = "",
    val error: String? = null,
)

enum class SubtitleLoadStatus {
    IDLE,
    LOADING,
    READY,
    EMPTY,
    ERROR,
}

data class VocabItem(
    val id: Long = 0L,
    val term: String,
    val category: VocabCategory = VocabCategory.WORD,
    val phonetic: String = "",
    val meaning: String = "",
    val usageNotes: String = "",
    val exampleSentence: String = "",
    val exampleTranslation: String = "",
    val videoId: String = "",
    val videoTitle: String = "",
    val timestampSec: Double = 0.0,
    val easeFactor: Double = 2.5,
    val intervalDays: Double = 0.0,
    val repetitions: Int = 0,
    val lapses: Int = 0,
    val nextReviewAt: Long = 0L,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
    val srsState: Int = 0,
    val stability: Double = 0.0,
    val difficulty: Double = 5.0,
    val mastered: Boolean = false,
    val dailyScore: Int = 0,
    val dailyDate: String = "",
    val lastReviewAt: Long = 0L,
)

data class WordLookupResult(
    val term: String,
    val category: VocabCategory,
    val phonetic: String = "",
    val partOfSpeech: String = "",
    val meaning: String,
    val contextMeaning: String = "",
    val collocations: List<String> = emptyList(),
    val example: String = "",
    val usedAi: Boolean = false,
    val dictSource: String? = null,
    val senseGroups: List<Pair<String, String>> = emptyList(),
)

data class ExtractedExpression(
    val term: String,
    val category: VocabCategory,
    val phonetic: String = "",
    val meaning: String,
    val usageNotes: String = "",
    val example: String = "",
)

data class LastWatchedVideo(
    val videoId: String,
    val title: String,
    val timestampSec: Double,
    val updatedAt: Long = System.currentTimeMillis(),
    val durationSec: Double = 0.0,
) {
    val progress: Float?
        get() = if (durationSec.isFinite() && durationSec > 0 && timestampSec.isFinite())
            (timestampSec / durationSec).coerceIn(0.0, 1.0).toFloat() else null
}

data class SubtitleSizes(val sidebarSp: Float = 16f, val overlayPx: Float = 20f) {
    fun bounded() = SubtitleSizes(sidebarSp.coerceIn(13f, 22f), overlayPx.coerceIn(14f, 34f))
}

data class AppSettings(
    val preferHighRefreshRate: Boolean = true,
    val hapticsEnabled: Boolean = true,
    val tactileSoundEnabled: Boolean = false,
    val colorTheme: AppColorTheme = AppColorTheme.OBSIDIAN,
    val motionProfile: MotionProfile = MotionProfile.RICH,
    val subtitlePanelOnLeft: Boolean = false,
    val maskSidebarTranslation: Boolean = false,
    val apiProvider: ApiProvider = ApiProvider.OPENAI_COMPAT,
    val apiBaseUrl: String = "https://api.deepseek.com/v1",
    val apiKey: String = "",
    val apiModel: String = "deepseek-chat",
    val aiThinkingEnabled: Boolean = false,
    val subtitleTranslateEngine: SubtitleTranslateEngine = SubtitleTranslateEngine.GOOGLE_FREE,
    val targetLanguage: String = "zh-CN",
    val autoTranslate: Boolean = true,
    val defaultStudyMode: Boolean = true,
    val showVideoOverlay: Boolean = true,
    val overlayBackdrop: OverlayBackdropStyle = OverlayBackdropStyle.FROSTED,
    val blurOverlayTranslation: Boolean = false,
    val scrollMotionMode: ScrollMotionMode = ScrollMotionMode.SPRING,
    val scrollEasingStyle: ScrollEasingStyle = ScrollEasingStyle.SILK_GLIDE,
    val dimInactiveCues: Boolean = true,
    val phraseUnderlineEnabled: Boolean = true,
    val sentenceMergeMode: SentenceMergeMode = SentenceMergeMode.BALANCED,
    val autoSkipAds: Boolean = true,
    val hideNativeCaptions: Boolean = true,
    val autoResumeAfterLookup: Boolean = true,
    val landscapeSizes: SubtitleSizes = SubtitleSizes(),
    val portraitSizes: SubtitleSizes = landscapeSizes,
    val landscapeSplitRatio: Float = 0.62f,
    val portraitSplitRatio: Float = 0.42f,
    val videoVerticalBias: Float = 1f / 3f,
    val reviewQueueOrder: ReviewQueueOrder = ReviewQueueOrder.ADDED_DESC,
    val reviewAutoPlayMode: ReviewAutoPlayMode = ReviewAutoPlayMode.OFF,
    val speedPreset1: Float = 0.5f,
    val speedPreset2: Float = 1.0f,
    val speedPreset3: Float = 1.5f,
    val inspectorFontScale: Float = 1.0f,
    val inspectorWidthDp: Float = 0f,
    val inspectorHeightDp: Float = 0f,
    val inspectorPosXFrac: Float = -1f,
    val inspectorPosYFrac: Float = -1f,
) {
    val speedPresets: List<Float>
        get() = listOf(speedPreset1, speedPreset2, speedPreset3)

    fun sizes(landscape: Boolean) = if (landscape) landscapeSizes else portraitSizes

    fun withSizes(landscape: Boolean, update: (SubtitleSizes) -> SubtitleSizes): AppSettings {
        val sizes = update(sizes(landscape)).bounded()
        return if (landscape) copy(landscapeSizes = sizes) else copy(portraitSizes = sizes)
    }

    val hasApiKey: Boolean
        get() = apiKey.trim().isNotEmpty()
}

fun formatTimestamp(seconds: Double): String {
    val total = seconds.toInt().coerceAtLeast(0)
    val h = total / 3600
    val m = (total % 3600) / 60
    val s = total % 60
    return if (h > 0) {
        String.format("%d:%02d:%02d", h, m, s)
    } else {
        String.format("%02d:%02d", m, s)
    }
}
