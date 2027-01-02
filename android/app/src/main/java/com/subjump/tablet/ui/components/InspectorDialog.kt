package com.subjump.tablet.ui.components

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.res.Configuration
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import com.subjump.tablet.data.AiMarkdownTerms
import com.subjump.tablet.data.SettingsStore
import com.subjump.tablet.model.AiExplainMode
import com.subjump.tablet.model.SubtitleCue
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.formatTimestamp
import com.subjump.tablet.ui.theme.BouncySurface
import com.subjump.tablet.ui.theme.CelebrationBurstOverlay
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.SubJumpSegmentedControl
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import com.subjump.tablet.viewmodel.InspectorState
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

private val DASHED_DIVIDER_EFFECT = PathEffect.dashPathEffect(floatArrayOf(6f, 5f), 0f)
private val INLINE_MD_TOKEN_RE = Regex("\\*\\*(.+?)\\*\\*|`([^`]+)`")
private val BULLET_LINE_RE = Regex("^(\\s*)[-*•]\\s+(.*)$")
private val HEADING_LINE_RE = Regex("^(#{1,4})\\s+(.*)$")

private fun Float.scaledSp(scale: Float): TextUnit = (this * scale).sp
private fun Int.scaledSp(scale: Float): TextUnit = (this.toFloat() * scale).sp

