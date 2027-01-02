package com.subjump.tablet.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.formatTimestamp
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.SubJumpStyle
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

private enum class DockIconKick {
    NONE,
    NUDGE_LEFT,
    NUDGE_RIGHT,
    SPIN_CCW,
    SPIN_HALF,
    POP,
}

private val SPEED_OPTIONS = listOf(
    0.25f, 0.5f, 0.6f, 0.7f, 0.75f, 0.8f, 0.85f, 0.9f, 0.95f,
    1.0f, 1.1f, 1.2f, 1.25f, 1.3f, 1.4f, 1.5f, 1.75f, 2.0f,
)

private fun formatSpeedRate(rate: Float): String {
    val rounded = (rate * 100f).roundToInt()
    return when {
        rounded % 100 == 0 -> "${rounded / 100}.0x"
        rounded % 10 == 0 -> String.format("%.1fx", rate)
        else -> String.format("%.2fx", rate)
    }
}

private fun nearestSpeedIndex(rate: Float): Int {
    var bestIdx = SPEED_OPTIONS.indexOf(1.0f).coerceAtLeast(0)
    var bestDiff = Float.MAX_VALUE
    for (i in SPEED_OPTIONS.indices) {
        val d = abs(SPEED_OPTIONS[i] - rate)
        if (d < bestDiff) {
            bestDiff = d
            bestIdx = i
        }
    }
    return bestIdx
}

