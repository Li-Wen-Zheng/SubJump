package com.subjump.tablet.ui.components

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupProperties
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import kotlin.math.abs
import kotlin.math.hypot
import kotlin.math.roundToInt

private val SPLIT_HANDLE_THICKNESS = 22.dp

/**
 * Real-time live split-pane divider handle supporting BOTH landscape (horizontal drag)
 * and portrait (vertical drag) resizing, plus double-tap to reset to default ratio.
 *
 * Uses single-pointer `localToWindow(change.position)` against the stage's window bounds so
 * even while the handle ITSELF moves live with `Modifier.weight(activeRatio)`, it stays 1:1
 * glued to the user's fingertip with zero oscillation, zero detached overlay line, and
 * quantized updates (`>= 0.004f`) + single persistence commit on release for low CPU/GPU cost.
 */
@Composable
fun SplitDragHandle(
    isLandscape: Boolean,
    currentRatio: Float,
    minRatio: Float,
    maxRatio: Float,
    stageOriginInWindowPx: Float,
    containerSpanPx: Float,
    invertHorizontal: Boolean = false,
    onPreviewRatioChange: (Float?) -> Unit,
    onCommitRatio: (Float) -> Unit,
    onResetRatio: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val view = LocalView.current
    val density = LocalDensity.current
    val handleThickPx = with(density) { SPLIT_HANDLE_THICKNESS.toPx() }
    val dragThresholdPx = with(density) { 4.dp.toPx() }

    var dragging by remember { mutableStateOf(false) }
    var liveRatioBadge by remember { mutableStateOf<Float?>(null) }
    var lastTapTimeMs by remember { mutableLongStateOf(0L) }
    val handleCoordsRef = remember { arrayOfNulls<LayoutCoordinates>(1) }

    val latestCurrentRatio by rememberUpdatedState(currentRatio)
    val latestStageOriginPx by rememberUpdatedState(stageOriginInWindowPx)
    val latestSpanPx by rememberUpdatedState(containerSpanPx)
    val latestInvert by rememberUpdatedState(invertHorizontal)
    val latestOnPreview by rememberUpdatedState(onPreviewRatioChange)
    val latestOnCommit by rememberUpdatedState(onCommitRatio)
    val latestOnReset by rememberUpdatedState(onResetRatio)

    val sizeModifier = if (isLandscape) {
        Modifier
            .width(SPLIT_HANDLE_THICKNESS)
            .fillMaxHeight()
    } else {
        Modifier
            .fillMaxWidth()
            .height(SPLIT_HANDLE_THICKNESS)
    }

    val gestureModifier = sizeModifier
        .onGloballyPositioned { coords -> handleCoordsRef[0] = coords }
        .pointerInput(isLandscape, minRatio, maxRatio) {
            awaitEachGesture {
                val down = awaitFirstDown(requireUnconsumed = false)
                down.consume()
                val pointerId = down.id
                val startCoords = handleCoordsRef[0]
                val downWindow = if (startCoords != null && startCoords.isAttached) {
                    startCoords.localToWindow(down.position)
                } else {
                    down.position
                }

                var activeDrag = false
                var committedRatio = latestCurrentRatio.coerceIn(minRatio, maxRatio)
                var lastEmitted = committedRatio
                var snapped: Float? = null

                val finishedNormally = drag(pointerId) { change ->
                    val coords = handleCoordsRef[0]
                    if (coords == null || !coords.isAttached) return@drag
                    val curWindow = coords.localToWindow(change.position)
                    if (!activeDrag) {
                        val dist = hypot(curWindow.x - downWindow.x, curWindow.y - downWindow.y)
                        if (dist >= dragThresholdPx) {
                            activeDrag = true
                            dragging = true
                            SubJumpHaptics.tick(view)
                        }
                    }
                    if (activeDrag) {
                        change.consume()
                        val usableSpan = (latestSpanPx - handleThickPx).coerceAtLeast(300f)
                        val fingerAxis = if (isLandscape) curWindow.x else curWindow.y
                        val posInStage = fingerAxis - latestStageOriginPx - handleThickPx * 0.5f
                        val raw = if (isLandscape && latestInvert) {
                            (usableSpan - posInStage) / usableSpan
                        } else {
                            posInStage / usableSpan
                        }
                        val anchor = snapped?.takeIf { abs(raw - it) < 0.021f }
                            ?: listOf(1f / 3, 0.4f, 0.5f, 0.6f, 2f / 3).firstOrNull {
                                it in minRatio..maxRatio && abs(raw - it) < 0.012f
                            }
                        if (anchor != null && snapped != anchor) SubJumpHaptics.tick(view)
                        snapped = anchor
                        val next = anchor ?: raw.coerceIn(minRatio, maxRatio)
                        committedRatio = next
                        // Quantize live layout updates to ~4px steps so SurfaceView resizing stays light & silky
                        if (abs(next - lastEmitted) >= 0.004f || next == minRatio || next == maxRatio) {
                            lastEmitted = next
                            liveRatioBadge = next
                            latestOnPreview(next)
                        }
                    }
                }

                if (activeDrag) {
                    dragging = false
                    liveRatioBadge = null
                    latestOnPreview(null)
                    if (finishedNormally) {
                        SubJumpHaptics.tick(view)
                        latestOnCommit(committedRatio)
                    }
                } else if (finishedNormally) {
                    val now = System.currentTimeMillis()
                    if (now - lastTapTimeMs <= 300L) {
                        lastTapTimeMs = 0L
                        SubJumpHaptics.playImpact(view)
                        latestOnReset()
                    } else {
                        lastTapTimeMs = now
                    }
                }
            }
        }

    val lineColor by animateColorAsState(
        targetValue = if (dragging) SubJumpColors.Accent else SubJumpColors.Border,
        animationSpec = SubJumpMotion.ColorSpring,
        label = "split_line_c",
    )
    val gripColor by animateColorAsState(
        targetValue = if (dragging) SubJumpColors.Accent else SubJumpColors.BorderStrong,
        animationSpec = SubJumpMotion.ColorSpring,
        label = "split_grip_c",
    )
    val gripThick by animateDpAsState(
        targetValue = if (dragging) 4.5.dp else 3.dp,
        animationSpec = SubJumpMotion.SlidePillDp,
        label = "split_grip_t",
    )
    val gripSpan by animateDpAsState(
        targetValue = if (isLandscape) (if (dragging) 56.dp else 32.dp) else (if (dragging) 64.dp else 38.dp),
        animationSpec = SubJumpMotion.SlidePillDp,
        label = "split_grip_span",
    )

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .background(SubJumpColors.Surface)
            .then(gestureModifier),
    ) {
        if (isLandscape) {
            Box(
                modifier = Modifier
                    .width(1.dp)
                    .fillMaxHeight()
                    .background(lineColor),
            )
            Box(
                modifier = Modifier
                    .width(gripThick)
                    .height(gripSpan)
                    .clip(CircleShape)
                    .background(gripColor),
            )
        } else {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(1.dp)
                    .background(lineColor),
            )
            Box(
                modifier = Modifier
                    .width(gripSpan)
                    .height(gripThick)
                    .clip(CircleShape)
                    .background(gripColor),
            )
        }

        // Lightweight floating ratio pill anchored right to the moving handle (above SurfaceView, zero scrim cost)
        val badgeRatio = liveRatioBadge
        if (dragging && badgeRatio != null) {
            val videoPct = (badgeRatio * 100f).roundToInt()
            val subPct = 100 - videoPct
            val labelText = when {
                isLandscape && invertHorizontal -> "字幕 $subPct% · 视频 $videoPct%"
                isLandscape -> "视频 $videoPct% · 字幕 $subPct%"
                else -> "视频 $videoPct% / 字幕 $subPct%"
            }
            val popupOffset = if (isLandscape) {
                IntOffset(0, with(density) { (-34).dp.roundToPx() })
            } else {
                IntOffset(0, with(density) { (-36).dp.roundToPx() })
            }
            Popup(
                alignment = Alignment.Center,
                offset = popupOffset,
                properties = PopupProperties(focusable = false, clippingEnabled = false),
            ) {
                Surface(
                    shape = CircleShape,
                    color = SubJumpColors.PopoverSurface,
                    border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    shadowElevation = 12.dp,
                ) {
                    Text(
                        text = labelText,
                        color = SubJumpColors.TextPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = TabularNumTextStyle,
                        maxLines = 1,
                        softWrap = false,
                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 5.dp),
                    )
                }
            }
        }
    }
}