@Composable
fun InspectorDialog(
    origin: androidx.compose.ui.geometry.Offset,
    showing: Boolean,
    state: InspectorState,
    cueTranslation: String?,
    isCueLooping: Boolean,
    anchorLeft: Boolean,
    fontScale: Float,
    savedWidthDp: Float,
    savedHeightDp: Float,
    savedPosXFrac: Float,
    savedPosYFrac: Float,
    onChangeFontScale: (Float) -> Unit,
    onCommitGeometry: (widthDp: Float, heightDp: Float, posXFrac: Float, posYFrac: Float) -> Unit,
    onResetGeometry: () -> Unit,
    onDismiss: () -> Unit,
    onGoBack: () -> Unit,
    onSpeak: (String) -> Unit,
    onSelectCategory: (VocabCategory) -> Unit,
    onSwitchFallback: () -> Unit,
    onAskAiForLookup: (forceRegenerate: Boolean) -> Unit,
    onSaveLookup: () -> Unit,
    onSwitchExplainMode: (AiExplainMode) -> Unit,
    onRegenerateExplain: () -> Unit,
    onLookupTermFromAi: (term: String, cue: SubtitleCue?) -> Unit,
    onSaveTermFromAi: (term: String, gloss: String, cue: SubtitleCue?) -> Unit,
    onToggleLoopCue: (SubtitleCue) -> Unit,
    onOpenSettings: () -> Unit,
) {
    var entered by remember { mutableStateOf(false) }
    val anchor = remember { origin }
    LaunchedEffect(showing) { entered = showing }
    val density = LocalDensity.current
    val config = LocalConfiguration.current
    val view = LocalView.current
    val scope = rememberCoroutineScope()
    val isLandscape = config.orientation == Configuration.ORIENTATION_LANDSCAPE

    val enterProgressState = animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(if (showing) 240 else 155),
        label = "inspector_enter_p",
    )
    val alphaState = animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = tween(if (showing) 160 else 135),
        label = "inspector_alpha",
    )


    val defaultWidthDp = when {
        !isLandscape -> 420f
        state is InspectorState.WordLookup -> if (state.aiOpen) 402f else 356f
        else -> 432f
    }

    var customWidthDp by remember { mutableFloatStateOf(savedWidthDp) }
    var customHeightDp by remember { mutableFloatStateOf(savedHeightDp) }
    var dragging by remember { mutableStateOf(false) }
    var resizing by remember { mutableStateOf(false) }
    var measuredWidthPx by remember { mutableFloatStateOf(0f) }
    var measuredHeightPx by remember { mutableFloatStateOf(0f) }
    var positionedOnce by remember { mutableStateOf(false) }

    val offsetX = remember { Animatable(0f) }
    val offsetY = remember { Animatable(0f) }

    // Sync external resets (e.g. from Settings)
    LaunchedEffect(savedWidthDp, savedHeightDp) {
        if (!resizing) {
            customWidthDp = savedWidthDp
            customHeightDp = savedHeightDp
        }
    }

    val hasCustomGeometry = customWidthDp > 0f || customHeightDp > 0f || savedPosXFrac >= 0f || savedPosYFrac >= 0f

    val liftScaleState = animateFloatAsState(
        targetValue = when {
            dragging -> 1.012f
            resizing -> 1.005f
            else -> 1f
        },
        animationSpec = SubJumpMotion.SnappyPop,
        label = "inspector_lift_scale",
    )
    val activeBorderColor by animateColorAsState(
        targetValue = if (dragging || resizing) SubJumpColors.Accent else SubJumpColors.BorderStrong,
        animationSpec = SubJumpMotion.ColorSpring,
        label = "inspector_border_color",
    )

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        val padStart = if (isLandscape) 14.dp else 12.dp
        val padEnd = if (isLandscape) 14.dp else 12.dp
        val padTop = if (isLandscape) 16.dp else 28.dp
        val padBottom = if (isLandscape) 72.dp else 16.dp

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .drawBehind {
                    drawRect(Color.Black.copy(alpha = 0.24f * alphaState.value))
                }
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = onDismiss,
                )
                .padding(start = padStart, end = padEnd, top = padTop, bottom = padBottom),
        ) {
            val containerW = maxWidth
            val containerH = maxHeight
            val containerWPx = with(density) { containerW.toPx() }
            val containerHPx = with(density) { containerH.toPx() }

            val maxAllowedW = containerW.value.coerceAtLeast(SettingsStore.INSPECTOR_WIDTH_MIN_DP)
            val maxAllowedH = containerH.value.coerceAtLeast(SettingsStore.INSPECTOR_HEIGHT_MIN_DP)

            val targetWidthDp = if (customWidthDp > 0f) {
                customWidthDp.coerceIn(SettingsStore.INSPECTOR_WIDTH_MIN_DP, maxAllowedW)
            } else {
                defaultWidthDp.coerceAtMost(maxAllowedW)
            }
            val animatedWidth by animateDpAsState(
                targetValue = targetWidthDp.dp,
                animationSpec = if (resizing) tween(0) else SubJumpMotion.SlidePillDp,
                label = "inspector_width",
            )
            val resolvedHeightModifier = if (customHeightDp > 0f) {
                Modifier.height(customHeightDp.coerceIn(SettingsStore.INSPECTOR_HEIGHT_MIN_DP, maxAllowedH).dp)
            } else {
                Modifier.heightIn(max = minOf(maxAllowedH, if (isLandscape) 610f else 540f).dp)
            }

            fun defaultOffsetFor(wPx: Float, hPx: Float): Pair<Float, Float> {
                val maxX = (containerWPx - wPx).coerceAtLeast(0f)
                val maxY = (containerHPx - hPx).coerceAtLeast(0f)
                val x = when {
                    !isLandscape -> maxX * 0.5f
                    anchorLeft -> 0f
                    else -> maxX
                }
                val y = if (isLandscape) maxY * 0.5f else maxY
                return x to y
            }

            fun commitCurrentGeometry(finalX: Float, finalY: Float, finalW: Float, finalH: Float) {
                val panelWPx = with(density) { (if (finalW > 0f) finalW else targetWidthDp).dp.toPx() }
                val panelHPx = if (finalH > 0f) with(density) { finalH.dp.toPx() } else measuredHeightPx.coerceAtLeast(320f)
                val maxX = (containerWPx - panelWPx).coerceAtLeast(1f)
                val maxY = (containerHPx - panelHPx).coerceAtLeast(1f)
                val xFrac = (finalX / maxX).coerceIn(0f, 1f)
                val yFrac = (finalY / maxY).coerceIn(0f, 1f)
                onCommitGeometry(finalW, finalH, xFrac, yFrac)
            }

            fun resetToDefaultAnimated() {
                view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                customWidthDp = 0f
                customHeightDp = 0f
                onResetGeometry()
                val defWPx = with(density) { defaultWidthDp.coerceAtMost(maxAllowedW).dp.toPx() }
                val estHPx = measuredHeightPx.takeIf { it > 0f } ?: with(density) { 420.dp.toPx() }
                val (tx, ty) = defaultOffsetFor(defWPx, estHPx)
                scope.launch {
                    launch { offsetX.animateTo(tx, SubJumpMotion.WindowSnap) }
                    launch { offsetY.animateTo(ty, SubJumpMotion.WindowSnap) }
                }
            }

            // Initialize or re-clamp offset once real panel dimensions are measured
            LaunchedEffect(measuredWidthPx, measuredHeightPx, containerWPx, containerHPx, isLandscape, anchorLeft) {
                if (measuredWidthPx <= 0f || measuredHeightPx <= 0f || dragging || resizing) return@LaunchedEffect
                val maxX = (containerWPx - measuredWidthPx).coerceAtLeast(0f)
                val maxY = (containerHPx - measuredHeightPx).coerceAtLeast(0f)
                if (!positionedOnce) {
                    val (initX, initY) = if (savedPosXFrac >= 0f && savedPosYFrac >= 0f) {
                        (savedPosXFrac * maxX).coerceIn(0f, maxX) to (savedPosYFrac * maxY).coerceIn(0f, maxY)
                    } else {
                        defaultOffsetFor(measuredWidthPx, measuredHeightPx)
                    }
                    offsetX.snapTo(initX)
                    offsetY.snapTo(initY)
                    positionedOnce = true
                } else {
                    val clampedX = offsetX.value.coerceIn(0f, maxX)
                    val clampedY = offsetY.value.coerceIn(0f, maxY)
                    if (clampedX != offsetX.value) offsetX.snapTo(clampedX)
                    if (clampedY != offsetY.value) offsetY.snapTo(clampedY)
                }
            }

            val latestContainerWPx by rememberUpdatedState(containerWPx)
            val latestContainerHPx by rememberUpdatedState(containerHPx)
            val latestMaxAllowedW by rememberUpdatedState(maxAllowedW)
            val latestMaxAllowedH by rememberUpdatedState(maxAllowedH)
            val latestTargetWidthDp by rememberUpdatedState(targetWidthDp)

            // Drag modifier attached to the top grabber + header strip (direct 120Hz tracking + Fluid velocity throw)
            val headerDragModifier = Modifier
                .pointerInput(Unit) {
                    val velocityTracker = VelocityTracker()
                    var totalDragX = 0f
                    var totalDragY = 0f
                    detectDragGestures(
                        onDragStart = {
                            dragging = true
                            totalDragX = 0f
                            totalDragY = 0f
                            velocityTracker.resetTracking()
                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                        },
                        onDragEnd = {
                            dragging = false
                            val vel = velocityTracker.calculateVelocity()
                            val maxX = (latestContainerWPx - measuredWidthPx).coerceAtLeast(0f)
                            val maxY = (latestContainerHPx - measuredHeightPx).coerceAtLeast(0f)
                            val throwFactor = if (SubJumpMotion.isRich) 0.10f else if (SubJumpMotion.isMinimal) 0f else 0.04f
                            val targetX = (offsetX.value + vel.x * throwFactor).coerceIn(0f, maxX)
                            val targetY = (offsetY.value + vel.y * throwFactor).coerceIn(0f, maxY)
                            scope.launch {
                                launch { offsetX.animateTo(targetX, SubJumpMotion.WindowSnap) }
                                launch { offsetY.animateTo(targetY, SubJumpMotion.WindowSnap) }
                            }
                            commitCurrentGeometry(targetX, targetY, customWidthDp, customHeightDp)
                        },
                        onDragCancel = {
                            dragging = false
                            val maxX = (latestContainerWPx - measuredWidthPx).coerceAtLeast(0f)
                            val maxY = (latestContainerHPx - measuredHeightPx).coerceAtLeast(0f)
                            scope.launch {
                                launch { offsetX.animateTo(offsetX.value.coerceIn(0f, maxX), SubJumpMotion.WindowSnap) }
                                launch { offsetY.animateTo(offsetY.value.coerceIn(0f, maxY), SubJumpMotion.WindowSnap) }
                            }
                        },
                        onDrag = { change, dragAmount ->
                            change.consume()
                            totalDragX += dragAmount.x
                            totalDragY += dragAmount.y
                            velocityTracker.addPosition(change.uptimeMillis, Offset(totalDragX, totalDragY))
                            val maxX = (latestContainerWPx - measuredWidthPx).coerceAtLeast(0f)
                            val maxY = (latestContainerHPx - measuredHeightPx).coerceAtLeast(0f)
                            // Soft rubber-banding past edges while finger is down (Fluid Interfaces feel)
                            val rawX = offsetX.value + dragAmount.x
                            val rawY = offsetY.value + dragAmount.y
                            val rubberX = when {
                                rawX < 0f -> rawX * 0.35f
                                rawX > maxX -> maxX + (rawX - maxX) * 0.35f
                                else -> rawX
                            }
                            val rubberY = when {
                                rawY < 0f -> rawY * 0.35f
                                rawY > maxY -> maxY + (rawY - maxY) * 0.35f
                                else -> rawY
                            }
                            scope.launch {
                                offsetX.snapTo(rubberX)
                                offsetY.snapTo(rubberY)
                            }
                        },
                    )
                }
                .pointerInput(Unit) {
                    detectTapGestures(
                        onDoubleTap = { resetToDefaultAnimated() },
                    )
                }

            Box(
                modifier = Modifier
                    .offset {
                        IntOffset(
                            offsetX.value.roundToInt(),
                            offsetY.value.roundToInt(),
                        )
                    }
                    .width(animatedWidth)
                    .then(resolvedHeightModifier)
                    .onSizeChanged { sz ->
                        measuredWidthPx = sz.width.toFloat()
                        measuredHeightPx = sz.height.toFloat()
                    }
                    .graphicsLayer {
                        val ep = enterProgressState.value
                        val baseScale = if (SubJumpMotion.isMinimal) 1f else 0.42f + 0.58f * ep
                        val s = baseScale * liftScaleState.value
                        scaleX = s
                        scaleY = s
                        if (!SubJumpMotion.isMinimal && anchor != androidx.compose.ui.geometry.Offset.Zero) {
                            translationX = (1f - ep) * (anchor.x - offsetX.value - size.width / 2)
                            translationY = (1f - ep) * (anchor.y - offsetY.value - size.height / 2)
                        }
                        alpha = if (positionedOnce) alphaState.value else 0f
                    },
            ) {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .then(if (customHeightDp > 0f) Modifier.fillMaxHeight() else Modifier)
                        .clickable(
                            interactionSource = remember { MutableInteractionSource() },
                            indication = null,
                            onClick = {},
                        ),
                    shape = RoundedCornerShape(18.dp),
                    color = SubJumpColors.Surface,
                    border = BorderStroke(if (dragging || resizing) 1.5.dp else 1.dp, activeBorderColor),
                    shadowElevation = if (dragging) 28.dp else 20.dp,
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .then(if (customHeightDp > 0f) Modifier.fillMaxHeight() else Modifier),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .then(if (customHeightDp > 0f) Modifier.fillMaxHeight() else Modifier),
                        ) {
                            // Sleek centered drag grabber strip (drag to move, double-tap to reset)
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .then(headerDragModifier)
                                    .padding(top = 6.dp, bottom = 2.dp),
                                contentAlignment = Alignment.Center,
                            ) {
                                val pillW by animateDpAsState(
                                    targetValue = if (dragging) 52.dp else 36.dp,
                                    animationSpec = SubJumpMotion.SlidePillDp,
                                    label = "grabber_w",
                                )
                                Box(
                                    modifier = Modifier
                                        .width(pillW)
                                        .height(4.dp)
                                        .clip(CircleShape)
                                        .background(if (dragging) SubJumpColors.Accent else SubJumpColors.BorderStrong),
                                )
                            }

                            AnimatedContent(
                                targetState = state::class,
                                transitionSpec = {
                                    (fadeIn(tween(150)) + scaleIn(initialScale = 0.98f, animationSpec = SubJumpMotion.ModalEnter))
                                        .togetherWith(fadeOut(tween(100)))
                                },
                                label = "inspector_mode_switch",
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .then(if (customHeightDp > 0f) Modifier.weight(1f) else Modifier),
                            ) { _ ->
                                when (state) {
                                    is InspectorState.WordLookup -> WordLookupContent(
                                        state = state,
                                        cueTranslation = cueTranslation,
                                        isCueLooping = isCueLooping,
                                        fontScale = fontScale,
                                        fillHeight = customHeightDp > 0f,
                                        hasCustomGeometry = hasCustomGeometry,
                                        headerDragModifier = headerDragModifier,
                                        onChangeFontScale = onChangeFontScale,
                                        onResetGeometry = { resetToDefaultAnimated() },
                                        onDismiss = onDismiss,
                                        onGoBack = onGoBack,
                                        onSpeak = onSpeak,
                                        onSelectCategory = onSelectCategory,
                                        onSwitchFallback = onSwitchFallback,
                                        onAskAi = onAskAiForLookup,
                                        onSave = onSaveLookup,
                                        onLookupTerm = { term -> onLookupTermFromAi(term, state.cue) },
                                        onSaveTerm = { term, gloss -> onSaveTermFromAi(term, gloss, state.cue) },
                                        onToggleLoopCue = onToggleLoopCue,
                                        onOpenSettings = onOpenSettings,
                                    )

                                    is InspectorState.SentenceExplain -> SentenceExplainContent(
                                        state = state,
                                        cueTranslation = cueTranslation,
                                        fontScale = fontScale,
                                        fillHeight = customHeightDp > 0f,
                                        hasCustomGeometry = hasCustomGeometry,
                                        headerDragModifier = headerDragModifier,
                                        onChangeFontScale = onChangeFontScale,
                                        onResetGeometry = { resetToDefaultAnimated() },
                                        onDismiss = onDismiss,
                                        onSpeak = onSpeak,
                                        onSwitchMode = onSwitchExplainMode,
                                        onRegenerate = onRegenerateExplain,
                                        onLookupTerm = { term -> onLookupTermFromAi(term, state.cue) },
                                        onSaveTerm = { term, gloss -> onSaveTermFromAi(term, gloss, state.cue) },
                                        onOpenSettings = onOpenSettings,
                                    )
                                }
                            }
                        }

                        // Bottom-Right Corner Resize Handle (generous 32dp tablet hit area)
                        Box(
                            contentAlignment = Alignment.BottomEnd,
                            modifier = Modifier
                                .align(Alignment.BottomEnd)
                                .size(32.dp)
                                .pointerInput(Unit) {
                                    detectDragGestures(
                                        onDragStart = {
                                            resizing = true
                                            if (customWidthDp <= 0f) customWidthDp = latestTargetWidthDp
                                            if (customHeightDp <= 0f) {
                                                customHeightDp = with(density) { measuredHeightPx.toDp().value }
                                                    .coerceIn(SettingsStore.INSPECTOR_HEIGHT_MIN_DP, latestMaxAllowedH)
                                            }
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                        },
                                        onDragEnd = {
                                            resizing = false
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                            commitCurrentGeometry(offsetX.value, offsetY.value, customWidthDp, customHeightDp)
                                        },
                                        onDragCancel = { resizing = false },
                                        onDrag = { change, dragAmount ->
                                            change.consume()
                                            val dxDp = with(density) { dragAmount.x.toDp().value }
                                            val dyDp = with(density) { dragAmount.y.toDp().value }
                                            val availFromX = with(density) { (latestContainerWPx - offsetX.value).toDp().value }
                                                .coerceAtLeast(SettingsStore.INSPECTOR_WIDTH_MIN_DP)
                                            val availFromY = with(density) { (latestContainerHPx - offsetY.value).toDp().value }
                                                .coerceAtLeast(SettingsStore.INSPECTOR_HEIGHT_MIN_DP)
                                            customWidthDp = (customWidthDp + dxDp)
                                                .coerceIn(SettingsStore.INSPECTOR_WIDTH_MIN_DP, minOf(latestMaxAllowedW, availFromX, SettingsStore.INSPECTOR_WIDTH_MAX_DP))
                                            customHeightDp = (customHeightDp + dyDp)
                                                .coerceIn(SettingsStore.INSPECTOR_HEIGHT_MIN_DP, minOf(latestMaxAllowedH, availFromY, SettingsStore.INSPECTOR_HEIGHT_MAX_DP))
                                        },
                                    )
                                }
                                .padding(end = 4.dp, bottom = 4.dp),
                        ) {
                            Icon(
                                imageVector = SubJumpIcons.ResizeCorner,
                                contentDescription = "拖拽调整窗口大小",
                                tint = if (resizing) SubJumpColors.Accent else SubJumpColors.TextDim.copy(alpha = 0.72f),
                                modifier = Modifier.size(13.dp),
                            )
                        }

                        // Bottom-Left Corner Resize Handle (keeps right edge anchored while resizing left!)
                        Box(
                            contentAlignment = Alignment.BottomStart,
                            modifier = Modifier
                                .align(Alignment.BottomStart)
                                .size(32.dp)
                                .pointerInput(Unit) {
                                    detectDragGestures(
                                        onDragStart = {
                                            resizing = true
                                            if (customWidthDp <= 0f) customWidthDp = latestTargetWidthDp
                                            if (customHeightDp <= 0f) {
                                                customHeightDp = with(density) { measuredHeightPx.toDp().value }
                                                    .coerceIn(SettingsStore.INSPECTOR_HEIGHT_MIN_DP, latestMaxAllowedH)
                                            }
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                        },
                                        onDragEnd = {
                                            resizing = false
                                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                                            commitCurrentGeometry(offsetX.value, offsetY.value, customWidthDp, customHeightDp)
                                        },
                                        onDragCancel = { resizing = false },
                                        onDrag = { change, dragAmount ->
                                            change.consume()
                                            val dxDp = with(density) { dragAmount.x.toDp().value }
                                            val dyDp = with(density) { dragAmount.y.toDp().value }
                                            val curX = offsetX.value
                                            val maxGrowLeftDp = with(density) { curX.toDp().value }
                                            val maxW = minOf(latestMaxAllowedW, customWidthDp + maxGrowLeftDp, SettingsStore.INSPECTOR_WIDTH_MAX_DP)
                                            val nextW = (customWidthDp - dxDp).coerceIn(SettingsStore.INSPECTOR_WIDTH_MIN_DP, maxW)
                                            val actualDeltaWPx = with(density) { (nextW - customWidthDp).dp.toPx() }
                                            customWidthDp = nextW
                                            val availFromY = with(density) { (latestContainerHPx - offsetY.value).toDp().value }
                                                .coerceAtLeast(SettingsStore.INSPECTOR_HEIGHT_MIN_DP)
                                            customHeightDp = (customHeightDp + dyDp)
                                                .coerceIn(SettingsStore.INSPECTOR_HEIGHT_MIN_DP, minOf(latestMaxAllowedH, availFromY, SettingsStore.INSPECTOR_HEIGHT_MAX_DP))
                                            scope.launch {
                                                offsetX.snapTo((curX - actualDeltaWPx).coerceAtLeast(0f))
                                            }
                                        },
                                    )
                                }
                                .padding(start = 4.dp, bottom = 4.dp),
                        ) {
                            Icon(
                                imageVector = SubJumpIcons.ResizeCorner,
                                contentDescription = "拖拽调整窗口大小",
                                tint = if (resizing) SubJumpColors.Accent else SubJumpColors.TextDim.copy(alpha = 0.55f),
                                modifier = Modifier
                                    .size(13.dp)
                                    .graphicsLayer { scaleX = -1f },
                            )
                        }

                        // Live floating dimensions pill while resizing
                        androidx.compose.animation.AnimatedVisibility(
                            visible = resizing,
                            enter = fadeIn(tween(90)) + scaleIn(initialScale = 0.88f),
                            exit = fadeOut(tween(110)) + scaleOut(targetScale = 0.90f),
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .padding(bottom = 14.dp),
                        ) {
                            Surface(
                                shape = CircleShape,
                                color = SubJumpColors.PopoverSurface,
                                border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                                shadowElevation = 10.dp,
                            ) {
                                Text(
                                    text = "${targetWidthDp.roundToInt()} × ${customHeightDp.roundToInt()} dp",
                                    color = SubJumpColors.TextPrimary,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    style = TabularNumTextStyle,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun InspectorFontScaleControl(
    fontScale: Float,
    onChangeFontScale: (Float) -> Unit,
) {
    val view = LocalView.current
    val canDec = fontScale > SettingsStore.INSPECTOR_FONT_SCALE_MIN + 0.02f
    val canInc = fontScale < SettingsStore.INSPECTOR_FONT_SCALE_MAX - 0.02f
    val pct = (fontScale * 100f).roundToInt()

    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(SubJumpColors.SurfaceElevated)
            .border(1.dp, SubJumpColors.Border, RoundedCornerShape(8.dp))
            .padding(horizontal = 2.dp, vertical = 1.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(1.dp),
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .clip(RoundedCornerShape(6.dp))
                .clickable(enabled = canDec) {
                    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    onChangeFontScale((fontScale - 0.10f).coerceIn(SettingsStore.INSPECTOR_FONT_SCALE_MIN, SettingsStore.INSPECTOR_FONT_SCALE_MAX))
                }
                .padding(horizontal = 8.dp, vertical = 4.dp),
        ) {
            Text(
                text = "A-",
                color = if (canDec) SubJumpColors.TextSecondary else SubJumpColors.TextDim,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }

        if (pct != 100) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .clip(RoundedCornerShape(5.dp))
                    .clickable {
                        view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                        onChangeFontScale(1.0f)
                    }
                    .padding(horizontal = 4.dp, vertical = 4.dp),
            ) {
                Text(
                    text = "$pct%",
                    color = SubJumpColors.Accent,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    style = TabularNumTextStyle,
                )
            }
        }

        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .clip(RoundedCornerShape(6.dp))
                .clickable(enabled = canInc) {
                    view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                    onChangeFontScale((fontScale + 0.10f).coerceIn(SettingsStore.INSPECTOR_FONT_SCALE_MIN, SettingsStore.INSPECTOR_FONT_SCALE_MAX))
                }
                .padding(horizontal = 8.dp, vertical = 4.dp),
        ) {
            Text(
                text = "A+",
                color = if (canInc) SubJumpColors.TextSecondary else SubJumpColors.TextDim,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WordLookupContent(
    state: InspectorState.WordLookup,
    cueTranslation: String?,
    isCueLooping: Boolean,
    fontScale: Float,
    fillHeight: Boolean,
    hasCustomGeometry: Boolean,
    headerDragModifier: Modifier,
    onChangeFontScale: (Float) -> Unit,
    onResetGeometry: () -> Unit,
    onDismiss: () -> Unit,
    onGoBack: () -> Unit,
    onSpeak: (String) -> Unit,
    onSelectCategory: (VocabCategory) -> Unit,
    onSwitchFallback: () -> Unit,
    onAskAi: (forceRegenerate: Boolean) -> Unit,
    onSave: () -> Unit,
    onLookupTerm: (String) -> Unit,
    onSaveTerm: (term: String, gloss: String) -> Unit,
    onToggleLoopCue: (SubtitleCue) -> Unit,
    onOpenSettings: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val view = LocalView.current
    val speakerBounce = remember { Animatable(1f) }
    var aiCopied by remember(state.term, state.aiMarkdown) { mutableStateOf(false) }
    var saveBurstNonce by remember { mutableIntStateOf(0) }

    fun triggerSpeak(text: String) {
        scope.launch {
            speakerBounce.snapTo(1.24f)
            speakerBounce.animateTo(1f, SubJumpMotion.SnappyPop)
        }
        onSpeak(text)
    }

    fun nextCategory(current: VocabCategory): VocabCategory {
        val all = VocabCategory.entries
        return all[(current.ordinal + 1) % all.size]
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (fillHeight) Modifier.fillMaxHeight() else Modifier),
    ) {
        // 1. Draggable Glide-style compact header bar + Font stepper + Reset
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .then(headerDragModifier)
                .padding(start = 12.dp, end = 6.dp, top = 4.dp, bottom = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            if (state.canGoBack) {
                BouncySurface(
                    onClick = onGoBack,
                    shape = RoundedCornerShape(7.dp),
                    color = SubJumpColors.SurfaceElevated,
                    borderColor = SubJumpColors.Border,
                    pressedScale = 0.88f,
                    modifier = Modifier.size(26.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = SubJumpIcons.ArrowBack,
                            contentDescription = "返回上一层",
                            tint = SubJumpColors.TextSecondary,
                            modifier = Modifier.size(13.dp),
                        )
                    }
                }
            } else {
                Icon(
                    imageVector = SubJumpIcons.BookOpen,
                    contentDescription = null,
                    tint = SubJumpColors.Accent,
                    modifier = Modifier.size(14.dp),
                )
            }

            Text(
                text = "查词",
                color = SubJumpColors.TextPrimary,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
            )

            // Compact tappable category chip
            BouncySurface(
                onClick = { onSelectCategory(nextCategory(state.category)) },
                shape = CircleShape,
                color = SubJumpColors.AccentSoft,
                borderColor = SubJumpColors.AccentBorder,
                pressedScale = 0.90f,
            ) {
                Text(
                    text = state.category.labelZh,
                    color = SubJumpColors.Accent,
                    fontSize = 10.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                )
            }

            Spacer(modifier = Modifier.weight(1f))

            InspectorFontScaleControl(
                fontScale = fontScale,
                onChangeFontScale = onChangeFontScale,
            )

            AnimatedVisibility(
                visible = hasCustomGeometry,
                enter = fadeIn(tween(120)) + scaleIn(initialScale = 0.8f),
                exit = fadeOut(tween(100)) + scaleOut(targetScale = 0.8f),
            ) {
                IconButton(
                    onClick = onResetGeometry,
                    modifier = Modifier.size(26.dp),
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Replay,
                        contentDescription = "恢复默认位置和大小",
                        tint = SubJumpColors.TextMuted,
                        modifier = Modifier.size(13.dp),
                    )
                }
            }

            IconButton(
                onClick = onDismiss,
                modifier = Modifier.size(28.dp),
            ) {
                Icon(
                    imageVector = SubJumpIcons.Close,
                    contentDescription = "关闭",
                    tint = SubJumpColors.TextSecondary,
                    modifier = Modifier.size(14.5.dp),
                )
            }
        }

        HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

        // 2. Scrollable compact body (all typography scaled by fontScale!)
        Column(
            modifier = Modifier
                .weight(1f, fill = fillHeight)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            val res = state.result
            val headword = res?.term?.ifBlank { state.term } ?: state.term
            val lemmaChanged = res != null && res.term.isNotBlank() && !res.term.equals(state.term, ignoreCase = true)

            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = headword,
                        color = SubJumpColors.TextPrimary,
                        fontSize = 21f.scaledSp(fontScale),
                        lineHeight = 27f.scaledSp(fontScale),
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.3).sp,
                    )
                    if (lemmaChanged) {
                        Text(
                            text = "来自 ${state.term}",
                            color = SubJumpColors.TextMuted,
                            fontSize = 11.5f.scaledSp(fontScale),
                        )
                    }
                    if (!state.fallbackWord.isNullOrBlank()) {
                        BouncySurface(
                            onClick = onSwitchFallback,
                            shape = CircleShape,
                            color = SubJumpColors.SurfaceElevated,
                            borderColor = SubJumpColors.AccentBorder,
                            pressedScale = 0.90f,
                        ) {
                            Text(
                                text = "切看「${state.fallbackWord}」",
                                color = SubJumpColors.Accent,
                                fontSize = 11f.scaledSp(fontScale),
                                fontWeight = FontWeight.Medium,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                            )
                        }
                    }
                }

                // Phonetics + dict source badge + inline speaker button
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (res != null && res.phonetic.isNotBlank()) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            modifier = Modifier.clickable { triggerSpeak(headword) },
                        ) {
                            Surface(
                                shape = RoundedCornerShape(4.dp),
                                color = SubJumpColors.SurfaceElevated,
                                border = BorderStroke(1.dp, SubJumpColors.Border),
                            ) {
                                Text(
                                    text = "美",
                                    color = SubJumpColors.TextSecondary,
                                    fontSize = 10f.scaledSp(fontScale),
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                                )
                            }
                            Text(
                                text = "/${res.phonetic.trim('/')}/",
                                color = SubJumpColors.TextSecondary,
                                fontSize = 12.5f.scaledSp(fontScale),
                            )
                        }
                    } else {
                        Text(
                            text = if (state.loading) "查词中…" else "点击右侧朗读",
                            color = SubJumpColors.TextMuted,
                            fontSize = 11.5f.scaledSp(fontScale),
                        )
                    }

                    val sourceTag = res?.dictSource
                    if (!sourceTag.isNullOrBlank()) {
                        Surface(
                            shape = CircleShape,
                            color = SubJumpColors.SurfaceElevated,
                            border = BorderStroke(1.dp, SubJumpColors.Border),
                        ) {
                            Text(
                                text = sourceTag,
                                color = SubJumpColors.TextMuted,
                                fontSize = 9.5.sp,
                                maxLines = 1,
                                modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.5.dp),
                            )
                        }
                    }

                    Spacer(modifier = Modifier.weight(1f))

                    BouncySurface(
                        onClick = { triggerSpeak(headword) },
                        shape = CircleShape,
                        color = SubJumpColors.SurfaceElevated,
                        borderColor = SubJumpColors.Border,
                        pressedScale = 0.86f,
                        modifier = Modifier.size(28.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(
                                imageVector = SubJumpIcons.Volume,
                                contentDescription = "朗读单词",
                                tint = SubJumpColors.Accent,
                                modifier = Modifier
                                    .size(14.dp)
                                    .graphicsLayer {
                                        scaleX = speakerBounce.value
                                        scaleY = speakerBounce.value
                                    },
                            )
                        }
                    }
                }
            }

            // Glide "我的释义" personal gloss banner
            state.personalGloss?.let { savedItem ->
                if (savedItem.meaning.isNotBlank()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min)
                            .clip(RoundedCornerShape(9.dp))
                            .background(SubJumpColors.AccentSoft)
                            .border(1.dp, SubJumpColors.AccentBorder.copy(alpha = 0.45f), RoundedCornerShape(9.dp)),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(3.dp)
                                .fillMaxHeight()
                                .background(SubJumpColors.Accent),
                        )
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = "我的释义",
                                    color = SubJumpColors.Accent,
                                    fontSize = 10.5f.scaledSp(fontScale),
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = if (savedItem.mastered) "已掌握" else "已在复习本",
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 10f.scaledSp(fontScale),
                                )
                            }
                            Text(
                                text = savedItem.meaning.lines().firstOrNull().orEmpty(),
                                color = SubJumpColors.TextPrimary,
                                fontSize = 13f.scaledSp(fontScale),
                                lineHeight = 18.5f.scaledSp(fontScale),
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }

            // Offline dictionary senses
            when {
                state.loading -> {
                    AiThinkingShimmer(modifier = Modifier.padding(vertical = 6.dp))
                }

                !state.error.isNullOrBlank() -> {
                    Text(
                        text = state.error,
                        color = SubJumpColors.Danger,
                        fontSize = 12.5f.scaledSp(fontScale),
                        lineHeight = 18f.scaledSp(fontScale),
                    )
                }

                res != null -> {
                    if (res.senseGroups.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            res.senseGroups.forEachIndexed { idx, (pos, cn) ->
                                if (idx > 0) {
                                    DashedHairline()
                                }
                                Row(
                                    verticalAlignment = Alignment.Top,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(4.dp),
                                        color = SubJumpColors.SurfaceElevated,
                                        border = BorderStroke(1.dp, SubJumpColors.Border),
                                        modifier = Modifier.padding(top = 2.dp),
                                    ) {
                                        Text(
                                            text = pos,
                                            color = SubJumpColors.TextSecondary,
                                            fontSize = 10f.scaledSp(fontScale),
                                            fontWeight = FontWeight.SemiBold,
                                            modifier = Modifier.padding(horizontal = 5.dp, vertical = 1.dp),
                                        )
                                    }
                                    Text(
                                        text = cn,
                                        color = SubJumpColors.TextPrimary,
                                        fontSize = 13.5f.scaledSp(fontScale),
                                        lineHeight = 20f.scaledSp(fontScale),
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }
                    } else if (res.meaning.isNotBlank()) {
                        Text(
                            text = res.meaning,
                            color = SubJumpColors.TextPrimary,
                            fontSize = 13.5f.scaledSp(fontScale),
                            lineHeight = 20f.scaledSp(fontScale),
                        )
                    } else if (!state.aiOpen) {
                        Text(
                            text = "离线词库未收录该表达，可点下方「问 AI」获取语境精讲。",
                            color = SubJumpColors.TextMuted,
                            fontSize = 12.5f.scaledSp(fontScale),
                            lineHeight = 18f.scaledSp(fontScale),
                        )
                    }
                }
            }

            // Compact source sentence box
            if (state.cue != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = SubJumpColors.Canvas,
                    border = BorderStroke(1.dp, SubJumpColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(start = 10.dp, end = 4.dp, top = 7.dp, bottom = 7.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = highlightTargetInSentence(
                                    sentence = state.cue.text,
                                    rawTarget = state.term,
                                    lemmaTarget = state.result?.term,
                                ),
                                color = SubJumpColors.TextPrimary,
                                fontSize = 12.5f.scaledSp(fontScale),
                                lineHeight = 18f.scaledSp(fontScale),
                            )
                            if (!cueTranslation.isNullOrBlank()) {
                                Text(
                                    text = cueTranslation,
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 11.5f.scaledSp(fontScale),
                                    lineHeight = 16f.scaledSp(fontScale),
                                )
                            }
                        }
                        IconButton(
                            onClick = { onSpeak(state.cue.text) },
                            modifier = Modifier.size(30.dp),
                        ) {
                            Icon(
                                imageVector = SubJumpIcons.Volume,
                                contentDescription = "朗读原句",
                                tint = SubJumpColors.TextSecondary,
                                modifier = Modifier.size(15.dp),
                            )
                        }
                    }
                }
            }

            // Expandable "AI 此处意思" inside the compact lookup card
            AnimatedVisibility(
                visible = state.aiOpen,
                enter = expandVertically(tween(180)) + fadeIn(tween(150)),
            ) {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = SubJumpColors.SurfaceElevated,
                    border = BorderStroke(1.dp, SubJumpColors.Border),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(11.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                imageVector = SubJumpIcons.Sparkles,
                                contentDescription = null,
                                tint = SubJumpColors.Accent,
                                modifier = Modifier.size(13.dp),
                            )
                            Text(
                                text = "AI 此处意思",
                                color = SubJumpColors.TextPrimary,
                                fontSize = 12f.scaledSp(fontScale),
                                fontWeight = FontWeight.SemiBold,
                            )
                            if (state.aiFromCache && !state.aiLoading) {
                                Text(
                                    text = "来自缓存",
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 10.sp,
                                )
                            }
                            Spacer(modifier = Modifier.weight(1f))
                            if (!state.aiLoading) {
                                Text(
                                    text = "重跑",
                                    color = SubJumpColors.TextSecondary,
                                    fontSize = 11.sp,
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(5.dp))
                                        .clickable { onAskAi(true) }
                                        .padding(horizontal = 5.dp, vertical = 2.dp),
                                )
                                if (state.aiMarkdown.isNotBlank()) {
                                    Text(
                                        text = if (aiCopied) "已复制" else "复制",
                                        color = if (aiCopied) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                        fontSize = 11.sp,
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(5.dp))
                                            .clickable {
                                                val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                                cm.setPrimaryClip(ClipData.newPlainText("SubJump AI", state.aiMarkdown))
                                                aiCopied = true
                                                scope.launch {
                                                    delay(1400)
                                                    aiCopied = false
                                                }
                                            }
                                            .padding(horizontal = 5.dp, vertical = 2.dp),
                                    )
                                }
                            }
                        }

                        when {
                            state.aiLoading && state.aiMarkdown.isBlank() -> {
                                AiThinkingShimmer(modifier = Modifier.padding(vertical = 4.dp))
                            }

                            !state.aiError.isNullOrBlank() -> {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        text = state.aiError,
                                        color = SubJumpColors.Danger,
                                        fontSize = 12f.scaledSp(fontScale),
                                        lineHeight = 17f.scaledSp(fontScale),
                                    )
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        if (state.aiError.contains("API Key") || state.aiError.contains("设置")) {
                                            BouncySurface(
                                                onClick = onOpenSettings,
                                                shape = RoundedCornerShape(8.dp),
                                                color = SubJumpColors.Accent,
                                                pressedScale = 0.92f,
                                            ) {
                                                Text(
                                                    text = "去设置 Key",
                                                    color = SubJumpColors.AccentOn,
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                                )
                                            }
                                        }
                                        BouncySurface(
                                            onClick = { onAskAi(true) },
                                            shape = RoundedCornerShape(8.dp),
                                            color = SubJumpColors.Surface,
                                            borderColor = SubJumpColors.BorderStrong,
                                            pressedScale = 0.92f,
                                        ) {
                                            Text(
                                                text = "重试",
                                                color = SubJumpColors.TextPrimary,
                                                fontSize = 11.5.sp,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                            )
                                        }
                                    }
                                }
                            }

                            state.aiMarkdown.isNotBlank() -> {
                                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    AiMarkdownContent(
                                        markdown = state.aiMarkdown,
                                        savedTermsLower = state.savedTerms,
                                        fontScale = fontScale,
                                        onLookupTerm = onLookupTerm,
                                        onSaveTerm = onSaveTerm,
                                    )
                                    if (state.aiLoading) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            CircularProgressIndicator(
                                                color = SubJumpColors.Accent,
                                                strokeWidth = 1.6.dp,
                                                modifier = Modifier.size(11.dp),
                                            )
                                            Text(
                                                text = "流式生成中…",
                                                color = SubJumpColors.TextMuted,
                                                fontSize = 10.5.sp,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

        // 3. Compact pinned footer bar with celebratory bookmark pop
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(SubJumpColors.Surface)
                .padding(start = 12.dp, end = 12.dp, top = 8.dp, bottom = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(
                modifier = Modifier.weight(1f),
                contentAlignment = Alignment.Center,
            ) {
                BouncySurface(
                    onClick = {
                        if (!state.saved) {
                            saveBurstNonce += 1
                            SubJumpHaptics.confirm(view)
                        }
                        onSave()
                    },
                    shape = RoundedCornerShape(10.dp),
                    color = if (state.saved) SubJumpColors.SurfaceHighlight else SubJumpColors.Accent,
                    borderColor = if (state.saved) SubJumpColors.BorderStrong else SubJumpColors.Accent,
                    pressedScale = 0.92f,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Icon(
                            imageVector = if (state.saved) SubJumpIcons.BookmarkAdded else SubJumpIcons.BookmarkAdd,
                            contentDescription = null,
                            tint = if (state.saved) SubJumpColors.Accent else SubJumpColors.AccentOn,
                            modifier = Modifier.size(14.5.dp),
                        )
                        Spacer(modifier = Modifier.width(5.dp))
                        Text(
                            text = if (state.saved) "已入复习" else "加入复习",
                            color = if (state.saved) SubJumpColors.TextPrimary else SubJumpColors.AccentOn,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 12.5.sp,
                            maxLines = 1,
                        )
                    }
                }
                CelebrationBurstOverlay(
                    triggerNonce = saveBurstNonce,
                    maxRadiusDp = 52.dp,
                    modifier = Modifier.size(96.dp),
                )
            }

            BouncySurface(
                onClick = { onAskAi(false) },
                enabled = !state.aiLoading,
                shape = RoundedCornerShape(10.dp),
                color = if (state.aiOpen) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                borderColor = if (state.aiOpen) SubJumpColors.AccentBorder else SubJumpColors.BorderStrong,
                pressedScale = 0.92f,
                modifier = Modifier.weight(1f),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Sparkles,
                        contentDescription = null,
                        tint = SubJumpColors.Accent,
                        modifier = Modifier.size(13.5.dp),
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text(
                        text = when {
                            state.aiLoading -> "分析中…"
                            state.aiOpen -> "重问 AI"
                            else -> "问 AI"
                        },
                        color = if (state.aiOpen) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                        fontWeight = FontWeight.Medium,
                        fontSize = 12.5.sp,
                        maxLines = 1,
                    )
                }
            }

            if (state.cue != null) {
                BouncySurface(
                    onClick = { onToggleLoopCue(state.cue) },
                    shape = RoundedCornerShape(10.dp),
                    color = if (isCueLooping) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                    borderColor = if (isCueLooping) SubJumpColors.AccentBorder else SubJumpColors.Border,
                    pressedScale = 0.90f,
                ) {
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        Icon(
                            imageVector = SubJumpIcons.Repeat,
                            contentDescription = if (isCueLooping) "停止循环" else "循环此句",
                            tint = if (isCueLooping) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                            modifier = Modifier.size(15.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SentenceExplainContent(
    state: InspectorState.SentenceExplain,
    cueTranslation: String?,
    fontScale: Float,
    fillHeight: Boolean,
    hasCustomGeometry: Boolean,
    headerDragModifier: Modifier,
    onChangeFontScale: (Float) -> Unit,
    onResetGeometry: () -> Unit,
    onDismiss: () -> Unit,
    onSpeak: (String) -> Unit,
    onSwitchMode: (AiExplainMode) -> Unit,
    onRegenerate: () -> Unit,
    onLookupTerm: (String) -> Unit,
    onSaveTerm: (term: String, gloss: String) -> Unit,
    onOpenSettings: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var copied by remember(state.cue.id, state.mode, state.markdown) { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (fillHeight) Modifier.fillMaxHeight() else Modifier),
    ) {
        // 1. Draggable header bar with Font scale, Reset, Copy, Refresh, Close
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .then(headerDragModifier)
                .padding(start = 12.dp, end = 6.dp, top = 4.dp, bottom = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Icon(
                imageVector = SubJumpIcons.Sparkles,
                contentDescription = null,
                tint = SubJumpColors.Accent,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = "AI 精读",
                color = SubJumpColors.TextPrimary,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.SemiBold,
            )

            Spacer(modifier = Modifier.weight(1f))

            InspectorFontScaleControl(
                fontScale = fontScale,
                onChangeFontScale = onChangeFontScale,
            )

            AnimatedVisibility(
                visible = hasCustomGeometry,
                enter = fadeIn(tween(120)) + scaleIn(initialScale = 0.8f),
                exit = fadeOut(tween(100)) + scaleOut(targetScale = 0.8f),
            ) {
                IconButton(
                    onClick = onResetGeometry,
                    modifier = Modifier.size(26.dp),
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Replay,
                        contentDescription = "恢复默认位置和大小",
                        tint = SubJumpColors.TextMuted,
                        modifier = Modifier.size(13.dp),
                    )
                }
            }

            if (state.markdown.isNotBlank() && !state.loading) {
                IconButton(
                    onClick = {
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("SubJump AI", state.markdown))
                        copied = true
                        scope.launch {
                            delay(1400)
                            copied = false
                        }
                    },
                    modifier = Modifier.size(26.dp),
                ) {
                    Icon(
                        imageVector = if (copied) SubJumpIcons.Check else SubJumpIcons.Copy,
                        contentDescription = "复制解释",
                        tint = if (copied) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                        modifier = Modifier.size(13.5.dp),
                    )
                }
            }

            IconButton(
                onClick = onRegenerate,
                enabled = !state.loading,
                modifier = Modifier.size(26.dp),
            ) {
                Icon(
                    imageVector = SubJumpIcons.Refresh,
                    contentDescription = "重新生成",
                    tint = SubJumpColors.TextSecondary,
                    modifier = Modifier.size(13.5.dp),
                )
            }

            IconButton(
                onClick = onDismiss,
                modifier = Modifier.size(28.dp),
            ) {
                Icon(
                    imageVector = SubJumpIcons.Close,
                    contentDescription = "关闭",
                    tint = SubJumpColors.TextSecondary,
                    modifier = Modifier.size(14.5.dp),
                )
            }
        }

        // GPU-sliding mode segmented control: 逐词拆解 | 拆分主干
        Box(modifier = Modifier.padding(start = 12.dp, end = 12.dp, bottom = 8.dp)) {
            SubJumpSegmentedControl(
                options = AiExplainMode.entries,
                selectedOption = state.mode,
                onSelect = { if (!state.loading) onSwitchMode(it) },
                label = { it.labelZh },
                height = 31.dp,
                fontSize = 11.5.sp,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

        // 2. Pinned Original Sentence Box
        Surface(
            color = SubJumpColors.Canvas,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier.padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Text(
                            text = "原文",
                            color = SubJumpColors.TextMuted,
                            fontSize = 10.5f.scaledSp(fontScale),
                            fontWeight = FontWeight.Medium,
                        )
                        Text(
                            text = formatTimestamp(state.cue.start),
                            color = SubJumpColors.Accent,
                            fontSize = 10.5f.scaledSp(fontScale),
                            fontWeight = FontWeight.SemiBold,
                            style = TabularNumTextStyle,
                        )
                    }
                    Text(
                        text = state.cue.text,
                        color = SubJumpColors.TextPrimary,
                        fontSize = 13.5f.scaledSp(fontScale),
                        fontWeight = FontWeight.Medium,
                        lineHeight = 19f.scaledSp(fontScale),
                    )
                    if (!cueTranslation.isNullOrBlank() && state.loading) {
                        Text(
                            text = cueTranslation,
                            color = SubJumpColors.TextMuted,
                            fontSize = 11.5f.scaledSp(fontScale),
                            lineHeight = 16f.scaledSp(fontScale),
                        )
                    }
                }
                IconButton(
                    onClick = { onSpeak(state.cue.text) },
                    modifier = Modifier.size(30.dp),
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Volume,
                        contentDescription = "朗读原句",
                        tint = SubJumpColors.TextSecondary,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }
        }

        HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

        // 3. Scrollable Unified Markdown Breakdown
        Column(
            modifier = Modifier
                .weight(1f, fill = fillHeight)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 15.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            when {
                state.loading && state.markdown.isBlank() -> {
                    Column(
                        modifier = Modifier.padding(vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            CircularProgressIndicator(
                                color = SubJumpColors.Accent,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                text = if (state.mode == AiExplainMode.WORD_BY_WORD) {
                                    "正在逐词拆解与结构分析…"
                                } else {
                                    "正在拆分句子主干与修饰结构…"
                                },
                                color = SubJumpColors.TextSecondary,
                                fontSize = 12.5f.scaledSp(fontScale),
                            )
                        }
                        AiThinkingShimmer()
                    }
                }

                !state.error.isNullOrBlank() -> {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = SubJumpColors.DangerSoft,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                text = state.error,
                                color = SubJumpColors.Danger,
                                fontSize = 12.5f.scaledSp(fontScale),
                                lineHeight = 18f.scaledSp(fontScale),
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = onOpenSettings,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = SubJumpColors.Accent,
                                        contentColor = SubJumpColors.AccentOn,
                                    ),
                                    shape = RoundedCornerShape(9.dp),
                                ) {
                                    Text("前往设置配置 API", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                }
                                BouncySurface(
                                    onClick = onRegenerate,
                                    shape = RoundedCornerShape(9.dp),
                                    color = SubJumpColors.Surface,
                                    borderColor = SubJumpColors.BorderStrong,
                                ) {
                                    Text(
                                        text = "重试",
                                        color = SubJumpColors.TextPrimary,
                                        fontSize = 12.sp,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                                    )
                                }
                            }
                        }
                    }
                }

                state.markdown.isBlank() -> {
                    Text(
                        text = "暂未生成解释，请点击右上角重试。",
                        color = SubJumpColors.TextSecondary,
                        fontSize = 13f.scaledSp(fontScale),
                    )
                }

                else -> {
                    AiMarkdownContent(
                        markdown = state.markdown,
                        savedTermsLower = state.savedTerms,
                        fontScale = fontScale,
                        onLookupTerm = onLookupTerm,
                        onSaveTerm = onSaveTerm,
                    )

                    if (state.loading) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            CircularProgressIndicator(
                                color = SubJumpColors.Accent,
                                strokeWidth = 1.6.dp,
                                modifier = Modifier.size(12.dp),
                            )
                            Text(
                                text = "流式拆解中…",
                                color = SubJumpColors.TextMuted,
                                fontSize = 11.sp,
                            )
                        }
                    } else if (state.fromCache) {
                        Text(
                            text = "来自本地缓存 · 不消耗额度",
                            color = SubJumpColors.TextMuted,
                            fontSize = 10.5.sp,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                    }
                }
            }
        }
    }
}

