package com.subjump.tablet.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.DragInteraction
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.data.SubDictPhraseMatcher
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.MotionProfile
import com.subjump.tablet.model.OverlayBackdropStyle
import com.subjump.tablet.model.ScrollEasingStyle
import com.subjump.tablet.model.ScrollMotionMode
import com.subjump.tablet.model.SentenceMergeMode
import com.subjump.tablet.model.ShadowingState
import com.subjump.tablet.model.SubtitleCue
import com.subjump.tablet.model.SubtitleLoadStatus
import com.subjump.tablet.model.SubtitleTrack
import com.subjump.tablet.model.SubtitleTranslateEngine
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.WordProgressState
import com.subjump.tablet.model.formatTimestamp
import com.subjump.tablet.ui.theme.BouncySurface
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.SubJumpSegmentedControl
import com.subjump.tablet.ui.theme.SubJumpStyle
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import com.subjump.tablet.ui.theme.bouncyClickable
import com.subjump.tablet.ui.theme.paletteForTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.abs
import kotlin.math.roundToInt

private val WORD_EDGE_PUNCT = Regex("^[^\\p{L}\\p{N}']+|[^\\p{L}\\p{N}']+$")
private val BOUNDARY_PUNCT = Regex("[.,;:!?()\\[\\]\"'—–/\\\\]")
private val WHITESPACE_SPLIT = Regex("\\s+")
private val PHRASE_DASH_EFFECT = PathEffect.dashPathEffect(floatArrayOf(6f, 4f), 0f)

private val SILK_GLIDE_EASING = CubicBezierEasing(0.22f, 0.82f, 0.18f, 1.0f)
private val CRISP_SNAP_EASING = CubicBezierEasing(0.10f, 0.92f, 0.22f, 1.0f)

internal fun buildSubtitleScrollSpec(
    delta: Float,
    rate: Float,
    style: ScrollEasingStyle,
): AnimationSpec<Float> {
    if (SubJumpMotion.isMinimal) {
        return tween(durationMillis = 120, easing = CRISP_SNAP_EASING)
    }
    val rateScale = rate.coerceIn(0.8f, 1.8f)
    return when (style) {
        ScrollEasingStyle.SILK_GLIDE -> tween(
            durationMillis = ((780f + abs(delta) * 0.56f) / rateScale).toInt().coerceIn(720, 1120),
            easing = SILK_GLIDE_EASING,
        )
        ScrollEasingStyle.SPRING_ELASTIC -> spring(
            dampingRatio = 0.56f,
            stiffness = (145f * rateScale).coerceIn(115f, 260f),
            visibilityThreshold = 0.35f,
        )
        ScrollEasingStyle.CRISP_SNAP -> tween(
            durationMillis = ((145f + abs(delta) * 0.10f) / rateScale).toInt().coerceIn(130, 210),
            easing = CRISP_SNAP_EASING,
        )
    }
}

internal fun buildSubtitleMarkerSpec(style: ScrollEasingStyle): AnimationSpec<Float> {
    if (SubJumpMotion.isMinimal) return tween(durationMillis = 110, easing = CRISP_SNAP_EASING)
    return when (style) {
        ScrollEasingStyle.SILK_GLIDE -> tween(durationMillis = 740, easing = SILK_GLIDE_EASING)
        ScrollEasingStyle.SPRING_ELASTIC -> spring(dampingRatio = 0.54f, stiffness = 210f)
        ScrollEasingStyle.CRISP_SNAP -> tween(durationMillis = 145, easing = CRISP_SNAP_EASING)
    }
}

internal fun buildSubtitleFocusSpec(style: ScrollEasingStyle): AnimationSpec<Float> {
    if (SubJumpMotion.isMinimal) return tween(durationMillis = 100, easing = CRISP_SNAP_EASING)
    return when (style) {
        ScrollEasingStyle.SILK_GLIDE -> tween(durationMillis = 680, easing = SILK_GLIDE_EASING)
        ScrollEasingStyle.SPRING_ELASTIC -> spring(dampingRatio = 0.56f, stiffness = 280f)
        ScrollEasingStyle.CRISP_SNAP -> tween(durationMillis = 130, easing = CRISP_SNAP_EASING)
    }
}

private data class TokenSpan(
    val tokenIndex: Int,
    val start: Int,
    val end: Int,
    val rawToken: String,
    val cleanedLower: String,
    val matchedPhrase: String?,
)

private data class PhraseCharRange(
    val start: Int,
    val end: Int,
)

private data class CueLayoutModel(
    val joinedText: String,
    val spans: List<TokenSpan>,
    val phraseRanges: List<PhraseCharRange>,
)

private fun tokenizeCueWords(cue: SubtitleCue): List<String> =
    if (cue.wordTokens.isNotEmpty()) cue.wordTokens
    else cue.text.trim().split(WHITESPACE_SPLIT).filter { it.isNotEmpty() }

private fun cleanWordToken(token: String): String =
    token.replace(WORD_EDGE_PUNCT, "").trim()

private fun buildCueLayoutModel(
    cue: SubtitleCue,
    phraseMatcher: SubDictPhraseMatcher?,
): CueLayoutModel {
    val tokens = tokenizeCueWords(cue)
    if (tokens.isEmpty()) {
        return CueLayoutModel(cue.text, emptyList(), emptyList())
    }

    val matchedSpans = if (phraseMatcher != null && tokens.size >= 2) {
        val cleaned = tokens.map { cleanWordToken(it).ifEmpty { null } }
        val canJoin = tokens.indices.map { i ->
            if (i >= tokens.lastIndex) false
            else !BOUNDARY_PUNCT.containsMatchIn(tokens[i].takeLast(1)) &&
                !BOUNDARY_PUNCT.containsMatchIn(tokens[i + 1].take(1))
        }
        phraseMatcher.matchTokens(cleaned, canJoin)
    } else emptyList()

    val phraseByTokenIdx = if (matchedSpans.isEmpty()) {
        emptyMap()
    } else {
        buildMap {
            for (span in matchedSpans) {
                for (k in span.start..span.end) {
                    put(k, span.phrase)
                }
            }
        }
    }

    val sb = StringBuilder(cue.text.length + 16)
    val tokenSpans = ArrayList<TokenSpan>(tokens.size)
    tokens.forEachIndexed { idx, token ->
        if (idx > 0) sb.append(' ')
        val start = sb.length
        sb.append(token)
        val end = sb.length
        tokenSpans.add(
            TokenSpan(
                tokenIndex = idx,
                start = start,
                end = end,
                rawToken = token,
                cleanedLower = cleanWordToken(token).lowercase(),
                matchedPhrase = phraseByTokenIdx[idx],
            )
        )
    }

    val phraseRanges = if (matchedSpans.isEmpty()) {
        emptyList()
    } else {
        matchedSpans.mapNotNull { span ->
            val first = tokenSpans.getOrNull(span.start) ?: return@mapNotNull null
            val last = tokenSpans.getOrNull(span.end) ?: return@mapNotNull null
            PhraseCharRange(first.start, last.end)
        }
    }

    return CueLayoutModel(
        joinedText = sb.toString(),
        spans = tokenSpans,
        phraseRanges = phraseRanges,
    )
}