@Composable
fun ControlDock(
    playback: PlaybackState,
    playbackTimeFlow: StateFlow<Double>,
    speedPresets: List<Float>,
    dueCount: Int,
    isLandscape: Boolean,
    subtitleOnLeft: Boolean,
    maskSidebarTranslation: Boolean,
    onHome: () -> Unit,
    onToggleStudyMode: () -> Unit,
    onSwapSplitSide: () -> Unit,
    onSeekToSeconds: (Double) -> Unit,
    onPrevCue: () -> Unit,
    onReplayCue: () -> Unit,
    onTogglePlay: () -> Unit,
    onNextCue: () -> Unit,
    onToggleLoop: () -> Unit,
    onToggleAutoPause: () -> Unit,
    onSelectSpeed: (Float) -> Unit,
    onToggleMaskSidebar: () -> Unit,
    onOpenReview: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var speedWheelOpen by remember { mutableStateOf(false) }

    Column(
        modifier = modifier
            .fillMaxWidth()
            .background(SubJumpColors.Canvas),
    ) {
        // Always-accessible interactive timeline scrubber along the top edge of ControlDock
        InteractiveTimelineScrubber(
            timeFlow = playbackTimeFlow,
            duration = playback.duration,
            onSeekToSeconds = onSeekToSeconds,
        )

        BoxWithConstraints(modifier = Modifier.fillMaxWidth()) {
            val dockMaxWidth = maxWidth
            val wideLayout = isLandscape && dockMaxWidth >= 1140.dp && LocalDensity.current.fontScale <= 1.05f

            if (wideLayout) {
                // Landscape / Wide Tablet: 4 clearly separated elevated surface islands with locked widths (zero jitter)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(66.dp)
                        .padding(horizontal = 10.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    // Block 1: Navigation, Layout & Tabular Clock Island
                    DockIsland {
                        DockButton(
                            icon = SubJumpIcons.Home,
                            label = "首页",
                            fixedWidth = 56.dp,
                            onClick = onHome,
                        )
                        DockButton(
                            icon = SubJumpIcons.PanelRight,
                            label = if (playback.studyMode) "原网页" else "分栏",
                            active = !playback.studyMode,
                            fixedWidth = 68.dp,
                            onClick = onToggleStudyMode,
                        )
                        if (isLandscape && playback.studyMode) {
                            DockButton(
                                icon = SubJumpIcons.SwapHoriz,
                                label = if (subtitleOnLeft) "左幕" else "左右",
                                active = subtitleOnLeft,
                                fixedWidth = 56.dp,
                                kick = DockIconKick.SPIN_HALF,
                                onClick = onSwapSplitSide,
                            )
                        }
                        DockIslandDivider()
                        PlaybackClockPill(
                            timeFlow = playbackTimeFlow,
                            duration = playback.duration,
                        )
                    }

                    Spacer(modifier = Modifier.weight(1f))

                    // Block 2: Hero Center Playback Transport Deck (visually elevated focal anchor)
                    Surface(
                        shape = CircleShape,
                        color = SubJumpColors.SurfaceHighlight,
                        border = BorderStroke(1.dp, SubJumpColors.AccentBorder.copy(alpha = 0.45f)),
                        shadowElevation = 4.dp,
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            DockButton(
                                icon = SubJumpIcons.Prev,
                                label = "上一句",
                                fixedWidth = 68.dp,
                                kick = DockIconKick.NUDGE_LEFT,
                                strongHaptic = true,
                                onClick = onPrevCue,
                            )

                            SpringPlayPauseButton(
                                paused = playback.paused,
                                onClick = onTogglePlay,
                            )

                            DockButton(
                                icon = SubJumpIcons.Next,
                                label = "下一句",
                                fixedWidth = 68.dp,
                                kick = DockIconKick.NUDGE_RIGHT,
                                strongHaptic = true,
                                onClick = onNextCue,
                            )
                            DockButton(
                                icon = SubJumpIcons.Replay,
                                label = "重播",
                                fixedWidth = 56.dp,
                                kick = DockIconKick.SPIN_CCW,
                                strongHaptic = true,
                                onClick = onReplayCue,
                            )
                        }
                    }

                    Spacer(modifier = Modifier.weight(1f))

                    // Block 3: 3-Step Quick Speed Presets + Apple Alarm Vertical Speed Wheel Island
                    DockIsland {
                        SpeedPresetButtons(
                            presets = speedPresets,
                            currentRate = playback.playbackRate,
                            onSelectSpeed = onSelectSpeed,
                        )
                        DockIslandDivider()
                        AppleSpeedWheelControl(
                            currentRate = playback.playbackRate,
                            expanded = speedWheelOpen,
                            onExpandChange = { speedWheelOpen = it },
                            onSelectSpeed = onSelectSpeed,
                        )
                    }

                    // Block 4: Intensive Study, Review & Settings Island
                    DockIsland {
                        DockButton(
                            icon = SubJumpIcons.Repeat,
                            label = "循环",
                            active = playback.loopCue,
                            fixedWidth = 56.dp,
                            kick = DockIconKick.SPIN_HALF,
                            onClick = onToggleLoop,
                        )
                        DockButton(
                            icon = SubJumpIcons.AutoPause,
                            label = "句末停",
                            active = playback.autoPause,
                            fixedWidth = 68.dp,
                            kick = DockIconKick.POP,
                            onClick = onToggleAutoPause,
                        )
                        DockIslandDivider()
                        DockButton(
                            icon = SubJumpIcons.BookOpen,
                            label = "复习",
                            badge = if (dueCount > 0) dueCount.coerceAtMost(99).toString() else null,
                            onClick = onOpenReview,
                        )
                        DockButton(
                            icon = SubJumpIcons.Settings,
                            label = "设置",
                            fixedWidth = 56.dp,
                            onClick = onOpenSettings,
                        )
                    }
                }
            } else {
                // Portrait / Split-Window Layout: Clean Symmetrical Two-Row Architecture
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    val compact = dockMaxWidth < 680.dp
                    val narrow = dockMaxWidth < 540.dp

                    // Row 1: Left [Home | Clock]  —  Center Hero [Prev | Play | Next | Replay]  —  Right [Review | Settings]
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        DockIsland {
                            DockButton(
                                icon = SubJumpIcons.Home,
                                label = "首页",
                                compactIconOnly = compact,
                                fixedWidth = if (compact) null else 56.dp,
                                onClick = onHome,
                            )
                            if (!narrow) {
                                DockIslandDivider()
                                PlaybackClockPill(playbackTimeFlow, playback.duration, compact)
                            }
                        }

                        Spacer(Modifier.weight(1f))

                        Surface(
                            shape = CircleShape,
                            color = SubJumpColors.SurfaceHighlight,
                            border = BorderStroke(1.dp, SubJumpColors.AccentBorder.copy(alpha = 0.45f)),
                            shadowElevation = 4.dp,
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                DockButton(
                                    icon = SubJumpIcons.Prev,
                                    label = "上一句",
                                    compactIconOnly = compact,
                                    fixedWidth = if (compact) null else 68.dp,
                                    kick = DockIconKick.NUDGE_LEFT,
                                    strongHaptic = true,
                                    onClick = onPrevCue,
                                )
                                SpringPlayPauseButton(paused = playback.paused, onClick = onTogglePlay)
                                DockButton(
                                    icon = SubJumpIcons.Next,
                                    label = "下一句",
                                    compactIconOnly = compact,
                                    fixedWidth = if (compact) null else 68.dp,
                                    kick = DockIconKick.NUDGE_RIGHT,
                                    strongHaptic = true,
                                    onClick = onNextCue,
                                )
                                DockButton(
                                    icon = SubJumpIcons.Replay,
                                    label = "重播",
                                    compactIconOnly = compact,
                                    fixedWidth = if (compact) null else 56.dp,
                                    kick = DockIconKick.SPIN_CCW,
                                    strongHaptic = true,
                                    onClick = onReplayCue,
                                )
                            }
                        }

                        Spacer(Modifier.weight(1f))

                        DockIsland {
                            DockButton(
                                icon = SubJumpIcons.BookOpen,
                                label = "复习",
                                compactIconOnly = compact,
                                badge = if (dueCount > 0) dueCount.coerceAtMost(99).toString() else null,
                                onClick = onOpenReview,
                            )
                            DockButton(
                                icon = SubJumpIcons.Settings,
                                label = "设置",
                                compactIconOnly = compact,
                                fixedWidth = if (compact) null else 56.dp,
                                onClick = onOpenSettings,
                            )
                        }
                    }

                    // Row 2: Left [3-Step Speed Presets | Speed Wheel]  —  Right [Loop | AutoPause | Mask | StudyMode]
                    val row2Scrollable = dockMaxWidth < 560.dp
                    val row2Mod = if (row2Scrollable) {
                        Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState())
                    } else {
                        Modifier.fillMaxWidth()
                    }
                    Row(
                        modifier = row2Mod,
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        if (narrow) {
                            DockIsland {
                                PlaybackClockPill(playbackTimeFlow, playback.duration, compact = true)
                            }
                        }

                        // Unified Speed Island (3-step presets + Apple Alarm vertical wheel side-by-side)
                        DockIsland {
                            SpeedPresetButtons(
                                presets = speedPresets,
                                currentRate = playback.playbackRate,
                                onSelectSpeed = onSelectSpeed,
                            )
                            DockIslandDivider()
                            AppleSpeedWheelControl(
                                currentRate = playback.playbackRate,
                                expanded = speedWheelOpen,
                                onExpandChange = { speedWheelOpen = it },
                                onSelectSpeed = onSelectSpeed,
                            )
                        }

                        if (!row2Scrollable) {
                            Spacer(Modifier.weight(1f))
                        }

                        // Unified Study & View Controls Island
                        DockIsland {
                            DockButton(
                                icon = SubJumpIcons.Repeat,
                                label = "循环",
                                active = playback.loopCue,
                                fixedWidth = 56.dp,
                                kick = DockIconKick.SPIN_HALF,
                                onClick = onToggleLoop,
                            )
                            DockButton(
                                icon = SubJumpIcons.AutoPause,
                                label = "句末停",
                                active = playback.autoPause,
                                fixedWidth = 68.dp,
                                kick = DockIconKick.POP,
                                onClick = onToggleAutoPause,
                            )
                            DockIslandDivider()
                            DockButton(
                                icon = if (maskSidebarTranslation) SubJumpIcons.EyeOff else SubJumpIcons.Eye,
                                label = "遮译文",
                                active = maskSidebarTranslation,
                                fixedWidth = 68.dp,
                                kick = DockIconKick.POP,
                                onClick = onToggleMaskSidebar,
                            )
                            DockButton(
                                icon = SubJumpIcons.PanelRight,
                                label = if (playback.studyMode) "原网页" else "分栏",
                                active = !playback.studyMode,
                                fixedWidth = 68.dp,
                                onClick = onToggleStudyMode,
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * 3-step configurable playback speed tap switcher (defaults: 0.5x / 1.0x / 1.5x).
 * Every button has an identical locked width so active selection or custom decimals (e.g. 0.75x / 1.25x)
 * never shift adjacent controls by even 1px.
 */
@Composable
private fun SpeedPresetButtons(
    presets: List<Float>,
    currentRate: Float,
    onSelectSpeed: (Float) -> Unit,
) {
    val view = LocalView.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        presets.take(3).forEach { rate ->
            val selected = abs(currentRate - rate) < 0.015f
            val interaction = remember { MutableInteractionSource() }
            val pressed by interaction.collectIsPressedAsState()
            val scaleState = animateFloatAsState(
                targetValue = if (pressed) SubJumpMotion.DefaultPressedScale else 1f,
                animationSpec = SubJumpMotion.BouncyPress,
                label = "speed_preset_scale",
            )
            Surface(
                shape = RoundedCornerShape(9.dp),
                color = if (selected) SubJumpColors.AccentSoft else SubJumpColors.Canvas,
                border = BorderStroke(1.dp, if (selected) SubJumpColors.AccentBorder else SubJumpColors.Border.copy(alpha = 0.65f)),
                modifier = Modifier
                    .width(44.dp)
                    .graphicsLayer {
                        val s = scaleState.value
                        scaleX = s
                        scaleY = s
                    }
                    .clickable(
                        interactionSource = interaction,
                        indication = null,
                        onClick = {
                            SubJumpHaptics.playImpact(view)
                            onSelectSpeed(rate)
                        },
                    ),
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.padding(vertical = 7.dp),
                ) {
                    Text(
                        text = formatSpeedRate(rate),
                        color = if (selected) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = TabularNumTextStyle,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

/**
 * Visually elevated surface capsule grouping related controls with clear figure-ground contrast.
 */
@Composable
private fun DockIsland(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = SubJumpColors.SurfaceElevated,
        border = BorderStroke(1.dp, SubJumpColors.Border),
        modifier = modifier,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 4.dp, vertical = 3.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            content()
        }
    }
}

@Composable
private fun DockIslandDivider() {
    Box(
        modifier = Modifier
            .padding(horizontal = 3.dp)
            .width(1.dp)
            .height(20.dp)
            .background(SubJumpColors.BorderStrong.copy(alpha = 0.65f)),
    )
}

/**
 * Apple Alarm / iOS Picker-style vertical wheel playback speed control:
 * 1. Drag vertically directly on the speed pill for instant 1-finger scrub with live wheel HUD + detent ticks.
 * 2. Tap the speed pill to open the 3D cylindrical snapping wheel popover (`rememberSnapFlingBehavior`).
 */
@Composable
private fun AppleSpeedWheelControl(
    currentRate: Float,
    expanded: Boolean,
    onExpandChange: (Boolean) -> Unit,
    onSelectSpeed: (Float) -> Unit,
) {
    val view = LocalView.current
    val density = LocalDensity.current
    val scope = rememberCoroutineScope()
    val latestRate by rememberUpdatedState(currentRate)
    val latestOnSelect by rememberUpdatedState(onSelectSpeed)

    var verticalScrubbing by remember { mutableStateOf(false) }
    var scrubPreviewIndex by remember { mutableIntStateOf(nearestSpeedIndex(currentRate)) }
    val pillKick = remember { Animatable(0f) }

    val active = abs(currentRate - 1.0f) > 0.01f
    val label = formatSpeedRate(if (verticalScrubbing) SPEED_OPTIONS[scrubPreviewIndex] else currentRate)

    Box(contentAlignment = Alignment.Center) {
        // Trigger pill supporting BOTH tap (open full 3D wheel) AND direct vertical drag (instant scrub)
        Surface(
            shape = RoundedCornerShape(10.dp),
            color = when {
                verticalScrubbing || expanded -> SubJumpColors.AccentSoft
                active -> SubJumpColors.AccentSoft
                else -> SubJumpColors.Canvas
            },
            border = BorderStroke(
                1.dp,
                if (verticalScrubbing || expanded || active) SubJumpColors.AccentBorder else SubJumpColors.Border,
            ),
            modifier = Modifier
                .width(72.dp)
                .graphicsLayer {
                    val kick = pillKick.value
                    scaleX = 1f + kick * 0.06f
                    scaleY = 1f - kick * 0.04f
                }
                .pointerInput(Unit) {
                    detectTapGestures(
                        onTap = {
                            SubJumpHaptics.tick(view)
                            onExpandChange(!expanded)
                        },
                    )
                }
                .pointerInput(Unit) {
                    val stepPx = with(density) { 22.dp.toPx() }
                    var startIndex = 0
                    var accumY = 0f
                    detectVerticalDragGestures(
                        onDragStart = {
                            onExpandChange(false)
                            startIndex = nearestSpeedIndex(latestRate)
                            scrubPreviewIndex = startIndex
                            accumY = 0f
                            verticalScrubbing = true
                            SubJumpHaptics.tick(view)
                        },
                        onDragEnd = {
                            verticalScrubbing = false
                            SubJumpHaptics.playImpact(view)
                        },
                        onDragCancel = {
                            verticalScrubbing = false
                        },
                        onVerticalDrag = { change, dragAmount ->
                            change.consume()
                            accumY += dragAmount
                            // Dragging UP (negative dy) increases speed; dragging DOWN decreases speed
                            val steps = (-accumY / stepPx).roundToInt()
                            val nextIdx = (startIndex + steps).coerceIn(0, SPEED_OPTIONS.lastIndex)
                            if (nextIdx != scrubPreviewIndex) {
                                scrubPreviewIndex = nextIdx
                                SubJumpHaptics.wheelDetent(view)
                                latestOnSelect(SPEED_OPTIONS[nextIdx])
                                scope.launch {
                                    pillKick.snapTo(1f)
                                    pillKick.animateTo(0f, SubJumpMotion.SnappyPop)
                                }
                            }
                        },
                    )
                },
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterHorizontally),
            ) {
                Icon(
                    imageVector = SubJumpIcons.Speed,
                    contentDescription = "倍速（可上下滑动）",
                    tint = if (active || verticalScrubbing || expanded) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                    modifier = Modifier.size(14.5.dp),
                )
                Text(
                    text = label,
                    color = if (active || verticalScrubbing || expanded) SubJumpColors.TextPrimary else SubJumpColors.TextSecondary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = TabularNumTextStyle,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }

        // Live floating mini-drum HUD while finger is vertically scrubbing directly on the pill
        if (verticalScrubbing) {
            val offsetYPx = with(density) { (-148).dp.roundToPx() }
            Popup(
                alignment = Alignment.TopCenter,
                offset = IntOffset(0, offsetYPx),
                properties = PopupProperties(focusable = false),
            ) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = SubJumpColors.PopoverSurface,
                    border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    shadowElevation = 18.dp,
                    modifier = Modifier.width(104.dp),
                ) {
                    Column(
                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        val prevRate = SPEED_OPTIONS.getOrNull(scrubPreviewIndex - 1)
                        val curRate = SPEED_OPTIONS[scrubPreviewIndex]
                        val nextRate = SPEED_OPTIONS.getOrNull(scrubPreviewIndex + 1)

                        Text(
                            text = prevRate?.let(::formatSpeedRate) ?: "—",
                            color = SubJumpColors.TextMuted.copy(alpha = 0.55f),
                            fontSize = 12.sp,
                            style = TabularNumTextStyle,
                            modifier = Modifier.height(22.dp),
                        )
                        Surface(
                            shape = RoundedCornerShape(9.dp),
                            color = SubJumpColors.AccentSoft,
                            border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.padding(vertical = 5.dp),
                            ) {
                                Text(
                                    text = formatSpeedRate(curRate),
                                    color = SubJumpColors.Accent,
                                    fontSize = 17.sp,
                                    fontWeight = FontWeight.Bold,
                                    style = TabularNumTextStyle,
                                )
                            }
                        }
                        Text(
                            text = nextRate?.let(::formatSpeedRate) ?: "—",
                            color = SubJumpColors.TextMuted.copy(alpha = 0.55f),
                            fontSize = 12.sp,
                            style = TabularNumTextStyle,
                            modifier = Modifier.height(22.dp),
                        )
                        Text(
                            text = "上下滑动调节",
                            color = SubJumpColors.TextDim,
                            fontSize = 9.5.sp,
                        )
                    }
                }
            }
        }

        // Full Apple Alarm-style 3D Cylindrical Snapping Wheel Popover on tap
        if (expanded) {
            val popupOffsetYPx = with(density) { (-278).dp.roundToPx() }
            Popup(
                alignment = Alignment.TopCenter,
                offset = IntOffset(0, popupOffsetYPx),
                onDismissRequest = { onExpandChange(false) },
                properties = PopupProperties(focusable = true),
            ) {
                AppleAlarmSpeedWheelPopover(
                    currentRate = currentRate,
                    onSelectSpeed = onSelectSpeed,
                    onDismiss = { onExpandChange(false) },
                )
            }
        }
    }
}

@Composable
private fun AppleAlarmSpeedWheelPopover(
    currentRate: Float,
    onSelectSpeed: (Float) -> Unit,
    onDismiss: () -> Unit,
) {
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val initialIdx = remember { nearestSpeedIndex(currentRate) }
    val listState = rememberLazyListState(initialFirstVisibleItemIndex = initialIdx)
    val snapBehavior = rememberSnapFlingBehavior(lazyListState = listState)
    val latestOnSelect by rememberUpdatedState(onSelectSpeed)

    val itemHeight = 38.dp
    val wheelHeight = itemHeight * 5
    val centerPadding = itemHeight * 2

    val centeredIndex by remember {
        derivedStateOf {
            val layout = listState.layoutInfo
            val visible = layout.visibleItemsInfo
            if (visible.isEmpty()) initialIdx
            else {
                val viewportCenter = (layout.viewportStartOffset + layout.viewportEndOffset) / 2
                visible.minByOrNull { abs((it.offset + it.size / 2) - viewportCenter) }?.index ?: initialIdx
            }
        }
    }

    // Fire Apple-style wheel detent haptic & live speed update on every notch crossing!
    LaunchedEffect(listState) {
        var lastNotified = initialIdx
        snapshotFlow { centeredIndex }
            .distinctUntilChanged()
            .collect { idx ->
                if (idx != lastNotified && idx in SPEED_OPTIONS.indices) {
                    lastNotified = idx
                    SubJumpHaptics.wheelDetent(view)
                    latestOnSelect(SPEED_OPTIONS[idx])
                }
            }
    }

    val popoverBg = SubJumpColors.PopoverSurface

    Surface(
        shape = RoundedCornerShape(18.dp),
        color = popoverBg,
        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
        shadowElevation = 22.dp,
        modifier = Modifier.width(136.dp),
    ) {
        Column(
            modifier = Modifier.padding(top = 9.dp, bottom = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                text = "倍速 · 上下滑动",
                color = SubJumpColors.TextMuted,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.Medium,
            )

            Spacer(modifier = Modifier.height(6.dp))

            // 3D Cylindrical Wheel Drum
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(wheelHeight),
                contentAlignment = Alignment.Center,
            ) {
                // Apple Alarm center selection lens bar
                Box(
                    modifier = Modifier
                        .padding(horizontal = 10.dp)
                        .fillMaxWidth()
                        .height(itemHeight)
                        .clip(RoundedCornerShape(10.dp))
                        .background(SubJumpColors.AccentSoft)
                        .border(1.dp, SubJumpColors.AccentBorder, RoundedCornerShape(10.dp)),
                )

                LazyColumn(
                    state = listState,
                    flingBehavior = snapBehavior,
                    contentPadding = PaddingValues(vertical = centerPadding),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxSize(),
                ) {
                    itemsIndexed(SPEED_OPTIONS, key = { _, rate -> rate }) { index, speed ->
                        val isCenter = index == centeredIndex
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(itemHeight)
                                .graphicsLayer {
                                    // Pure GPU draw-phase 3D barrel distortion — 0 recompositions during 120Hz spin!
                                    val layout = listState.layoutInfo
                                    val info = layout.visibleItemsInfo.firstOrNull { it.index == index }
                                    val viewportCenter = (layout.viewportStartOffset + layout.viewportEndOffset) * 0.5f
                                    val itemCenter = if (info != null) info.offset + info.size * 0.5f else viewportCenter
                                    val itemPx = with(density) { itemHeight.toPx() }.coerceAtLeast(1f)
                                    val norm = ((itemCenter - viewportCenter) / itemPx).coerceIn(-2.5f, 2.5f)
                                    val absNorm = abs(norm)
                                    rotationX = (-norm * 24f).coerceIn(-58f, 58f)
                                    cameraDistance = 12f * density.density
                                    val s = (1.06f - absNorm * 0.13f).coerceIn(0.76f, 1.06f)
                                    scaleX = s
                                    scaleY = s
                                    alpha = (1f - absNorm * 0.34f).coerceIn(0.22f, 1f)
                                }
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    if (isCenter) {
                                        SubJumpHaptics.playImpact(view)
                                        onDismiss()
                                    } else {
                                        scope.launch { listState.animateScrollToItem(index) }
                                    }
                                },
                        ) {
                            Text(
                                text = formatSpeedRate(speed),
                                color = if (isCenter) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                fontSize = if (isCenter) 17.5.sp else 14.5.sp,
                                fontWeight = if (isCenter) FontWeight.Bold else FontWeight.Medium,
                                style = TabularNumTextStyle,
                            )
                        }
                    }
                }

                // Top & bottom cylindrical depth fade masks
                Box(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .fillMaxWidth()
                        .height(44.dp)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(popoverBg, popoverBg.copy(alpha = 0f)),
                            ),
                        ),
                )
                Box(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .fillMaxWidth()
                        .height(44.dp)
                        .background(
                            Brush.verticalGradient(
                                colors = listOf(popoverBg.copy(alpha = 0f), popoverBg),
                            ),
                        ),
                )
            }

            Spacer(modifier = Modifier.height(6.dp))
            HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)
            Spacer(modifier = Modifier.height(6.dp))

            // Quick 1.0x reset pill
            val isDefaultSpeed = abs(SPEED_OPTIONS.getOrElse(centeredIndex) { 1.0f } - 1.0f) < 0.01f
            Surface(
                shape = CircleShape,
                color = if (isDefaultSpeed) SubJumpColors.SurfaceElevated else SubJumpColors.AccentSoft,
                border = BorderStroke(1.dp, if (isDefaultSpeed) SubJumpColors.Border else SubJumpColors.AccentBorder),
                modifier = Modifier
                    .clickable {
                        val defIdx = nearestSpeedIndex(1.0f)
                        SubJumpHaptics.playImpact(view)
                        onSelectSpeed(1.0f)
                        scope.launch { listState.animateScrollToItem(defIdx) }
                    },
            ) {
                Text(
                    text = if (isDefaultSpeed) "标准 1.0x" else "复位 1.0x",
                    color = if (isDefaultSpeed) SubJumpColors.TextMuted else SubJumpColors.Accent,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    style = TabularNumTextStyle,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                )
            }
        }
    }
}