private sealed class MdBlock {
    data class Heading(val level: Int, val text: String) : MdBlock()
    data class Quote(val lines: List<String>) : MdBlock()
    data class Bullet(val indentLevel: Int, val text: String) : MdBlock()
    data class Paragraph(val text: String) : MdBlock()
}

private fun parseMarkdownBlocks(raw: String): List<MdBlock> {
    val lines = raw.replace("\r\n", "\n").split('\n')
    val blocks = mutableListOf<MdBlock>()
    var i = 0
    while (i < lines.size) {
        val line = lines[i]
        val trimmed = line.trim()
        if (trimmed.isEmpty()) {
            i += 1
            continue
        }
        val heading = HEADING_LINE_RE.matchEntire(trimmed)
        if (heading != null) {
            blocks.add(MdBlock.Heading(heading.groupValues[1].length, heading.groupValues[2].trim()))
            i += 1
            continue
        }
        if (trimmed.startsWith(">")) {
            val qLines = mutableListOf<String>()
            while (i < lines.size && lines[i].trim().startsWith(">")) {
                qLines.add(lines[i].trim().removePrefix(">").trim())
                i += 1
            }
            blocks.add(MdBlock.Quote(qLines.filter { it.isNotEmpty() }))
            continue
        }
        val bullet = BULLET_LINE_RE.matchEntire(line)
        if (bullet != null) {
            val spaces = bullet.groupValues[1].replace("\t", "  ").length
            val level = (spaces / 2).coerceIn(0, 2)
            blocks.add(MdBlock.Bullet(level, bullet.groupValues[2].trim()))
            i += 1
            continue
        }
        val para = mutableListOf(trimmed)
        i += 1
        while (i < lines.size) {
            val peek = lines[i]
            val peekTrim = peek.trim()
            if (peekTrim.isEmpty() ||
                peekTrim.startsWith(">") ||
                HEADING_LINE_RE.matches(peekTrim) ||
                BULLET_LINE_RE.matches(peek)
            ) {
                break
            }
            para.add(peekTrim)
            i += 1
        }
        blocks.add(MdBlock.Paragraph(para.joinToString(" ")))
    }
    return blocks
}