@Composable
fun SubtitlePanel(
    isLandscape: Boolean,
    tracks: List<SubtitleTrack>,
    activeTrackId: String?,
    cues: List<SubtitleCue>,
    translations: Map<Int, String>,
    activeCueIndex: Int,
    loopCueIndex: Int,
    loopCueEndIndex: Int = loopCueIndex,
    shadowingState: ShadowingState = ShadowingState(),
    paused: Boolean,
    inspecting: Boolean,
    rate: Float,
    wordProgressFlow: StateFlow<WordProgressState>,
    currentTimeFlow: StateFlow<Double>,
    phraseMatcher: SubDictPhraseMatcher?,
    settings: AppSettings,
    status: SubtitleLoadStatus,
    statusMessage: String,
    translateError: String?,
    isTranslating: Boolean,
    showTranslations: Boolean,
    showVideoOverlay: Boolean,
    savedTermsLower: Set<String>,
    onSelectTrack: (String) -> Unit,
    onReload: () -> Unit,
    onRetranslate: () -> Unit,
    onCopiedCue: () -> Unit,
    onToggleTranslations: () -> Unit,
    onToggleVideoOverlay: () -> Unit,
    onToggleMaskTranslations: () -> Unit,
    onSeekToCue: (SubtitleCue) -> Unit,
    onToggleLoopCueAt: (SubtitleCue) -> Unit,
    onSetLoopRangeEndAt: (SubtitleCue) -> Unit = onToggleLoopCueAt,
    onExtendLoopRangeBy: (Int) -> Unit = {},
    onClearLoopRange: () -> Unit = {},
    onToggleShadowing: () -> Unit = {},
    onStartShadowingRecording: () -> Unit = {},
    onStopShadowingRecording: () -> Unit = {},
    onPlayShadowingOriginal: () -> Unit = {},
    onPlayShadowingRecording: () -> Unit = {},
    onPlayShadowingCompare: () -> Unit = {},
    onStopShadowing: () -> Unit = {},
    onShadowingPermissionDenied: () -> Unit = {},
    onWordTapped: (term: String, category: VocabCategory, cue: SubtitleCue, fallbackWord: String?) -> Unit,
    onExtractSentence: (SubtitleCue) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val view = LocalView.current

    var trackMenuExpanded by remember { mutableStateOf(false) }
    var searchOpen by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var quickSettingsOpen by remember { mutableStateOf(false) }
    var phraseSelectMode by remember { mutableStateOf(false) }
    var selectionCueId by remember { mutableStateOf<String?>(null) }
    var selectionStartIdx by remember { mutableStateOf<Int?>(null) }
    var selectionEndIdx by remember { mutableStateOf<Int?>(null) }
    val countdown = remember { Animatable(1f) }
    var recenter by remember { mutableStateOf(0) }
    var autoFollowPaused by remember { mutableStateOf(false) }
    var userDragging by remember { mutableStateOf(false) }
    var userInteractionNonce by remember { mutableIntStateOf(0) }
    var glideJob by remember { mutableStateOf<Job?>(null) }

    // Per-video set of cue IDs whose masked Chinese translation the learner tapped to peek
    var peekedCueIds by remember(cues, settings.maskSidebarTranslation) {
        mutableStateOf(emptySet<String>())
    }

    val trimmedSearch = searchQuery.trim()
    val visibleCues = remember(cues, translations, trimmedSearch) {
        if (trimmedSearch.isEmpty()) cues
        else {
            val q = trimmedSearch.lowercase()
            cues.filter { cue ->
                cue.text.lowercase().contains(q) ||
                    (translations[cue.index]?.lowercase()?.contains(q) == true)
            }
        }
    }

    val activeVisibleIndex = remember(visibleCues, activeCueIndex, trimmedSearch) {
        if (activeCueIndex < 0) -1
        else if (trimmedSearch.isEmpty()) {
            if (activeCueIndex < visibleCues.size) activeCueIndex else -1
        } else {
            visibleCues.indexOfFirst { it.index == activeCueIndex }
        }
    }

    val isActiveVisible by remember(activeVisibleIndex) {
        derivedStateOf {
            if (activeVisibleIndex < 0) return@derivedStateOf true
            listState.layoutInfo.visibleItemsInfo.any { it.index == activeVisibleIndex }
        }
    }

    LaunchedEffect(cues) {
        glideJob?.cancel()
        glideJob = null
        autoFollowPaused = false
        userDragging = false
    }

    LaunchedEffect(listState.interactionSource) {
        listState.interactionSource.interactions.collect { interaction ->
            when (interaction) {
                is DragInteraction.Start -> {
                    glideJob?.cancel()
                    glideJob = null
                    userDragging = true
                    autoFollowPaused = true
                    userInteractionNonce += 1
                }
                is DragInteraction.Stop,
                is DragInteraction.Cancel,
                -> {
                    userDragging = false
                    userInteractionNonce += 1
                }
            }
        }
    }

    LaunchedEffect(
        autoFollowPaused,
        userDragging,
        listState.isScrollInProgress,
        userInteractionNonce,
        phraseSelectMode,
        trimmedSearch, paused, inspecting, activeVisibleIndex >= 0,
    ) {
        countdown.snapTo(1f)
        if (paused || inspecting || !autoFollowPaused || userDragging || listState.isScrollInProgress ||
            phraseSelectMode || trimmedSearch.isNotEmpty() || activeVisibleIndex !in visibleCues.indices
        ) {
            return@LaunchedEffect
        }
        countdown.animateTo(0f, tween(5000, easing = LinearEasing))
        autoFollowPaused = false
    }

    suspend fun glidePixels(delta: Float, easingStyle: ScrollEasingStyle) {
        if (abs(delta) <= 2f) return
        var prev = 0f
        val anim = Animatable(0f)
        val spec = buildSubtitleScrollSpec(delta, rate, easingStyle)
        try {
            anim.animateTo(targetValue = delta, animationSpec = spec) {
                if (userDragging || listState.isScrollInProgress) {
                    throw CancellationException("user_scroll_override")
                }
                val step = value - prev
                prev = value
                if (step != 0f) {
                    val consumed = listState.dispatchRawDelta(step)
                    // When using spring overshoot, only abort on edge when pushing further in the scroll direction
                    if (abs(step) > 0.75f && abs(consumed) < 0.05f && (step * delta > 0f)) {
                        throw CancellationException("scroll_edge_reached")
                    }
                }
            }
        } catch (e: CancellationException) {
            if (e.message != "user_scroll_override" && e.message != "scroll_edge_reached") {
                throw e
            }
        }
    }

    suspend fun smoothGlideToCue(
        targetIndex: Int,
        mode: ScrollMotionMode,
        easingStyle: ScrollEasingStyle,
        forceCenter: Boolean = false,
    ) {
        if (targetIndex !in visibleCues.indices || userDragging || listState.isScrollInProgress) return
        val layout = listState.layoutInfo
        val viewportH = (layout.viewportEndOffset - layout.viewportStartOffset).coerceAtLeast(1)
        val visible = layout.visibleItemsInfo
        val itemInfo = visible.firstOrNull { it.index == targetIndex }

        val anchorRatio = when (mode) {
            ScrollMotionMode.DEADZONE -> 0.24f
            ScrollMotionMode.SPRING, ScrollMotionMode.TELEPROMPTER -> 0.34f
        }
        val targetTopPx = (viewportH * anchorRatio).toInt()

        if (itemInfo != null) {
            if (!forceCenter && mode == ScrollMotionMode.DEADZONE) {
                val safeTop = (viewportH * 0.14f).toInt()
                val safeBottom = (viewportH * 0.56f).toInt()
                val itemTop = itemInfo.offset
                val itemBottom = itemInfo.offset + itemInfo.size
                if (itemTop >= safeTop && itemBottom <= safeBottom) return
            }
            val delta = (itemInfo.offset - targetTopPx).toFloat()
            glidePixels(delta, easingStyle)
            return
        }

        val firstVis = visible.firstOrNull()
        val lastVis = visible.lastOrNull()
        if (firstVis != null && lastVis != null) {
            val avgItemSpan = (visible.sumOf { it.size } / visible.size.coerceAtLeast(1)) + 14
            val distance = when {
                targetIndex > lastVis.index -> targetIndex - lastVis.index
                targetIndex < firstVis.index -> firstVis.index - targetIndex
                else -> 0
            }
            if (distance in 1..5) {
                val approxItemTop = if (targetIndex > lastVis.index) {
                    lastVis.offset + lastVis.size + (distance - 1) * avgItemSpan
                } else {
                    firstVis.offset - distance * avgItemSpan
                }
                val estDelta = (approxItemTop - targetTopPx).toFloat()
                glidePixels(estDelta, easingStyle)
                val settled = listState.layoutInfo.visibleItemsInfo.firstOrNull { it.index == targetIndex }
                if (settled != null) {
                    val rem = (settled.offset - targetTopPx).toFloat()
                    if (abs(rem) > 8f) {
                        glidePixels(rem, easingStyle)
                    }
                }
                return
            }
        }

        val leadPx = 72
        listState.scrollToItem(targetIndex, scrollOffset = -(targetTopPx - leadPx))
        glidePixels(-leadPx.toFloat(), easingStyle)
    }

    LaunchedEffect(
        activeVisibleIndex,
        visibleCues.size,
        settings.scrollMotionMode,
        settings.scrollEasingStyle,
        trimmedSearch,
        autoFollowPaused,
        inspecting,
        phraseSelectMode,
        recenter,
    ) {
        glideJob?.cancel()
        if (inspecting || phraseSelectMode || trimmedSearch.isNotEmpty() || autoFollowPaused || activeVisibleIndex !in visibleCues.indices) {
            return@LaunchedEffect
        }
        glideJob = scope.launch {
            smoothGlideToCue(activeVisibleIndex, settings.scrollMotionMode, settings.scrollEasingStyle, forceCenter = false)
        }
    }

    val rawProgress = if (cues.isNotEmpty() && activeCueIndex >= 0) {
        ((activeCueIndex + 1).toFloat() / cues.size.toFloat()).coerceIn(0f, 1f)
    } else 0f
    val animatedProgressState = animateFloatAsState(
        targetValue = rawProgress,
        animationSpec = spring(dampingRatio = 0.90f, stiffness = 220f),
        label = "reading_progress",
    )

    val effectiveMatcher = if (settings.phraseUnderlineEnabled) phraseMatcher else null

    val precomputedLayouts by produceState<Map<String, CueLayoutModel>>(
        initialValue = emptyMap(),
        key1 = cues,
        key2 = effectiveMatcher,
    ) {
        if (cues.isEmpty()) {
            value = emptyMap()
        } else {
            value = withContext(Dispatchers.Default) {
                val map = HashMap<String, CueLayoutModel>(cues.size * 2)
                for (cue in cues) {
                    map[cue.id] = buildCueLayoutModel(cue, effectiveMatcher)
                }
                map
            }
        }
    }

    Column(
        modifier = modifier
            .fillMaxHeight()
            .background(SubJumpColors.Surface),
    ) {
        // Breathable grouped editorial header toolbar (distinct visual blocks on recessed canvas)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(SubJumpColors.Canvas),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                // Left visual block: Track, Progress & Phrase Selection
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = SubJumpColors.SurfaceElevated,
                    border = BorderStroke(1.dp, SubJumpColors.Border),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 5.dp, vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        // Track dropdown pill
                        Box(modifier = Modifier.widthIn(max = if (isLandscape) 104.dp else 170.dp)) {
                            val activeTrack = tracks.firstOrNull { it.id == activeTrackId }
                            BouncySurface(
                                onClick = { if (tracks.isNotEmpty()) trackMenuExpanded = true },
                                shape = RoundedCornerShape(8.dp),
                                color = SubJumpColors.Canvas,
                                borderColor = SubJumpColors.Border,
                                pressedScale = 0.92f,
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(
                                        imageVector = SubJumpIcons.Captions,
                                        contentDescription = null,
                                        tint = SubJumpColors.Accent,
                                        modifier = Modifier.size(13.5.dp),
                                    )
                                    Text(
                                        text = activeTrack?.label?.take(10) ?: "字幕轨",
                                        color = SubJumpColors.TextPrimary,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            DropdownMenu(
                                expanded = trackMenuExpanded,
                                onDismissRequest = { trackMenuExpanded = false },
                                containerColor = SubJumpColors.PopoverSurface,
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                tracks.forEach { track ->
                                    DropdownMenuItem(
                                        text = {
                                            Text(
                                                text = "${track.label} (${track.language})",
                                                color = if (track.id == activeTrackId) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                                                fontWeight = if (track.id == activeTrackId) FontWeight.SemiBold else FontWeight.Normal,
                                                fontSize = 13.sp,
                                            )
                                        },
                                        trailingIcon = if (track.id == activeTrackId) {
                                            {
                                                Icon(
                                                    SubJumpIcons.Check,
                                                    contentDescription = null,
                                                    tint = SubJumpColors.Accent,
                                                    modifier = Modifier.size(14.dp),
                                                )
                                            }
                                        } else null,
                                        onClick = {
                                            trackMenuExpanded = false
                                            onSelectTrack(track.id)
                                        },
                                    )
                                }
                            }
                        }

                        // Tabular cue index / live translation badge (min width locked -> zero jitter as cue # grows)
                        if (cues.isNotEmpty()) {
                            Surface(
                                shape = CircleShape,
                                color = SubJumpColors.Canvas,
                                border = BorderStroke(1.dp, SubJumpColors.Border.copy(alpha = 0.7f)),
                                modifier = Modifier.widthIn(min = 66.dp),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
                                ) {
                                    if (isTranslating && showTranslations) {
                                        CircularProgressIndicator(
                                            color = SubJumpColors.Accent,
                                            strokeWidth = 1.5.dp,
                                            modifier = Modifier.size(9.dp),
                                        )
                                    }
                                    Text(
                                        text = if (isTranslating && showTranslations && translations.size < cues.size) {
                                            "译 ${translations.size}/${cues.size}"
                                        } else if (activeCueIndex >= 0) {
                                            "${activeCueIndex + 1}/${cues.size}"
                                        } else {
                                            "${cues.size} 句"
                                        },
                                        color = SubJumpColors.TextSecondary,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                        style = TabularNumTextStyle,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }
                        }

                        // Phrase span selection toggle (fixed width so "选词" <-> "选词中" never shifts neighbors)
                        BouncySurface(
                            onClick = {
                                phraseSelectMode = !phraseSelectMode
                                selectionCueId = null
                                selectionStartIdx = null
                                selectionEndIdx = null
                            },
                            shape = RoundedCornerShape(8.dp),
                            color = if (phraseSelectMode) SubJumpColors.Accent else SubJumpColors.Canvas,
                            borderColor = if (phraseSelectMode) SubJumpColors.Accent else SubJumpColors.Border,
                            animateColors = false,
                            pressedScale = 0.90f,
                            modifier = Modifier.width(68.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 4.dp, vertical = 4.5.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally),
                            ) {
                                Icon(
                                    imageVector = SubJumpIcons.TextSelect,
                                    contentDescription = null,
                                    tint = if (phraseSelectMode) SubJumpColors.AccentOn else SubJumpColors.TextSecondary,
                                    modifier = Modifier.size(12.5.dp),
                                )
                                Text(
                                    text = if (phraseSelectMode) "选词中" else "选词",
                                    color = if (phraseSelectMode) SubJumpColors.AccentOn else SubJumpColors.TextSecondary,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium,
                                    maxLines = 1,
                                    softWrap = false,
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.weight(1f))

                // Right visual block: View & Translation Tools
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = SubJumpColors.SurfaceElevated,
                    border = BorderStroke(1.dp, SubJumpColors.Border),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 4.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        HeaderIconButton(
                            icon = SubJumpIcons.Mic,
                            contentDescription = "跟读录音对比",
                            active = shadowingState.panelOpen,
                            onClick = {
                                quickSettingsOpen = false
                                onToggleShadowing()
                            },
                        )

                        HeaderIconButton(
                            icon = if (settings.maskSidebarTranslation) SubJumpIcons.EyeOff else SubJumpIcons.Eye,
                            contentDescription = "隐藏或显示译文",
                            active = settings.maskSidebarTranslation && showTranslations,
                            onClick = onToggleMaskTranslations,
                        )

                        HeaderIconButton(
                            icon = SubJumpIcons.Search,
                            contentDescription = "搜索字幕",
                            active = searchOpen || trimmedSearch.isNotEmpty(),
                            onClick = {
                                if (searchOpen) {
                                    searchQuery = ""
                                    searchOpen = false
                                } else {
                                    quickSettingsOpen = false
                                    searchOpen = true
                                }
                            },
                        )

                        HeaderIconButton(
                            icon = SubJumpIcons.Sliders,
                            contentDescription = "主题、布局与显示设置",
                            active = quickSettingsOpen,
                            onClick = {
                                searchOpen = false
                                quickSettingsOpen = !quickSettingsOpen
                            },
                        )
                    }
                }
            }

            AnimatedVisibility(
                visible = searchOpen,
                enter = expandVertically(spring(stiffness = Spring.StiffnessMediumLow)) + fadeIn(),
                exit = shrinkVertically() + fadeOut(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 12.dp, end = 12.dp, bottom = 9.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(SubJumpColors.Canvas)
                        .border(1.dp, SubJumpColors.Border, RoundedCornerShape(10.dp))
                        .padding(horizontal = 11.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Search,
                        contentDescription = null,
                        tint = SubJumpColors.Accent,
                        modifier = Modifier.size(14.dp),
                    )
                    Box(modifier = Modifier.weight(1f)) {
                        if (searchQuery.isEmpty()) {
                            Text(
                                text = "搜索当前视频英文或中文译文…",
                                color = SubJumpColors.TextMuted,
                                fontSize = 12.5.sp,
                            )
                        }
                        BasicTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            singleLine = true,
                            textStyle = TextStyle(
                                color = SubJumpColors.TextPrimary,
                                fontSize = 13.sp,
                            ),
                            cursorBrush = SolidColor(SubJumpColors.Accent),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    if (trimmedSearch.isNotEmpty()) {
                        Text(
                            text = "${visibleCues.size} 句",
                            color = SubJumpColors.TextSecondary,
                            fontSize = 11.5.sp,
                            style = TabularNumTextStyle,
                        )
                        Icon(
                            imageVector = SubJumpIcons.Close,
                            contentDescription = "清空",
                            tint = SubJumpColors.TextSecondary,
                            modifier = Modifier
                                .size(16.dp)
                                .clickable { searchQuery = "" },
                        )
                    }
                }
            }

            // GPU-driven reading progress hairline (zero Measure/Layout passes on cue change)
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

        // A-B Multi-Cue Loop Banner
        LoopRangeBanner(
            visible = loopCueIndex >= 0 && cues.isNotEmpty(),
            startIndex = loopCueIndex,
            endIndex = if (loopCueEndIndex >= loopCueIndex) loopCueEndIndex else loopCueIndex,
            totalCues = cues.size,
            onShrinkEnd = { onExtendLoopRangeBy(-1) },
            onExtendEnd = { onExtendLoopRangeBy(+1) },
            onOpenShadowing = { if (!shadowingState.panelOpen) onToggleShadowing() },
            onClearLoop = onClearLoopRange,
        )

        // Shadowing Studio Bar (Record -> Listen -> Original vs. Recording A/B Compare)
        ShadowingStudioBar(
            state = shadowingState,
            onStartRecording = onStartShadowingRecording,
            onStopRecording = onStopShadowingRecording,
            onPlayOriginal = onPlayShadowingOriginal,
            onPlayRecording = onPlayShadowingRecording,
            onPlayCompare = onPlayShadowingCompare,
            onStopPlayback = onStopShadowing,
            onClose = onToggleShadowing,
            onPermissionDenied = onShadowingPermissionDenied,
        )

        // Phrase selection bar
        AnimatedVisibility(visible = phraseSelectMode) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SubJumpColors.AccentSoft)
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                val selectedCue = cues.firstOrNull { it.id == selectionCueId }
                val selectedPhrase = remember(selectedCue, selectionStartIdx, selectionEndIdx) {
                    if (selectedCue == null || selectionStartIdx == null) ""
                    else {
                        val tokens = tokenizeCueWords(selectedCue)
                        val s = minOf(selectionStartIdx!!, selectionEndIdx ?: selectionStartIdx!!)
                        val e = maxOf(selectionStartIdx!!, selectionEndIdx ?: selectionStartIdx!!)
                        tokens.subList(s.coerceIn(0, tokens.lastIndex), (e + 1).coerceIn(1, tokens.size))
                            .joinToString(" ")
                            .replace(WORD_EDGE_PUNCT, "")
                    }
                }

                Text(
                    text = if (selectedPhrase.isNotEmpty()) "已选词组：「$selectedPhrase」"
                    else "轻触起点词，再轻触终点词即可连选词组",
                    color = SubJumpColors.TextPrimary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )

                if (selectedPhrase.isNotEmpty() && selectedCue != null) {
                    Spacer(modifier = Modifier.width(8.dp))
                    BouncySurface(
                        onClick = {
                            val category = if (selectedPhrase.contains(' ')) VocabCategory.PHRASE else VocabCategory.WORD
                            onWordTapped(selectedPhrase, category, selectedCue, null)
                            phraseSelectMode = false
                            selectionCueId = null
                            selectionStartIdx = null
                            selectionEndIdx = null
                        },
                        shape = RoundedCornerShape(8.dp),
                        color = SubJumpColors.Accent,
                        pressedScale = 0.90f,
                    ) {
                        Text(
                            text = "查词收藏",
                            color = SubJumpColors.AccentOn,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                        )
                    }
                }
            }
        }

        if (!translateError.isNullOrBlank() && showTranslations) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SubJumpColors.DangerSoft)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = translateError,
                    color = SubJumpColors.Danger,
                    fontSize = 11.5.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
            }
        }

        // Subtitle list + smooth skeleton Crossfade + floating quick-settings popover
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            val bodyStage = when {
                status == SubtitleLoadStatus.LOADING && cues.isEmpty() -> "skeleton"
                cues.isEmpty() -> "empty"
                visibleCues.isEmpty() && trimmedSearch.isNotEmpty() -> "no_match"
                else -> "list"
            }

            Crossfade(
                targetState = bodyStage,
                animationSpec = tween(durationMillis = 240, easing = FastOutSlowInEasing),
                label = "subtitle_panel_stage",
            ) { stage ->
                when (stage) {
                    "skeleton" -> {
                        SubtitlePanelSkeleton(modifier = Modifier.fillMaxSize())
                    }

                    "empty" -> {
                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            Column(
                                modifier = Modifier.padding(24.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Text(
                                    text = statusMessage.ifBlank { "当前视频暂无字幕" },
                                    color = SubJumpColors.TextSecondary,
                                    fontSize = 13.5.sp,
                                )
                                BouncySurface(
                                    onClick = onReload,
                                    shape = RoundedCornerShape(10.dp),
                                    color = SubJumpColors.SurfaceElevated,
                                    borderColor = SubJumpColors.BorderStrong,
                                    pressedScale = 0.90f,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(
                                            imageVector = SubJumpIcons.Refresh,
                                            contentDescription = null,
                                            tint = SubJumpColors.Accent,
                                            modifier = Modifier.size(14.dp),
                                        )
                                        Text(
                                            text = "重新加载字幕",
                                            color = SubJumpColors.TextPrimary,
                                            fontSize = 12.5.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    "no_match" -> {
                        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            Text(
                                text = "没有匹配「$trimmedSearch」的字幕",
                                color = SubJumpColors.TextMuted,
                                fontSize = 13.5.sp,
                            )
                        }
                    }

                    else -> {
                        val useSpringDepth = settings.scrollMotionMode == ScrollMotionMode.SPRING &&
                            !autoFollowPaused &&
                            trimmedSearch.isEmpty() &&
                            activeVisibleIndex >= 0
                        val useTeleprompter = settings.scrollMotionMode == ScrollMotionMode.TELEPROMPTER

                        Box(modifier = Modifier.fillMaxSize()) {
                            LazyColumn(
                                state = listState,
                                modifier = Modifier.fillMaxSize(),
                                contentPadding = PaddingValues(
                                    start = 10.dp,
                                    end = 10.dp,
                                    top = 10.dp,
                                    bottom = 76.dp,
                                ),
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                itemsIndexed(
                                    items = visibleCues,
                                    key = { _, cue -> cue.id },
                                    contentType = { _, _ -> "cue_card" },
                                ) { visIndex, cue ->
                                    val isActive = cue.index == activeCueIndex
                                    val isPast = activeCueIndex >= 0 && cue.index < activeCueIndex
                                    val effectiveLoopEnd = if (loopCueEndIndex >= loopCueIndex) loopCueEndIndex else loopCueIndex
                                    val isLoop = loopCueIndex >= 0 && cue.index in loopCueIndex..effectiveLoopEnd
                                    val loopBadgeLabel = when {
                                        !isLoop -> null
                                        loopCueIndex == effectiveLoopEnd -> "循环中"
                                        cue.index == loopCueIndex -> "A 起点"
                                        cue.index == effectiveLoopEnd -> "B 终点"
                                        else -> "A-B"
                                    }
                                    val translation = translations[cue.index]
                                    val rangeForCue = if (phraseSelectMode && selectionCueId == cue.id && selectionStartIdx != null) {
                                        val s = minOf(selectionStartIdx!!, selectionEndIdx ?: selectionStartIdx!!)
                                        val e = maxOf(selectionStartIdx!!, selectionEndIdx ?: selectionStartIdx!!)
                                        s..e
                                    } else null

                                    val depthAlpha = when {
                                        paused || autoFollowPaused || userDragging || phraseSelectMode ||
                                            trimmedSearch.isNotEmpty() || activeVisibleIndex < 0 -> 1f
                                        settings.dimInactiveCues -> when {
                                            isActive || isLoop || rangeForCue != null -> 1f
                                            abs(visIndex - activeVisibleIndex) == 1 ->
                                                if (settings.scrollEasingStyle == ScrollEasingStyle.SILK_GLIDE) 0.56f else 0.64f
                                            else ->
                                                if (settings.scrollEasingStyle == ScrollEasingStyle.SILK_GLIDE) 0.28f else 0.36f
                                        }
                                        useSpringDepth -> {
                                            if (isActive) 1f
                                            else (0.86f - abs(visIndex - activeVisibleIndex) * 0.10f).coerceIn(0.42f, 0.86f)
                                        }
                                        else -> 1f
                                    }
                                    val allowScaleLift = !autoFollowPaused &&
                                        trimmedSearch.isEmpty() &&
                                        activeVisibleIndex >= 0 &&
                                        !SubJumpMotion.isMinimal
                                    val depthScale = if (!allowScaleLift) {
                                        1f
                                    } else {
                                        when (settings.scrollEasingStyle) {
                                            ScrollEasingStyle.SPRING_ELASTIC -> if (isActive) 1.022f else 0.985f
                                            ScrollEasingStyle.SILK_GLIDE -> if (isActive) 1.012f else 0.990f
                                            ScrollEasingStyle.CRISP_SNAP -> 1f
                                        }
                                    }

                                    val cachedModel = precomputedLayouts[cue.id]
                                    val isTranslationMasked = settings.maskSidebarTranslation &&
                                        trimmedSearch.isEmpty() &&
                                        !peekedCueIds.contains(cue.id)

                                    CueCard(
                                        cue = cue,
                                        precomputedModel = cachedModel,
                                        translation = if (showTranslations) translation else null,
                                        isTranslationMasked = isTranslationMasked,
                                        isTranslationPeeked = settings.maskSidebarTranslation && peekedCueIds.contains(cue.id),
                                        isTranslating = isTranslating && showTranslations && translation == null,
                                        isActive = isActive,
                                        isPast = isPast,
                                        isLoop = isLoop,
                                        loopBadgeLabel = loopBadgeLabel,
                                        wordProgressFlow = wordProgressFlow,
                                        currentTimeFlow = currentTimeFlow,
                                        showTeleprompterBar = isActive && useTeleprompter,
                                        scrollEasingStyle = settings.scrollEasingStyle,
                                        depthAlpha = depthAlpha,
                                        depthScale = depthScale,
                                        fontSizeSp = settings.sizes(isLandscape).sidebarSp,
                                        searchQuery = trimmedSearch,
                                        phraseMatcher = effectiveMatcher,
                                        selectedTokenRange = rangeForCue,
                                        savedTermsLower = savedTermsLower,
                                        onJump = {
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                            glideJob?.cancel()
                                            glideJob = null
                                            onSeekToCue(cue)
                                            autoFollowPaused = false
                                        },
                                        onTogglePeekTranslation = {
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                            peekedCueIds = if (peekedCueIds.contains(cue.id)) {
                                                peekedCueIds - cue.id
                                            } else {
                                                peekedCueIds + cue.id
                                            }
                                        },
                                        onCopy = {
                                            val content = if (showTranslations && !translation.isNullOrBlank()) {
                                                "${cue.text}\n$translation"
                                            } else cue.text
                                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            cm.setPrimaryClip(ClipData.newPlainText("SubJump Cue", content))
                                            onCopiedCue()
                                        },
                                        onToggleLoop = {
                                            view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
                                            if (loopCueIndex >= 0 && cue.index != loopCueIndex) {
                                                onSetLoopRangeEndAt(cue)
                                            } else {
                                                onToggleLoopCueAt(cue)
                                            }
                                        },
                                        onTokenClick = { tokenIndex, rawToken, matchedPhrase ->
                                            userInteractionNonce += 1
                                            if (phraseSelectMode) {
                                                if (selectionCueId != cue.id || selectionStartIdx == null) {
                                                    selectionCueId = cue.id
                                                    selectionStartIdx = tokenIndex
                                                    selectionEndIdx = tokenIndex
                                                } else {
                                                    selectionEndIdx = tokenIndex
                                                }
                                            } else {
                                                val cleaned = cleanWordToken(rawToken)
                                                if (matchedPhrase != null) {
                                                    onWordTapped(matchedPhrase, VocabCategory.PHRASE, cue, cleaned.ifEmpty { null })
                                                } else if (cleaned.isNotEmpty()) {
                                                    onWordTapped(cleaned, VocabCategory.WORD, cue, null)
                                                }
                                            }
                                        },
                                        onExtractAi = { onExtractSentence(cue) },
                                    )
                                }
                            }

                            val marker = remember { Animatable(0f) }
                            LaunchedEffect(activeVisibleIndex, visibleCues, settings.scrollEasingStyle) {
                                if (activeVisibleIndex < 0) return@LaunchedEffect
                                val distance = abs(marker.value - activeVisibleIndex)
                                if (distance > 3.5f || SubJumpMotion.isMinimal) marker.snapTo(activeVisibleIndex.toFloat())
                                else marker.animateTo(activeVisibleIndex.toFloat(), buildSubtitleMarkerSpec(settings.scrollEasingStyle))
                            }
                            val accentBarColor = SubJumpColors.Accent
                            val accentHaloColor = SubJumpColors.Accent.copy(alpha = 0.24f)
                            val accentBarWidthDp = SubJumpStyle.AccentBarWidth
                            androidx.compose.foundation.Canvas(Modifier.fillMaxSize().clipToBounds()) {
                                if (activeVisibleIndex < 0) return@Canvas
                                val rows = listState.layoutInfo.visibleItemsInfo
                                val padTop = listState.layoutInfo.beforeContentPadding
                                val position = marker.value
                                val baseIdx = kotlin.math.floor(position).toInt()
                                val frac = position - baseIdx

                                fun rowCenter(i: Int) = rows.firstOrNull { it.index == i }?.let {
                                    it.offset + it.size / 2f + padTop
                                }
                                fun rowHeight(i: Int) = rows.firstOrNull { it.index == i }?.size?.toFloat()

                                val yA = rowCenter(baseIdx) ?: rowCenter(activeVisibleIndex) ?: return@Canvas
                                val yB = rowCenter(baseIdx + 1) ?: yA
                                val mid = yA + (yB - yA) * frac

                                val hA = rowHeight(baseIdx) ?: rowHeight(activeVisibleIndex) ?: 72.dp.toPx()
                                val hB = rowHeight(baseIdx + 1) ?: hA
                                val interpH = hA + (hB - hA) * frac

                                // Liquid stretch while gliding between sentences
                                val inFlight = if (settings.scrollEasingStyle == ScrollEasingStyle.CRISP_SNAP) {
                                    0f
                                } else {
                                    abs(activeVisibleIndex.toFloat() - position).coerceIn(0f, 1f)
                                }
                                val stretchPx = inFlight * 24.dp.toPx()
                                val barH = (interpH * 0.56f).coerceIn(28.dp.toPx(), 54.dp.toPx()) + stretchPx
                                val barW = accentBarWidthDp.toPx()
                                val barX = 10.dp.toPx()

                                // Soft luminous halo behind the accent bar
                                val haloW = barW + 5.dp.toPx()
                                val haloH = barH + 8.dp.toPx()
                                drawRoundRect(
                                    color = accentHaloColor,
                                    topLeft = Offset(barX - 2.5.dp.toPx(), mid - haloH * 0.5f),
                                    size = Size(haloW, haloH),
                                    cornerRadius = CornerRadius(haloW * 0.5f, haloW * 0.5f),
                                )
                                drawRoundRect(
                                    color = accentBarColor,
                                    topLeft = Offset(barX, mid - barH * 0.5f),
                                    size = Size(barW, barH),
                                    cornerRadius = CornerRadius(barW * 0.5f, barW * 0.5f),
                                )
                            }

                            // Floating Q弹 "Back to current cue" pill
                            androidx.compose.animation.AnimatedVisibility(
                                visible = (autoFollowPaused || !isActiveVisible) && activeVisibleIndex in visibleCues.indices && trimmedSearch.isEmpty(),
                                enter = fadeIn(tween(150)) +
                                    scaleIn(initialScale = 0.86f, animationSpec = SubJumpMotion.SnappyPop) +
                                    slideInVertically(spring(dampingRatio = 0.65f, stiffness = 420f)) { it / 2 },
                                exit = fadeOut(tween(120)) + scaleOut(targetScale = 0.88f) + slideOutVertically { it / 2 },
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(bottom = 16.dp),
                            ) {
                                BouncySurface(
                                    onClick = {
                                        autoFollowPaused = false
                                        recenter++
                                    },
                                    shape = CircleShape,
                                    color = SubJumpColors.Accent,
                                    shadowElevation = 8.dp,
                                    pressedScale = 0.88f,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 15.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        if (autoFollowPaused && !paused && !inspecting && !phraseSelectMode && !userDragging) {
                                            androidx.compose.foundation.Canvas(Modifier.size(16.dp)) {
                                                drawArc(SubJumpColors.AccentOn, -90f, 360f * countdown.value, false, style = Stroke(2.dp.toPx()))
                                            }
                                        } else Icon(
                                            imageVector = SubJumpIcons.Locate,
                                            contentDescription = null,
                                            tint = SubJumpColors.AccentOn,
                                            modifier = Modifier.size(14.dp),
                                        )
                                        Text(
                                            text = "回到当前句",
                                            color = SubJumpColors.AccentOn,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Dismiss scrim behind QuickMotionPopover
            androidx.compose.animation.AnimatedVisibility(
                visible = quickSettingsOpen,
                enter = fadeIn(tween(140)),
                exit = fadeOut(tween(110)),
                modifier = Modifier.fillMaxSize(),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(SubJumpColors.Scrim)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = { quickSettingsOpen = false },
                        ),
                )
            }

            // Quick Theme, Layout & Motion Control Center Popover
            androidx.compose.animation.AnimatedVisibility(
                visible = quickSettingsOpen,
                enter = fadeIn(tween(140)) + scaleIn(
                    initialScale = 0.92f,
                    transformOrigin = TransformOrigin(0.84f, 0f),
                    animationSpec = SubJumpMotion.ModalEnter,
                ),
                exit = fadeOut(tween(110)) + scaleOut(
                    targetScale = 0.94f,
                    transformOrigin = TransformOrigin(0.84f, 0f),
                    animationSpec = tween(110),
                ),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(10.dp),
            ) {
                QuickMotionPopover(
                    isLandscape = isLandscape,
                    settings = settings,
                    showTranslations = showTranslations,
                    showVideoOverlay = showVideoOverlay,
                    canRetranslate = cues.isNotEmpty(),
                    onToggleTranslations = onToggleTranslations,
                    onToggleVideoOverlay = onToggleVideoOverlay,
                    onUpdateSettings = onUpdateSettings,
                    onReloadSubtitles = {
                        quickSettingsOpen = false
                        onReload()
                    },
                    onRetranslate = {
                        quickSettingsOpen = false
                        onRetranslate()
                    },
                    onClose = { quickSettingsOpen = false },
                )
            }
        }
    }
}

@Composable
private fun HeaderIconButton(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    contentDescription: String,
    active: Boolean,
    onClick: () -> Unit,
) {
    BouncySurface(
        onClick = onClick,
        shape = RoundedCornerShape(9.dp),
        color = if (active) SubJumpColors.AccentSoft else Color.Transparent,
        borderColor = if (active) SubJumpColors.AccentBorder else Color.Transparent,
        pressedScale = 0.85f,
        modifier = Modifier.size(32.dp),
    ) {
        Box(contentAlignment = Alignment.Center) {
            Icon(
                imageVector = icon,
                contentDescription = contentDescription,
                tint = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                modifier = Modifier.size(15.5.dp),
            )
        }
    }
}

private enum class QuickPopoverTab(val labelZh: String) {
    APPEARANCE("外观"),
    SUBTITLE("字幕"),
    TRANSLATE("翻译"),
    STUDY("精听"),
}

@Composable
private fun QuickMotionPopover(
    isLandscape: Boolean,
    settings: AppSettings,
    showTranslations: Boolean,
    showVideoOverlay: Boolean,
    canRetranslate: Boolean,
    onToggleTranslations: () -> Unit,
    onToggleVideoOverlay: () -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onReloadSubtitles: () -> Unit,
    onRetranslate: () -> Unit,
    onClose: () -> Unit,
) {
    val orientation = if (isLandscape) "横屏" else "竖屏"
    val overlayPx = settings.sizes(isLandscape).overlayPx.roundToInt()
    val sidebarSp = settings.sizes(isLandscape).sidebarSp.roundToInt()
    var activeTab by remember { mutableStateOf(QuickPopoverTab.SUBTITLE) }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = SubJumpColors.PopoverSurface,
        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
        shadowElevation = 22.dp,
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 520.dp),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(11.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "快捷设置",
                    color = SubJumpColors.TextPrimary,
                    fontSize = 13.5.sp,
                    fontWeight = FontWeight.Bold,
                )
                Icon(
                    imageVector = SubJumpIcons.Close,
                    contentDescription = "关闭",
                    tint = SubJumpColors.TextSecondary,
                    modifier = Modifier
                        .size(18.dp)
                        .clickable(onClick = onClose),
                )
            }

            // Pinned 1-tap quick toggles for Bilingual Subtitles & Video Subtitle Overlay
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BouncySurface(
                    onClick = onToggleTranslations,
                    shape = RoundedCornerShape(10.dp),
                    color = if (showTranslations) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                    borderColor = if (showTranslations) SubJumpColors.AccentBorder else SubJumpColors.Border,
                    animateColors = false,
                    pressedScale = 0.94f,
                    modifier = Modifier.weight(1f),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                    ) {
                        Icon(
                            imageVector = SubJumpIcons.Translate,
                            contentDescription = null,
                            tint = if (showTranslations) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                            modifier = Modifier.size(15.dp),
                        )
                        Text(
                            text = "双语字幕",
                            color = if (showTranslations) SubJumpColors.TextPrimary else SubJumpColors.TextSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                        )
                    }
                }

                BouncySurface(
                    onClick = onToggleVideoOverlay,
                    shape = RoundedCornerShape(10.dp),
                    color = if (showVideoOverlay) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                    borderColor = if (showVideoOverlay) SubJumpColors.AccentBorder else SubJumpColors.Border,
                    animateColors = false,
                    pressedScale = 0.94f,
                    modifier = Modifier.weight(1f),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                    ) {
                        Icon(
                            imageVector = SubJumpIcons.Captions,
                            contentDescription = null,
                            tint = if (showVideoOverlay) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                            modifier = Modifier.size(15.dp),
                        )
                        Text(
                            text = "字幕层",
                            color = if (showVideoOverlay) SubJumpColors.TextPrimary else SubJumpColors.TextSecondary,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                        )
                    }
                }
            }

            // Categorized 4-tab GPU sliding pill switcher so settings never crowd together!
            SubJumpSegmentedControl(
                options = QuickPopoverTab.entries,
                selectedOption = activeTab,
                onSelect = { activeTab = it },
                label = { it.labelZh },
                height = 33.dp,
                fontSize = 11.5.sp,
                modifier = Modifier.fillMaxWidth(),
            )

            AnimatedContent(
                targetState = activeTab,
                transitionSpec = {
                    fadeIn(tween(140)) togetherWith fadeOut(tween(100))
                },
                label = "quick_popover_tab",
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
            ) { tab ->
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(11.dp),
                ) {
                    when (tab) {
                        QuickPopoverTab.APPEARANCE -> {
                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("主题配色", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                    Text(
                                        text = "${settings.colorTheme.labelZh} · ${settings.colorTheme.subtitleZh}",
                                        color = SubJumpColors.Accent,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    AppColorTheme.entries.forEach { theme ->
                                        val p = remember(theme) { paletteForTheme(theme) }
                                        val selected = settings.colorTheme == theme
                                        BouncySurface(
                                            onClick = { onUpdateSettings { it.copy(colorTheme = theme) } },
                                            shape = RoundedCornerShape(10.dp),
                                            color = p.canvas,
                                            borderColor = if (selected) p.accent else p.borderStrong,
                                            borderWidth = if (selected) 1.6.dp else 1.dp,
                                            pressedScale = 0.88f,
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(vertical = 7.dp, horizontal = 2.dp),
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.spacedBy(3.dp),
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(12.dp)
                                                        .clip(CircleShape)
                                                        .background(p.accentLinearGradient),
                                                )
                                                Text(
                                                    text = theme.labelZh,
                                                    color = p.textPrimary,
                                                    fontSize = 11.sp,
                                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                                )
                                            }
                                        }
                                    }
                                }
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("动效丰富度", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                SubJumpSegmentedControl(
                                    options = MotionProfile.entries,
                                    selectedOption = settings.motionProfile,
                                    onSelect = { m -> onUpdateSettings { it.copy(motionProfile = m) } },
                                    label = { it.labelZh },
                                    height = 32.dp,
                                    fontSize = 11.sp,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("分栏布局与比例", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                if (isLandscape) {
                                    SubJumpSegmentedControl(
                                        options = listOf(false, true),
                                        selectedOption = settings.subtitlePanelOnLeft,
                                        onSelect = { left -> onUpdateSettings { it.copy(subtitlePanelOnLeft = left) } },
                                        label = { left -> if (left) "左字幕 · 右视频" else "左视频 · 右字幕" },
                                        height = 33.dp,
                                        fontSize = 11.5.sp,
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                    val presets = listOf(
                                        "50%" to 0.50f,
                                        "58%" to 0.58f,
                                        "62%" to 0.62f,
                                        "70%" to 0.70f,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        presets.forEach { (label, ratio) ->
                                            val active = abs(settings.landscapeSplitRatio - ratio) < 0.02f
                                            BouncySurface(
                                                onClick = { onUpdateSettings { it.copy(landscapeSplitRatio = ratio) } },
                                                shape = RoundedCornerShape(8.dp),
                                                color = if (active) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                                                borderColor = if (active) SubJumpColors.AccentBorder else SubJumpColors.Border,
                                                pressedScale = 0.90f,
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                Box(
                                                    contentAlignment = Alignment.Center,
                                                    modifier = Modifier.padding(vertical = 6.dp),
                                                ) {
                                                    Text(
                                                        text = label,
                                                        color = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                                        fontSize = 11.sp,
                                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                } else {
                                    val presets = listOf(
                                        "大字幕 34%" to 0.34f,
                                        "标准 42%" to 0.42f,
                                        "大画面 54%" to 0.54f,
                                    )
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        presets.forEach { (label, ratio) ->
                                            val active = abs(settings.portraitSplitRatio - ratio) < 0.025f
                                            BouncySurface(
                                                onClick = { onUpdateSettings { it.copy(portraitSplitRatio = ratio) } },
                                                shape = RoundedCornerShape(8.dp),
                                                color = if (active) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                                                borderColor = if (active) SubJumpColors.AccentBorder else SubJumpColors.Border,
                                                pressedScale = 0.90f,
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                Box(
                                                    contentAlignment = Alignment.Center,
                                                    modifier = Modifier.padding(vertical = 6.dp),
                                                ) {
                                                    Text(
                                                        text = label,
                                                        color = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                                        fontSize = 11.sp,
                                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("视频上下留白比例", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                val verticalPresets = listOf(
                                    "靠顶" to 0.15f,
                                    "上 1/3" to (1f / 3f),
                                    "居中" to 0.50f,
                                    "偏下" to (2f / 3f),
                                )
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    verticalPresets.forEach { (label, bias) ->
                                        val active = abs(settings.videoVerticalBias - bias) < 0.025f
                                        BouncySurface(
                                            onClick = { onUpdateSettings { it.copy(videoVerticalBias = bias) } },
                                            shape = RoundedCornerShape(8.dp),
                                            color = if (active) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                                            borderColor = if (active) SubJumpColors.AccentBorder else SubJumpColors.Border,
                                            animateColors = false,
                                            pressedScale = 0.90f,
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            Box(
                                                contentAlignment = Alignment.Center,
                                                modifier = Modifier.padding(vertical = 6.dp),
                                            ) {
                                                Text(
                                                    text = label,
                                                    color = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                                    fontSize = 11.sp,
                                                    fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        QuickPopoverTab.SUBTITLE -> {
                            QuickSizeSliderRow(
                                label = "${orientation}字幕栏字号",
                                valueLabel = "$sidebarSp sp",
                                value = settings.sizes(isLandscape).sidebarSp,
                                valueRange = 13f..22f,
                                canDecrease = sidebarSp > 13,
                                canIncrease = sidebarSp < 22,
                                onDecrease = {
                                    onUpdateSettings { it.withSizes(isLandscape) { size -> size.copy(sidebarSp = (sidebarSp - 1).coerceIn(13, 22).toFloat()) } }
                                },
                                onIncrease = {
                                    onUpdateSettings { it.withSizes(isLandscape) { size -> size.copy(sidebarSp = (sidebarSp + 1).coerceIn(13, 22).toFloat()) } }
                                },
                                onValueChange = { v ->
                                    onUpdateSettings { it.withSizes(isLandscape) { size -> size.copy(sidebarSp = v.roundToInt().toFloat()) } }
                                },
                            )

                            QuickSizeSliderRow(
                                label = "${orientation}视频字幕字号",
                                valueLabel = "$overlayPx px",
                                value = settings.sizes(isLandscape).overlayPx,
                                valueRange = 14f..34f,
                                canDecrease = overlayPx > 14,
                                canIncrease = overlayPx < 34,
                                onDecrease = {
                                    onUpdateSettings { it.withSizes(isLandscape) { size -> size.copy(overlayPx = (overlayPx - 2).coerceIn(14, 34).toFloat()) } }
                                },
                                onIncrease = {
                                    onUpdateSettings { it.withSizes(isLandscape) { size -> size.copy(overlayPx = (overlayPx + 2).coerceIn(14, 34).toFloat()) } }
                                },
                                onValueChange = { v ->
                                    onUpdateSettings { it.withSizes(isLandscape) { size -> size.copy(overlayPx = v.roundToInt().toFloat()) } }
                                },
                            )

                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text("字幕跟随方式", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                SubJumpSegmentedControl(
                                    options = ScrollMotionMode.entries,
                                    selectedOption = settings.scrollMotionMode,
                                    onSelect = { mode -> onUpdateSettings { it.copy(scrollMotionMode = mode) } },
                                    label = { it.labelZh },
                                    height = 32.dp,
                                    fontSize = 11.sp,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text("字幕切换动效", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                SubJumpSegmentedControl(
                                    options = ScrollEasingStyle.entries,
                                    selectedOption = settings.scrollEasingStyle,
                                    onSelect = { style -> onUpdateSettings { it.copy(scrollEasingStyle = style) } },
                                    label = { it.labelZh },
                                    height = 32.dp,
                                    fontSize = 10.5.sp,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Text(
                                    text = settings.scrollEasingStyle.descriptionZh,
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 10.5.sp,
                                )
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text("智能断句档位", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                SubJumpSegmentedControl(
                                    options = SentenceMergeMode.entries,
                                    selectedOption = settings.sentenceMergeMode,
                                    onSelect = { tier -> onUpdateSettings { it.copy(sentenceMergeMode = tier) } },
                                    label = { it.labelZh },
                                    height = 32.dp,
                                    fontSize = 11.sp,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                                Text("视频字幕底板", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                SubJumpSegmentedControl(
                                    options = OverlayBackdropStyle.entries,
                                    selectedOption = settings.overlayBackdrop,
                                    onSelect = { style -> onUpdateSettings { it.copy(overlayBackdrop = style) } },
                                    label = { it.labelZh },
                                    height = 32.dp,
                                    fontSize = 10.5.sp,
                                    modifier = Modifier.fillMaxWidth(),
                                )
                            }

                            HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("非当前字幕暗淡聚焦", color = SubJumpColors.TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                    Text("其余字幕柔和变暗，仅当前句高亮", color = SubJumpColors.TextMuted, fontSize = 10.5.sp)
                                }
                                Switch(
                                    checked = settings.dimInactiveCues,
                                    onCheckedChange = { v -> onUpdateSettings { it.copy(dimInactiveCues = v) } },
                                    colors = SwitchDefaults.colors(
                                        checkedThumbColor = SubJumpColors.AccentOn,
                                        checkedTrackColor = SubJumpColors.Accent,
                                        uncheckedThumbColor = SubJumpColors.TextSecondary,
                                        uncheckedTrackColor = SubJumpColors.SurfaceElevated,
                                        uncheckedBorderColor = SubJumpColors.BorderStrong,
                                    ),
                                )
                            }
                        }

                        QuickPopoverTab.TRANSLATE -> {
                            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                                Text("切换翻译引擎（立即重翻）", color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
                                SubtitleTranslateEngine.entries.chunked(2).forEach { pair ->
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        pair.forEach { engine ->
                                            val active = settings.subtitleTranslateEngine == engine
                                            BouncySurface(
                                                onClick = { onUpdateSettings { it.copy(subtitleTranslateEngine = engine) } },
                                                shape = RoundedCornerShape(9.dp),
                                                color = if (active) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                                                borderColor = if (active) SubJumpColors.Accent else SubJumpColors.Border,
                                                borderWidth = if (active) 1.4.dp else 1.dp,
                                                pressedScale = 0.92f,
                                                modifier = Modifier.weight(1f),
                                            ) {
                                                Row(
                                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 7.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                ) {
                                                    Text(
                                                        text = engine.shortLabelZh,
                                                        color = if (active) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                                                        fontSize = 11.5.sp,
                                                        fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                                        maxLines = 1,
                                                    )
                                                    if (active) {
                                                        Icon(
                                                            imageVector = SubJumpIcons.Check,
                                                            contentDescription = null,
                                                            tint = SubJumpColors.Accent,
                                                            modifier = Modifier.size(12.dp),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                        if (pair.size == 1) Spacer(modifier = Modifier.weight(1f))
                                    }
                                }
                            }

                            HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                BouncySurface(
                                    onClick = onReloadSubtitles,
                                    shape = RoundedCornerShape(9.dp),
                                    color = SubJumpColors.SurfaceElevated,
                                    borderColor = SubJumpColors.Border,
                                    pressedScale = 0.94f,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.Center,
                                    ) {
                                        Icon(
                                            imageVector = SubJumpIcons.Refresh,
                                            contentDescription = null,
                                            tint = SubJumpColors.TextSecondary,
                                            modifier = Modifier.size(13.dp),
                                        )
                                        Spacer(modifier = Modifier.width(5.dp))
                                        Text(
                                            text = "重载字幕",
                                            color = SubJumpColors.TextPrimary,
                                            fontSize = 11.5.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }

                                if (canRetranslate) {
                                    BouncySurface(
                                        onClick = onRetranslate,
                                        shape = RoundedCornerShape(9.dp),
                                        color = SubJumpColors.AccentSoft,
                                        borderColor = SubJumpColors.AccentBorder,
                                        pressedScale = 0.94f,
                                        modifier = Modifier.weight(1.3f),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.Center,
                                        ) {
                                            Icon(
                                                imageVector = SubJumpIcons.Translate,
                                                contentDescription = null,
                                                tint = SubJumpColors.Accent,
                                                modifier = Modifier.size(13.dp),
                                            )
                                            Spacer(modifier = Modifier.width(5.dp))
                                            Text(
                                                text = "重新翻译本片",
                                                color = SubJumpColors.Accent,
                                                fontSize = 11.5.sp,
                                                fontWeight = FontWeight.SemiBold,
                                            )
                                        }
                                    }
                                }
                            }
                        }

                        QuickPopoverTab.STUDY -> {
                            QuickSwitchRow(
                                label = "隐藏侧栏译文（轻触偷看）",
                                checked = settings.maskSidebarTranslation,
                                onCheckedChange = { v -> onUpdateSettings { it.copy(maskSidebarTranslation = v) } },
                            )
                            QuickSwitchRow(
                                label = "模糊视频内译文",
                                checked = settings.blurOverlayTranslation,
                                onCheckedChange = { v -> onUpdateSettings { it.copy(blurOverlayTranslation = v) } },
                            )
                            QuickSwitchRow(
                                label = "SubDict 短语虚线下划线",
                                checked = settings.phraseUnderlineEnabled,
                                onCheckedChange = { v -> onUpdateSettings { it.copy(phraseUnderlineEnabled = v) } },
                            )
                            QuickSwitchRow(
                                label = "关闭查词窗后自动续播",
                                checked = settings.autoResumeAfterLookup,
                                onCheckedChange = { v -> onUpdateSettings { it.copy(autoResumeAfterLookup = v) } },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun QuickSizeSliderRow(
    label: String,
    valueLabel: String,
    value: Float,
    valueRange: ClosedFloatingPointRange<Float>,
    canDecrease: Boolean,
    canIncrease: Boolean,
    onDecrease: () -> Unit,
    onIncrease: () -> Unit,
    onValueChange: (Float) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(label, color = SubJumpColors.TextSecondary, fontSize = 11.5.sp)
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                QuickStepChip(label = "A-", enabled = canDecrease, onClick = onDecrease)
                Text(
                    text = valueLabel,
                    color = SubJumpColors.TextPrimary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = TabularNumTextStyle,
                )
                QuickStepChip(label = "A+", enabled = canIncrease, onClick = onIncrease)
            }
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = valueRange,
            colors = SliderDefaults.colors(
                thumbColor = SubJumpColors.Accent,
                activeTrackColor = SubJumpColors.Accent,
                inactiveTrackColor = SubJumpColors.Border,
            ),
            modifier = Modifier.height(26.dp),
        )
    }
}

@Composable
private fun QuickStepChip(
    label: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    BouncySurface(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(6.dp),
        color = SubJumpColors.SurfaceElevated,
        borderColor = if (enabled) SubJumpColors.BorderStrong else SubJumpColors.Border,
        pressedScale = 0.86f,
    ) {
        Text(
            text = label,
            color = if (enabled) SubJumpColors.TextPrimary else SubJumpColors.TextDim,
            fontSize = 10.5.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
        )
    }
}

@Composable
private fun QuickSwitchRow(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            color = SubJumpColors.TextPrimary,
            fontSize = 11.5.sp,
            modifier = Modifier.weight(1f).padding(end = 8.dp),
        )
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = SubJumpColors.AccentOn,
                checkedTrackColor = SubJumpColors.Accent,
                uncheckedThumbColor = SubJumpColors.TextSecondary,
                uncheckedTrackColor = SubJumpColors.SurfaceElevated,
                uncheckedBorderColor = SubJumpColors.BorderStrong,
            ),
        )
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun CueCard(
    cue: SubtitleCue,
    precomputedModel: CueLayoutModel?,
    translation: String?,
    isTranslationMasked: Boolean,
    isTranslationPeeked: Boolean,
    isTranslating: Boolean,
    isActive: Boolean,
    isPast: Boolean,
    isLoop: Boolean,
    loopBadgeLabel: String?,
    wordProgressFlow: StateFlow<WordProgressState>,
    currentTimeFlow: StateFlow<Double>,
    showTeleprompterBar: Boolean,
    scrollEasingStyle: ScrollEasingStyle,
    depthAlpha: Float,
    depthScale: Float,
    fontSizeSp: Float,
    searchQuery: String,
    phraseMatcher: SubDictPhraseMatcher?,
    selectedTokenRange: IntRange?,
    savedTermsLower: Set<String>,
    onJump: () -> Unit,
    onTogglePeekTranslation: () -> Unit,
    onCopy: () -> Unit,
    onToggleLoop: () -> Unit,
    onTokenClick: (Int, String, String?) -> Unit,
    onExtractAi: () -> Unit,
) {
    val focusSpec = remember(scrollEasingStyle, SubJumpMotion.profile) {
        buildSubtitleFocusSpec(scrollEasingStyle)
    }
    val activeProgressState = animateFloatAsState(
        targetValue = if (isActive) 1f else 0f,
        animationSpec = focusSpec,
        label = "cue_focus_p",
    )
    val depthAlphaState = animateFloatAsState(
        targetValue = depthAlpha,
        animationSpec = when (scrollEasingStyle) {
            ScrollEasingStyle.SILK_GLIDE -> tween(560, easing = SILK_GLIDE_EASING)
            ScrollEasingStyle.SPRING_ELASTIC -> spring(dampingRatio = Spring.DampingRatioNoBouncy, stiffness = 320f)
            ScrollEasingStyle.CRISP_SNAP -> tween(120, easing = CRISP_SNAP_EASING)
        },
        label = "cue_depth_alpha",
    )
    val depthScaleState = animateFloatAsState(
        targetValue = depthScale,
        animationSpec = focusSpec,
        label = "cue_depth_scale",
    )

    val cardInteraction = remember { MutableInteractionSource() }
    val cardPressed by cardInteraction.collectIsPressedAsState()
    val pressScaleState = animateFloatAsState(
        targetValue = if (cardPressed) 0.984f else 1f,
        animationSpec = SubJumpMotion.BouncyPress,
        label = "cue_press_scale",
    )

    var copied by remember(cue.id) { mutableStateOf(false) }
    LaunchedEffect(copied) {
        if (copied) {
            delay(1100)
            copied = false
        }
    }

    val layoutModel = precomputedModel ?: remember(cue.id, cue.text, cue.wordTokens.size, phraseMatcher) {
        buildCueLayoutModel(cue, phraseMatcher)
    }

    val cueCornerDp = SubJumpStyle.CueCorner


    Box(
        modifier = Modifier
            .fillMaxWidth()
            .graphicsLayer {
                // Inactive text rows need no full-card offscreen buffer.
                compositingStrategy = if (activeProgressState.value == 0f) {
                    androidx.compose.ui.graphics.CompositingStrategy.ModulateAlpha
                } else androidx.compose.ui.graphics.CompositingStrategy.Auto
                alpha = depthAlphaState.value
                val combinedScale = depthScaleState.value * pressScaleState.value
                scaleX = combinedScale
                scaleY = combinedScale
                transformOrigin = TransformOrigin(0.08f, 0.5f)
            }
            .clip(RoundedCornerShape(cueCornerDp))
            .drawBehind {
                val p = activeProgressState.value.coerceIn(0f, 1f)
                val radiusPx = cueCornerDp.toPx()
                val corner = CornerRadius(radiusPx, radiusPx)
                if (p > 0.01f) {
                    drawRoundRect(
                        color = SubJumpColors.SurfaceElevated.copy(alpha = p),
                        cornerRadius = corner,
                    )
                }
                if (isLoop) {
                    val strokePx = 1.dp.toPx()
                    val half = strokePx * 0.5f
                    drawRoundRect(
                        color = SubJumpColors.Accent.copy(alpha = 0.78f),
                        topLeft = Offset(half, half),
                        size = Size(size.width - strokePx, size.height - strokePx),
                        cornerRadius = corner,
                        style = Stroke(width = strokePx),
                    )
                }
            },
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .combinedClickable(
                    interactionSource = cardInteraction,
                    indication = null,
                    onClick = onJump,
                    onLongClick = onToggleLoop,
                )
                .padding(start = 15.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            // Serene editorial metadata header: actions ONLY reveal on active/looped sentence!
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(24.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = "#${cue.index + 1}",
                        color = if (isActive) SubJumpColors.Accent else SubJumpColors.TextDim,
                        fontSize = 10.5.sp,
                        fontWeight = if (isActive) FontWeight.Bold else FontWeight.Medium,
                        style = TabularNumTextStyle,
                    )
                    Text(
                        text = formatTimestamp(cue.start),
                        color = when {
                            isActive -> SubJumpColors.TextPrimary
                            isPast -> SubJumpColors.TextSecondary
                            else -> SubJumpColors.TextMuted
                        },
                        fontSize = 11.sp,
                        fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Normal,
                        style = TabularNumTextStyle,
                    )
                    if (isLoop && !loopBadgeLabel.isNullOrBlank()) {
                        Surface(
                            shape = CircleShape,
                            color = SubJumpColors.AccentSoft,
                            border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                        ) {
                            Text(
                                text = loopBadgeLabel,
                                color = SubJumpColors.Accent,
                                fontSize = 9.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp),
                            )
                        }
                    }
                }

                // Clean action cluster rendered ONLY on active or looped card (eliminating 8x repeated clutter!)
                if (isActive || isLoop) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        modifier = Modifier.graphicsLayer {
                            val r = if (isLoop) 1f else activeProgressState.value
                            alpha = r
                            val s = 0.86f + 0.14f * r
                            scaleX = s
                            scaleY = s
                        },
                    ) {
                        BouncySurface(
                            onClick = {
                                onCopy()
                                copied = true
                            },
                            shape = CircleShape,
                            color = SubJumpColors.SurfaceHighlight,
                            pressedScale = 0.84f,
                            modifier = Modifier.size(23.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = if (copied) SubJumpIcons.Check else SubJumpIcons.Copy,
                                    contentDescription = "复制本句",
                                    tint = if (copied) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                    modifier = Modifier.size(11.5.dp),
                                )
                            }
                        }

                        BouncySurface(
                            onClick = onToggleLoop,
                            shape = CircleShape,
                            color = if (isLoop) SubJumpColors.Accent else SubJumpColors.SurfaceHighlight,
                            pressedScale = 0.84f,
                            modifier = Modifier.size(23.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = SubJumpIcons.Repeat,
                                    contentDescription = "循环此句",
                                    tint = if (isLoop) SubJumpColors.AccentOn else SubJumpColors.TextSecondary,
                                    modifier = Modifier.size(11.5.dp),
                                )
                            }
                        }

                        BouncySurface(
                            onClick = onExtractAi,
                            shape = RoundedCornerShape(7.dp),
                            color = SubJumpColors.AccentSoft,
                            borderColor = SubJumpColors.AccentBorder,
                            pressedScale = 0.88f,
                            modifier = Modifier.height(23.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxHeight()
                                    .padding(horizontal = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Icon(
                                    imageVector = SubJumpIcons.Sparkles,
                                    contentDescription = "AI 逐词拆解",
                                    tint = SubJumpColors.Accent,
                                    modifier = Modifier.size(11.dp),
                                )
                                Text(
                                    text = "逐词拆",
                                    color = SubJumpColors.TextPrimary,
                                    fontSize = 10.5.sp,
                                    lineHeight = 11.sp,
                                    fontWeight = FontWeight.Medium,
                                    style = TextStyle(
                                        platformStyle = PlatformTextStyle(includeFontPadding = false),
                                        lineHeightStyle = LineHeightStyle(
                                            alignment = LineHeightStyle.Alignment.Center,
                                            trim = LineHeightStyle.Trim.Both,
                                        ),
                                    ),
                                )
                            }
                        }
                    }
                }
            }

            // Editorial English sentence body
            if (searchQuery.isNotEmpty()) {
                Text(
                    text = buildSearchAnnotatedString(cue.text, searchQuery),
                    color = if (isActive) SubJumpColors.TextPrimary else SubJumpColors.CuePastText,
                    fontSize = fontSizeSp.sp,
                    lineHeight = (fontSizeSp * 1.48f).sp,
                    letterSpacing = (-0.12).sp,
                    fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium,
                )
            } else {
                InteractiveCueText(
                    cueIndex = cue.index,
                    hasWordTokens = cue.wordTokens.isNotEmpty(),
                    wordProgressFlow = wordProgressFlow,
                    layoutModel = layoutModel,
                    isActive = isActive,
                    isPast = isPast,
                    fontSizeSp = fontSizeSp,
                    selectedTokenRange = selectedTokenRange,
                    savedTermsLower = savedTermsLower,
                    onTokenClick = onTokenClick,
                    onBlankTap = onJump,
                    onLongPress = onToggleLoop,
                )
            }

            // Chinese translation line with interactive "译文刮刮乐" peek mask support
            if (!translation.isNullOrBlank()) {
                val zhSize = (fontSizeSp - 2.2f).coerceAtLeast(12f)
                val zhColor = when {
                    isActive -> SubJumpColors.CueTranslationActive
                    isPast -> SubJumpColors.TextSecondary
                    else -> SubJumpColors.TextMuted
                }

                AnimatedContent(
                    targetState = isTranslationMasked,
                    transitionSpec = {
                        fadeIn(tween(160)) togetherWith fadeOut(tween(120))
                    },
                    label = "cue_zh_mask",
                ) { masked ->
                    if (masked) {
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .background(SubJumpColors.SurfaceHighlight.copy(alpha = 0.72f))
                                .border(1.dp, SubJumpColors.Border, RoundedCornerShape(6.dp))
                                .bouncyClickable(pressedScale = 0.96f, onClick = onTogglePeekTranslation)
                                .padding(horizontal = 9.dp, vertical = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                imageVector = SubJumpIcons.Eye,
                                contentDescription = "查看译文",
                                tint = SubJumpColors.TextMuted,
                                modifier = Modifier.size(12.dp),
                            )
                            Text(
                                text = "轻触查看译文",
                                color = SubJumpColors.TextMuted,
                                fontSize = (zhSize - 1f).coerceAtLeast(11f).sp,
                            )
                        }
                    } else if (searchQuery.isNotEmpty()) {
                        Text(
                            text = buildSearchAnnotatedString(translation, searchQuery),
                            color = zhColor,
                            fontSize = zhSize.sp,
                            lineHeight = (zhSize * 1.42f).sp,
                        )
                    } else {
                        Text(
                            text = translation,
                            color = zhColor,
                            fontSize = zhSize.sp,
                            lineHeight = (zhSize * 1.42f).sp,
                            modifier = if (isTranslationPeeked) {
                                Modifier.clickable(onClick = onTogglePeekTranslation)
                            } else Modifier,
                        )
                    }
                }
            } else if (isTranslating) {
                TranslationLinePlaceholder()
            }
        }

        if (showTeleprompterBar) {
            TeleprompterProgressBar(
                cueStart = cue.start,
                cueEnd = cue.end,
                currentTimeFlow = currentTimeFlow,
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .fillMaxWidth()
                    .padding(horizontal = 14.dp, vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun InteractiveCueText(
    cueIndex: Int,
    hasWordTokens: Boolean,
    wordProgressFlow: StateFlow<WordProgressState>,
    layoutModel: CueLayoutModel,
    isActive: Boolean,
    isPast: Boolean,
    fontSizeSp: Float,
    selectedTokenRange: IntRange?,
    savedTermsLower: Set<String>,
    onTokenClick: (Int, String, String?) -> Unit,
    onBlankTap: () -> Unit,
    onLongPress: () -> Unit,
) {
    val wp = if (isActive && hasWordTokens) {
        wordProgressFlow.collectAsState().value
    } else null
    val activeWordIndex = if (wp != null && wp.activeCueIndex == cueIndex) wp.activeWordIndex else -1
    val passedWordCount = if (wp != null && wp.activeCueIndex == cueIndex) wp.passedWordCount else 0

    val latestOnTokenClick by rememberUpdatedState(onTokenClick)
    val latestOnBlankTap by rememberUpdatedState(onBlankTap)
    val latestOnLongPress by rememberUpdatedState(onLongPress)
    var textLayout by remember(layoutModel.joinedText, fontSizeSp) { mutableStateOf<TextLayoutResult?>(null) }

    val hasWordTiming = isActive && (activeWordIndex >= 0 || passedWordCount > 0)
    val baseColor = when {
        hasWordTiming -> SubJumpColors.TextSecondary
        isActive -> SubJumpColors.TextPrimary
        isPast -> SubJumpColors.CuePastText
        else -> SubJumpColors.CueUpcomingText
    }

    val accentColor = SubJumpColors.Accent
    val accentOnColor = SubJumpColors.AccentOn
    val speakingBg = SubJumpColors.SpeakingWordBg
    val speakingFg = SubJumpColors.SpeakingWordText
    val savedBg = SubJumpColors.SavedWordBg
    val primaryText = SubJumpColors.TextPrimary

    val highlight = remember { androidx.compose.animation.core.Animatable(
        androidx.compose.ui.geometry.Rect.Zero, androidx.compose.ui.geometry.Rect.VectorConverter
    ) }
    val opacity = remember { Animatable(0f) }
    LaunchedEffect(activeWordIndex, textLayout, isActive) {
        val layout = textLayout
        val token = layoutModel.spans.firstOrNull { it.tokenIndex == activeWordIndex }
        if (layout == null || token == null || token.end > layout.layoutInput.text.length || token.end <= token.start || !isActive) {
            opacity.snapTo(0f)
            return@LaunchedEffect
        }
        val a = layout.getBoundingBox(token.start)
        val b = layout.getBoundingBox(token.end - 1)
        val rect = if (a.top == b.top) a.copy(left = minOf(a.left,b.left), right = maxOf(a.right,b.right)) else a
        if (SubJumpMotion.isMinimal || highlight.value.top != rect.top || opacity.value < 1f) {
            opacity.snapTo(0f)
            highlight.snapTo(rect)
            opacity.animateTo(1f, tween(if (SubJumpMotion.isMinimal) 0 else 65))
        } else highlight.animateTo(rect, tween(80))
    }
    val annotated = remember(
        layoutModel,
        isActive,
        isPast,
        activeWordIndex,
        passedWordCount,
        selectedTokenRange,
        savedTermsLower,
        accentColor,
        speakingBg,
        savedBg,
        primaryText,
    ) {
        buildAnnotatedString {
            append(layoutModel.joinedText)
            for (span in layoutModel.spans) {
                val isSelected = selectedTokenRange?.contains(span.tokenIndex) == true
                val isSpeaking = hasWordTiming && span.tokenIndex == activeWordIndex
                val isPastWord = hasWordTiming && span.tokenIndex < passedWordCount
                val isSaved = span.cleanedLower.isNotEmpty() && savedTermsLower.contains(span.cleanedLower)

                when {
                    isSelected -> addStyle(
                        SpanStyle(
                            color = accentOnColor,
                            background = accentColor,
                        ),
                        span.start,
                        span.end,
                    )

                    isSpeaking -> addStyle(
                        SpanStyle(
                            color = speakingFg,
                            background = Color.Transparent,
                        ),
                        span.start,
                        span.end,
                    )

                    isSaved -> addStyle(
                        SpanStyle(
                            color = if (isActive || isPastWord) primaryText else baseColor,
                            background = savedBg,
                            textDecoration = TextDecoration.Underline,
                        ),
                        span.start,
                        span.end,
                    )

                    isPastWord -> addStyle(
                        SpanStyle(color = primaryText),
                        span.start,
                        span.end,
                    )
                }
            }
        }
    }

    val phraseUnderlineColor = if (isActive) {
        SubJumpColors.Accent.copy(alpha = 0.72f)
    } else {
        SubJumpColors.TextMuted.copy(alpha = 0.55f)
    }

    Text(
        text = annotated,
        color = baseColor,
        fontSize = fontSizeSp.sp,
        lineHeight = (fontSizeSp * 1.48f).sp,
        letterSpacing = (-0.12).sp,
        fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium,
        onTextLayout = { textLayout = it },
        modifier = Modifier
            .fillMaxWidth()
            .drawBehind {
                if (opacity.value > 0f) {
                    val r = highlight.value
                    drawRoundRect(speakingBg, r.topLeft, r.size, CornerRadius(3.dp.toPx()), alpha = opacity.value)
                }
            }
            .then(
                if (layoutModel.phraseRanges.isNotEmpty()) {
                    Modifier.drawBehind {
                        val layout = textLayout ?: return@drawBehind
                        val textLen = layoutModel.joinedText.length
                        if (textLen == 0) return@drawBehind
                        val strokePx = 1.25.dp.toPx()
                        val yOffsetPx = 1.dp.toPx()

                        for (range in layoutModel.phraseRanges) {
                            val startIdx = range.start.coerceIn(0, textLen - 1)
                            val endInclusive = (range.end - 1).coerceIn(startIdx, textLen - 1)
                            val startLine = layout.getLineForOffset(startIdx)
                            val endLine = layout.getLineForOffset(endInclusive)
                            for (line in startLine..endLine) {
                                val segStart = if (line == startLine) startIdx else layout.getLineStart(line)
                                val segEndExcl = if (line == endLine) (endInclusive + 1) else layout.getLineEnd(line, visibleEnd = true)
                                if (segEndExcl <= segStart) continue
                                val leftX = layout.getHorizontalPosition(segStart, usePrimaryDirection = true)
                                val rightX = layout.getBoundingBox((segEndExcl - 1).coerceAtLeast(segStart)).right
                                val lineY = layout.getLineBottom(line) - yOffsetPx
                                if (rightX > leftX) {
                                    drawLine(
                                        color = phraseUnderlineColor,
                                        start = Offset(leftX, lineY),
                                        end = Offset(rightX, lineY),
                                        strokeWidth = strokePx,
                                        pathEffect = PHRASE_DASH_EFFECT,
                                    )
                                }
                            }
                        }
                    }
                } else Modifier
            )
            .pointerInput(layoutModel) {
                detectTapGestures(
                    onLongPress = {
                        latestOnLongPress()
                    },
                    onTap = { tapOffset ->
                        val layout = textLayout
                        if (layout == null || layoutModel.spans.isEmpty()) {
                            latestOnBlankTap()
                            return@detectTapGestures
                        }
                        val line = layout.getLineForVerticalPosition(tapOffset.y)
                        val lineRight = layout.getLineRight(line)
                        if (tapOffset.x > lineRight + 10.dp.toPx()) {
                            latestOnBlankTap()
                            return@detectTapGestures
                        }
                        val charIdx = layout.getOffsetForPosition(tapOffset)
                        val hit = layoutModel.spans.firstOrNull { charIdx in it.start..it.end }
                        if (hit != null) {
                            latestOnTokenClick(hit.tokenIndex, hit.rawToken, hit.matchedPhrase)
                        } else {
                            latestOnBlankTap()
                        }
                    },
                )
            },
    )
}

@Composable
private fun TeleprompterProgressBar(
    cueStart: Double,
    cueEnd: Double,
    currentTimeFlow: StateFlow<Double>,
    modifier: Modifier = Modifier,
) {
    val dur = (cueEnd - cueStart).coerceAtLeast(0.25)
    val progressAnim = remember(cueStart, cueEnd) {
        Animatable(((currentTimeFlow.value - cueStart) / dur).toFloat().coerceIn(0f, 1f))
    }

    // Driven directly by 20Hz real <video>.currentTime with monotonic guard:
    // never overshoots or jumps backward on jitter; only snaps back on genuine seek/replay (>= 0.35s).
    LaunchedEffect(cueStart, cueEnd, currentTimeFlow) {
        currentTimeFlow.collect { t ->
            val target = ((t - cueStart) / dur).toFloat().coerceIn(0f, 1f)
            val cur = progressAnim.value
            when {
                target < cur -> {
                    if ((cur - target) * dur >= 0.35) {
                        progressAnim.snapTo(target)
                    }
                }
                (target - cur) * dur >= 0.45 -> {
                    progressAnim.snapTo(target)
                }
                target > cur + 0.001f -> {
                    progressAnim.animateTo(
                        targetValue = target,
                        animationSpec = tween(durationMillis = 55, easing = LinearEasing),
                    )
                }
            }
        }
    }

    Box(
        modifier = modifier
            .height(2.dp)
            .graphicsLayer {
                val p = progressAnim.value
                scaleX = p
                alpha = if (p > 0.005f) 1f else 0f
                transformOrigin = TransformOrigin(0f, 0.5f)
            }
            .background(SubJumpColors.Accent.copy(alpha = 0.85f), CircleShape),
    )
}

@Composable
private fun buildSearchAnnotatedString(text: String, query: String) = buildAnnotatedString {
    val lowerText = text.lowercase()
    val lowerQuery = query.lowercase()
    var cursor = 0
    var idx = lowerText.indexOf(lowerQuery, cursor)
    while (idx >= 0) {
        if (idx > cursor) append(text.substring(cursor, idx))
        val end = idx + query.length
        withStyle(
            SpanStyle(
                background = SubJumpColors.AccentSoft,
                color = SubJumpColors.Accent,
                fontWeight = FontWeight.Bold,
            )
        ) {
            append(text.substring(idx, end))
        }
        cursor = end
        idx = lowerText.indexOf(lowerQuery, cursor)
    }
    if (cursor < text.length) append(text.substring(cursor))
}