/**
 * Sleek interactive 120Hz timeline scrubber along the top edge of ControlDock.
 * Supports tap-to-seek and horizontal scrub dragging with live timestamp bubble.
 */
@Composable
private fun InteractiveTimelineScrubber(
    timeFlow: StateFlow<Double>,
    duration: Double,
    onSeekToSeconds: (Double) -> Unit,
) {
    val currentTime by timeFlow.collectAsState()
    val view = LocalView.current
    val density = LocalDensity.current

    var barWidthPx by remember { mutableFloatStateOf(1f) }
    var scrubbing by remember { mutableStateOf(false) }
    var scrubFraction by remember { mutableFloatStateOf(0f) }

    val latestDuration by rememberUpdatedState(duration)
    val latestOnSeek by rememberUpdatedState(onSeekToSeconds)

    val rawFraction = if (duration > 0.5) {
        (currentTime / duration).toFloat().coerceIn(0f, 1f)
    } else 0f

    val displayFraction = if (scrubbing) scrubFraction else rawFraction
    val animatedTrackHeight by animateDpAsState(
        targetValue = if (scrubbing) 6.dp else 2.5.dp,
        animationSpec = spring(dampingRatio = 0.72f, stiffness = 460f),
        label = "scrub_track_h",
    )

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(14.dp)
            .onSizeChanged { barWidthPx = it.width.toFloat().coerceAtLeast(1f) }
            .pointerInput(duration > 0.5) {
                if (latestDuration <= 0.5) return@pointerInput
                detectTapGestures { offset ->
                    val frac = (offset.x / barWidthPx).coerceIn(0f, 1f)
                    SubJumpHaptics.tick(view)
                    latestOnSeek(latestDuration * frac)
                }
            }
            .pointerInput(duration > 0.5) {
                if (latestDuration <= 0.5) return@pointerInput
                var lastBucket = -1
                detectHorizontalDragGestures(
                    onDragStart = { startOffset ->
                        scrubbing = true
                        scrubFraction = (startOffset.x / barWidthPx).coerceIn(0f, 1f)
                        lastBucket = (scrubFraction * 40f).toInt()
                        SubJumpHaptics.tick(view)
                    },
                    onDragEnd = {
                        val target = latestDuration * scrubFraction
                        scrubbing = false
                        SubJumpHaptics.playImpact(view)
                        latestOnSeek(target)
                    },
                    onDragCancel = {
                        scrubbing = false
                    },
                    onHorizontalDrag = { change, _ ->
                        change.consume()
                        scrubFraction = (change.position.x / barWidthPx).coerceIn(0f, 1f)
                        val bucket = (scrubFraction * 40f).toInt()
                        if (bucket != lastBucket) {
                            lastBucket = bucket
                            SubJumpHaptics.wheelDetent(view)
                        }
                    },
                )
            },
        contentAlignment = Alignment.TopStart,
    ) {
        // GPU-only track fill (zero Measure/Layout passes on 100ms ticks!)
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(animatedTrackHeight)
                .background(SubJumpColors.Border),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .fillMaxHeight()
                    .graphicsLayer {
                        scaleX = displayFraction
                        transformOrigin = TransformOrigin(0f, 0.5f)
                    }
                    .background(SubJumpStyle.AccentGradient),
            )
        }

        // Playhead thumb dot when scrubbing
        if (scrubbing && duration > 0.5) {
            val thumbSizePx = with(density) { 12.dp.roundToPx() }
            val xPx = (barWidthPx * displayFraction).roundToInt() - thumbSizePx / 2
            Box(
                modifier = Modifier
                    .offset { IntOffset(xPx.coerceIn(0, (barWidthPx - thumbSizePx).roundToInt().coerceAtLeast(0)), 0) }
                    .size(12.dp)
                    .clip(CircleShape)
                    .background(SubJumpColors.Accent)
                    .border(2.dp, SubJumpColors.Surface, CircleShape),
            )
        }

        // Floating scrub time tooltip pill rendered in a Popup window above SurfaceView (never clipped/occluded)
        if (scrubbing && duration > 0.5) {
            val pillWidthPx = with(density) { 128.dp.toPx() }
            val pillX = (barWidthPx * displayFraction - pillWidthPx * 0.5f)
                .coerceIn(8f, (barWidthPx - pillWidthPx - 8f).coerceAtLeast(8f))
                .roundToInt()
            val pillOffsetY = with(density) { (-42).dp.roundToPx() }
            Popup(
                alignment = Alignment.TopStart,
                offset = IntOffset(pillX, pillOffsetY),
                properties = PopupProperties(focusable = false, clippingEnabled = false),
            ) {
                Surface(
                    shape = CircleShape,
                    color = SubJumpColors.PopoverSurface,
                    border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    shadowElevation = 14.dp,
                ) {
                    Text(
                        text = "${formatTimestamp(duration * scrubFraction)} / ${formatTimestamp(duration)}",
                        color = SubJumpColors.TextPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = TabularNumTextStyle,
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun PlaybackClockPill(
    timeFlow: StateFlow<Double>,
    duration: Double,
    compact: Boolean = false,
) {
    val clock = timeFlow.collectAsState()
    val second by remember(clock) { derivedStateOf { clock.value.toInt() } }
    val elapsed = formatTimestamp(second.toDouble())
    Surface(
        shape = RoundedCornerShape(9.dp),
        color = SubJumpColors.Canvas,
        border = BorderStroke(1.dp, SubJumpColors.Border.copy(alpha = 0.7f)),
    ) {
        Text(
            text = if (compact) elapsed else "$elapsed / ${formatTimestamp(duration)}",
            maxLines = 1,
            softWrap = false,
            textAlign = TextAlign.Center,
            color = SubJumpColors.TextSecondary,
            fontSize = if (compact) 11.sp else 11.5.sp,
            fontWeight = FontWeight.Medium,
            style = TabularNumTextStyle,
            modifier = Modifier
                .width(if (compact) 58.dp else 106.dp)
                .padding(horizontal = 6.dp, vertical = 6.dp),
        )
    }
}

@Composable
private fun SpringPlayPauseButton(
    paused: Boolean,
    onClick: () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val pulseProgress = remember { Animatable(1f) }
    val recoilKick = remember { Animatable(0f) }

    val pressScaleState = animateFloatAsState(
        targetValue = if (pressed) {
            if (SubJumpMotion.isRich) 0.90f else SubJumpMotion.DefaultPressedScale
        } else 1f,
        animationSpec = SubJumpMotion.JuicyHero,
        label = "play_press_scale",
    )
    val accentColor = SubJumpColors.Accent

    Box(contentAlignment = Alignment.Center) {
        // Tactile shockwave ring (0% idle GPU; pulses crisply on every Play/Pause press)
        if (!SubJumpMotion.isMinimal) {
            Canvas(
                modifier = Modifier
                    .width(96.dp)
                    .height(48.dp),
            ) {
                val p = pulseProgress.value
                if (p <= 0.001f || p >= 0.999f) return@Canvas
                val alpha = (1f - p) * 0.45f
                val expand = p * 12.dp.toPx()
                drawRoundRect(
                    color = accentColor.copy(alpha = alpha),
                    topLeft = Offset(-expand * 0.5f, -expand * 0.5f),
                    size = androidx.compose.ui.geometry.Size(size.width + expand, size.height + expand),
                    cornerRadius = androidx.compose.ui.geometry.CornerRadius(size.height, size.height),
                    style = Stroke(width = (2.2.dp.toPx() * (1f - p)).coerceAtLeast(0.5f)),
                )
            }
        }

        Surface(
            shape = CircleShape,
            color = SubJumpColors.Accent,
            shadowElevation = if (pressed) 2.dp else 6.dp,
            modifier = Modifier
                .width(88.dp)
                .graphicsLayer {
                    val s = pressScaleState.value * (1f + recoilKick.value * 0.055f)
                    scaleX = s
                    scaleY = s
                }
                .clickable(
                    interactionSource = interactionSource,
                    indication = null,
                    onClick = {
                        SubJumpHaptics.playImpact(view)
                        if (!SubJumpMotion.isMinimal) {
                            scope.launch {
                                launch {
                                    pulseProgress.snapTo(0f)
                                    pulseProgress.animateTo(1f, tween(340, easing = FastOutSlowInEasing))
                                }
                                launch {
                                    recoilKick.snapTo(1f)
                                    recoilKick.animateTo(0f, SubJumpMotion.JuicyHero)
                                }
                            }
                        }
                        onClick()
                    },
                ),
        ) {
            AnimatedContent(
                targetState = paused,
                transitionSpec = {
                    (fadeIn(tween(120)) + scaleIn(initialScale = 0.78f, animationSpec = SubJumpMotion.SnappyPop))
                        .togetherWith(fadeOut(tween(90)) + scaleOut(targetScale = 0.84f))
                },
                label = "play_pause_morph",
            ) { isPaused ->
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp, Alignment.CenterHorizontally),
                ) {
                    Icon(
                        imageVector = if (isPaused) SubJumpIcons.Play else SubJumpIcons.Pause,
                        contentDescription = if (isPaused) "播放" else "暂停",
                        tint = SubJumpColors.AccentOn,
                        modifier = Modifier.size(16.5.dp),
                    )
                    Text(
                        text = if (isPaused) "播放" else "暂停",
                        color = SubJumpColors.AccentOn,
                        fontSize = 13.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }
}

@Composable
private fun DockButton(
    icon: ImageVector,
    label: String,
    active: Boolean = false,
    badge: String? = null,
    compactIconOnly: Boolean = false,
    fixedWidth: Dp? = null,
    kick: DockIconKick = DockIconKick.NONE,
    strongHaptic: Boolean = false,
    onClick: () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val iconAnim = remember { Animatable(0f) }

    val pressScaleState = animateFloatAsState(
        targetValue = if (pressed) SubJumpMotion.DefaultPressedScale else 1f,
        animationSpec = SubJumpMotion.BouncyPress,
        label = "dock_scale",
    )
    val bg = if (active) SubJumpColors.AccentSoft else Color.Transparent
    val borderColor = if (active) SubJumpColors.AccentBorder.copy(alpha = 0.7f) else Color.Transparent
    val fg = if (active) SubJumpColors.TextPrimary else SubJumpColors.TextSecondary
    val iconTint = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary

    val sizeMod = if (fixedWidth != null && !compactIconOnly && badge == null) {
        Modifier.width(fixedWidth)
    } else {
        Modifier
    }

    Box(
        modifier = Modifier.graphicsLayer {
            val s = pressScaleState.value
            scaleX = s
            scaleY = s
        }
    ) {
        Surface(
            shape = RoundedCornerShape(10.dp),
            color = bg,
            border = BorderStroke(1.dp, borderColor),
            modifier = sizeMod.clickable(
                interactionSource = interactionSource,
                indication = null,
                onClick = {
                    if (strongHaptic) SubJumpHaptics.playImpact(view) else SubJumpHaptics.tick(view)
                    if (kick != DockIconKick.NONE && !SubJumpMotion.isMinimal) {
                        scope.launch {
                            when (kick) {
                                DockIconKick.NUDGE_LEFT -> {
                                    iconAnim.snapTo(-1f)
                                    iconAnim.animateTo(0f, SubJumpMotion.SnappyPop)
                                }
                                DockIconKick.NUDGE_RIGHT -> {
                                    iconAnim.snapTo(1f)
                                    iconAnim.animateTo(0f, SubJumpMotion.SnappyPop)
                                }
                                DockIconKick.SPIN_CCW -> {
                                    iconAnim.snapTo(0f)
                                    iconAnim.animateTo(-360f, SubJumpMotion.JuicyHero)
                                    iconAnim.snapTo(0f)
                                }
                                DockIconKick.SPIN_HALF -> {
                                    iconAnim.snapTo(0f)
                                    iconAnim.animateTo(180f, SubJumpMotion.SnappyPop)
                                    iconAnim.snapTo(0f)
                                }
                                DockIconKick.POP -> {
                                    iconAnim.snapTo(1f)
                                    iconAnim.animateTo(0f, SubJumpMotion.SnappyPop)
                                }
                                DockIconKick.NONE -> Unit
                            }
                        }
                    }
                    onClick()
                },
            ),
        ) {
            Row(
                modifier = if (fixedWidth != null && !compactIconOnly && badge == null) {
                    Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 4.dp, vertical = 7.dp)
                } else {
                    Modifier.padding(horizontal = if (compactIconOnly) 8.5.dp else 7.5.dp, vertical = 7.dp)
                },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = label,
                    tint = iconTint,
                    modifier = Modifier
                        .size(15.5.dp)
                        .graphicsLayer {
                            val v = iconAnim.value
                            when (kick) {
                                DockIconKick.NUDGE_LEFT, DockIconKick.NUDGE_RIGHT -> {
                                    translationX = v * 4.8.dp.toPx()
                                }
                                DockIconKick.SPIN_CCW, DockIconKick.SPIN_HALF -> {
                                    rotationZ = v
                                }
                                DockIconKick.POP -> {
                                    val s = 1f + v * 0.25f
                                    scaleX = s
                                    scaleY = s
                                }
                                DockIconKick.NONE -> Unit
                            }
                        },
                )
                if (!compactIconOnly) {
                    Text(
                        text = label,
                        color = fg,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
                if (badge != null) {
                    Surface(
                        shape = CircleShape,
                        color = SubJumpColors.Accent,
                    ) {
                        Text(
                            text = badge,
                            color = SubJumpColors.AccentOn,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            style = TabularNumTextStyle,
                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 0.5.dp),
                        )
                    }
                }
            }
        }
    }
}