@Composable
private fun renderInlineMarkdown(text: String): AnnotatedString {
    val primary = SubJumpColors.TextPrimary
    val accent = SubJumpColors.Accent
    val codeBg = SubJumpColors.SurfaceHighlight
    return remember(text, primary, accent, codeBg) {
        buildAnnotatedString {
            var cursor = 0
            for (match in INLINE_MD_TOKEN_RE.findAll(text)) {
                if (match.range.first > cursor) {
                    append(text.substring(cursor, match.range.first))
                }
                val bold = match.groupValues[1]
                val code = match.groupValues[2]
                if (bold.isNotEmpty()) {
                    withStyle(
                        SpanStyle(
                            fontWeight = FontWeight.SemiBold,
                            color = primary,
                        )
                    ) {
                        append(bold)
                    }
                } else if (code.isNotEmpty()) {
                    withStyle(
                        SpanStyle(
                            fontFamily = FontFamily.Monospace,
                            background = codeBg,
                            color = accent,
                        )
                    ) {
                        append(" $code ")
                    }
                }
                cursor = match.range.last + 1
            }
            if (cursor < text.length) {
                append(text.substring(cursor))
            }
        }
    }
}

/**
 * Unified Glide-style Markdown view shared by both `SentenceExplain` (逐词拆解 / 拆主干)
 * and inline `AI 此处意思` inside `WordLookup`.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AiMarkdownContent(
    markdown: String,
    savedTermsLower: Set<String>,
    fontScale: Float,
    onLookupTerm: (String) -> Unit,
    onSaveTerm: (term: String, gloss: String) -> Unit,
) {
    val blocks = remember(markdown) { parseMarkdownBlocks(markdown) }

    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        blocks.forEach { block ->
            when (block) {
                is MdBlock.Heading -> {
                    Row(
                        modifier = Modifier.padding(top = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(5.dp)
                                .clip(CircleShape)
                                .background(SubJumpColors.Accent),
                        )
                        Text(
                            text = renderInlineMarkdown(block.text),
                            color = SubJumpColors.TextPrimary,
                            fontSize = (if (block.level <= 2) 13.5f else 13f).scaledSp(fontScale),
                            fontWeight = FontWeight.Bold,
                            lineHeight = 19f.scaledSp(fontScale),
                        )
                    }
                }

                is MdBlock.Quote -> {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(IntrinsicSize.Min)
                            .clip(RoundedCornerShape(8.dp))
                            .background(SubJumpColors.Canvas)
                            .border(1.dp, SubJumpColors.Border, RoundedCornerShape(8.dp)),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(3.dp)
                                .fillMaxHeight()
                                .background(SubJumpColors.Accent),
                        )
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                            verticalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            block.lines.forEach { line ->
                                Text(
                                    text = renderInlineMarkdown(line),
                                    color = SubJumpColors.TextPrimary,
                                    fontSize = 13f.scaledSp(fontScale),
                                    lineHeight = 19f.scaledSp(fontScale),
                                )
                            }
                        }
                    }
                }

                is MdBlock.Bullet -> {
                    val plainText = remember(block.text) {
                        block.text.replace("**", "").replace("`", "")
                    }
                    val parsedTerm = remember(plainText) {
                        AiMarkdownTerms.parseAiListTerm(plainText)
                    }
                    val startPad = when (block.indentLevel) {
                        0 -> 0.dp
                        1 -> 12.dp
                        else -> 22.dp
                    }
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(start = startPad),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = if (block.indentLevel == 0) "•" else "◦",
                                color = if (block.indentLevel == 0) SubJumpColors.Accent else SubJumpColors.TextMuted,
                                fontSize = 12.5f.scaledSp(fontScale),
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(top = 1.dp),
                            )
                            Text(
                                text = renderInlineMarkdown(block.text),
                                color = SubJumpColors.TextSecondary,
                                fontSize = 13f.scaledSp(fontScale),
                                lineHeight = 19f.scaledSp(fontScale),
                                modifier = Modifier.weight(1f),
                            )
                        }

                        if (parsedTerm != null) {
                            val isSaved = savedTermsLower.contains(parsedTerm.term.lowercase())
                            FlowRow(
                                modifier = Modifier.padding(start = 13.dp),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                BouncySurface(
                                    onClick = { onLookupTerm(parsedTerm.term) },
                                    shape = RoundedCornerShape(6.dp),
                                    color = SubJumpColors.SurfaceElevated,
                                    borderColor = SubJumpColors.Border,
                                    pressedScale = 0.90f,
                                ) {
                                    Text(
                                        text = "查「${parsedTerm.term}」",
                                        color = SubJumpColors.TextSecondary,
                                        fontSize = 10.5f.scaledSp(fontScale.coerceAtMost(1.25f)),
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.5.dp),
                                    )
                                }

                                BouncySurface(
                                    onClick = { onSaveTerm(parsedTerm.term, parsedTerm.gloss) },
                                    shape = RoundedCornerShape(6.dp),
                                    color = if (isSaved) SubJumpColors.SurfaceHighlight else SubJumpColors.AccentSoft,
                                    borderColor = if (isSaved) SubJumpColors.BorderStrong else SubJumpColors.AccentBorder,
                                    pressedScale = 0.90f,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.5.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                                    ) {
                                        Icon(
                                            imageVector = if (isSaved) SubJumpIcons.Check else SubJumpIcons.Add,
                                            contentDescription = null,
                                            tint = if (isSaved) SubJumpColors.TextMuted else SubJumpColors.Accent,
                                            modifier = Modifier.size(10.dp),
                                        )
                                        Text(
                                            text = if (isSaved) "已加" else "复习",
                                            color = if (isSaved) SubJumpColors.TextMuted else SubJumpColors.Accent,
                                            fontSize = 10.5f.scaledSp(fontScale.coerceAtMost(1.25f)),
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                is MdBlock.Paragraph -> {
                    Text(
                        text = renderInlineMarkdown(block.text),
                        color = SubJumpColors.TextPrimary,
                        fontSize = 13f.scaledSp(fontScale),
                        lineHeight = 19f.scaledSp(fontScale),
                    )
                }
            }
        }
    }
}

@Composable
private fun DashedHairline() {
    val color = SubJumpColors.Border
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(1.dp)
            .drawBehind {
                drawLine(
                    color = color,
                    start = Offset(0f, size.height / 2f),
                    end = Offset(size.width, size.height / 2f),
                    strokeWidth = 1.dp.toPx(),
                    pathEffect = DASHED_DIVIDER_EFFECT,
                )
            },
    )
}

@Composable
internal fun highlightTargetInSentence(
    sentence: String,
    rawTarget: String,
    lemmaTarget: String? = null,
): AnnotatedString {
    val accent = SubJumpColors.Accent
    val accentSoft = SubJumpColors.AccentSoft
    return remember(sentence, rawTarget, lemmaTarget, accent, accentSoft) {
        buildAnnotatedString {
            val candidates = listOfNotNull(rawTarget.trim(), lemmaTarget?.trim())
                .filter { it.length >= 2 }
                .distinctBy { it.lowercase() }
            val matchTerm = candidates.firstOrNull { sentence.contains(it, ignoreCase = true) }
            if (matchTerm == null) {
                append(sentence)
                return@buildAnnotatedString
            }
            val lowerS = sentence.lowercase()
            val lowerT = matchTerm.lowercase()
            var cursor = 0
            var idx = lowerS.indexOf(lowerT, cursor)
            while (idx >= 0) {
                if (idx > cursor) append(sentence.substring(cursor, idx))
                val end = idx + matchTerm.length
                withStyle(
                    SpanStyle(
                        color = accent,
                        background = accentSoft,
                        fontWeight = FontWeight.Bold,
                    )
                ) {
                    append(sentence.substring(idx, end))
                }
                cursor = end
                idx = lowerS.indexOf(lowerT, cursor)
            }
            if (cursor < sentence.length) append(sentence.substring(cursor))
        }
    }
}
