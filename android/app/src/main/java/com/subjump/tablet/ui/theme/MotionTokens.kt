package com.subjump.tablet.ui.theme

import android.view.View
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.SpringSpec
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.model.MotionProfile
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/**
 * World-class M3 Expressive + Fluid Interfaces 120Hz spring motion system for SubJump Tablet.
 * Separates Spatial springs (position/scale/morph — expressive physical overshoot in RICH mode)
 * from Effects springs (color/opacity — critically damped, zero flicker), adapting live to both
 * the active color theme and the user's chosen MotionProfile (RICH / BALANCED / MINIMAL).
 */
object SubJumpMotion {
    internal var profile by mutableStateOf(MotionProfile.RICH)

    private val spec: ThemeMotionSpec get() = SubJumpColors.current.motion

    val isRich: Boolean get() = profile == MotionProfile.RICH
    val isMinimal: Boolean get() = profile == MotionProfile.MINIMAL

    val DefaultPressedScale: Float
        get() = when (profile) {
            MotionProfile.RICH -> 0.945f
            MotionProfile.BALANCED -> 0.968f
            MotionProfile.MINIMAL -> 0.988f
        }

    /** Tactile press-and-rebound spatial spring. */
    val BouncyPress: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = (spec.pressDamping * 0.88f).coerceIn(0.72f, 0.85f),
                stiffness = spec.pressStiffness.coerceIn(720f, 950f),
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.84f,
                stiffness = 820f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 1600f,
            )
        }

    /** Hero transport button, celebratory pop & floating card spring. */
    val JuicyHero: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = spec.heroDamping.coerceIn(0.52f, 0.68f),
                stiffness = spec.heroStiffness.coerceIn(380f, 560f),
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.80f,
                stiffness = 460f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 800f,
            )
        }

    /** Toggle, active pill & icon micro-pop spatial spring. */
    val SnappyPop: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = spec.popDamping.coerceIn(0.54f, 0.70f),
                stiffness = spec.popStiffness.coerceIn(440f, 620f),
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.82f,
                stiffness = 520f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 860f,
            )
        }

    /** GPU-driven float sliding pill spring for segmented controls & category rails. */
    val SlidePillFloat: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = spec.slideDamping.coerceIn(0.64f, 0.78f),
                stiffness = spec.slideStiffness.coerceIn(400f, 580f),
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.86f,
                stiffness = 480f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 1600f,
            )
        }

    /** Tactile Dp spring (kept for callers needing Dp targets). */
    val SlidePillDp: SpringSpec<Dp>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = spec.slideDamping.coerceIn(0.66f, 0.80f),
                stiffness = spec.slideStiffness.coerceIn(400f, 560f),
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.88f,
                stiffness = 480f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 1600f,
            )
        }

    /** Floating window drag release / boundary snap / reset spring. */
    val WindowSnap: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = 0.72f,
                stiffness = 380f,
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.88f,
                stiffness = 440f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 800f,
            )
        }

    /** 120Hz flashcard transition spring. */
    val CardFlip3D: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = spec.flipDamping.coerceIn(0.64f, 0.78f),
                stiffness = spec.flipStiffness,
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.86f,
                stiffness = 380f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 760f,
            )
        }

    /** 120Hz subtitle scroll glide spring. */
    val SilkScroll: SpringSpec<Float>
        get() = spring(
            dampingRatio = if (profile == MotionProfile.MINIMAL) 1f else spec.scrollDamping,
            stiffness = if (profile == MotionProfile.MINIMAL) 420f else spec.scrollStiffness,
            visibilityThreshold = 0.75f,
        )

    /** GPU-driven spring for active CueCard focus elevation, indicator bar, and depth fade. */
    val FocusCard: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = spec.focusDamping.coerceIn(0.72f, 0.86f),
                stiffness = spec.focusStiffness,
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.90f,
                stiffness = 280f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 600f,
            )
        }

    /** Popover / Dialog / Screen spatial spring entrance. */
    val ModalEnter: SpringSpec<Float>
        get() = when (profile) {
            MotionProfile.RICH -> spring(
                dampingRatio = 0.68f,
                stiffness = 440f,
            )
            MotionProfile.BALANCED -> spring(
                dampingRatio = 0.86f,
                stiffness = 480f,
            )
            MotionProfile.MINIMAL -> spring(
                dampingRatio = Spring.DampingRatioNoBouncy,
                stiffness = 860f,
            )
        }

    /** Critically-damped Effects spring for colors & borders (zero bounce/flicker). */
    val ColorSpring: SpringSpec<Color> = spring(
        dampingRatio = Spring.DampingRatioNoBouncy,
        stiffness = 380f,
    )

    val FadeDurationMs: Int
        get() = when (profile) {
            MotionProfile.RICH -> 180
            MotionProfile.BALANCED -> 140
            MotionProfile.MINIMAL -> 80
        }
}

/**
 * Adds 120Hz GPU-driven spring press-scale + subtle Android haptic click tick without altering layout bounds.
 */
fun Modifier.bouncyClickable(
    enabled: Boolean = true,
    pressedScale: Float? = null,
    haptic: Boolean = true,
    onClick: () -> Unit,
): Modifier = composed {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val view = LocalView.current
    val resolvedScale = when (SubJumpMotion.profile) {
        MotionProfile.RICH -> (pressedScale ?: SubJumpMotion.DefaultPressedScale).coerceIn(0.84f, 0.985f)
        MotionProfile.BALANCED -> (pressedScale ?: SubJumpMotion.DefaultPressedScale).coerceIn(0.94f, 0.99f)
        MotionProfile.MINIMAL -> 0.99f
    }
    val scaleState = animateFloatAsState(
        targetValue = if (pressed && enabled) resolvedScale else 1f,
        animationSpec = SubJumpMotion.BouncyPress,
        label = "bouncy_scale",
    )
    this
        .graphicsLayer {
            val s = scaleState.value
            scaleX = s
            scaleY = s
        }
        .clickable(
            enabled = enabled,
            interactionSource = interactionSource,
            indication = null,
            onClick = {
                if (haptic) {
                    SubJumpHaptics.tick(view)
                }
                onClick()
            },
        )
}

/**
 * Tactile Surface with GPU-only 120Hz spring press scale, smooth animated background/border,
 * and nuanced Android haptic feedback.
 */
@Composable
fun BouncySurface(
    onClick: () -> Unit,
    shape: Shape,
    color: Color,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    pressedScale: Float? = null,
    haptic: Boolean = true,
    animateColors: Boolean = true,
    borderColor: Color? = null,
    borderWidth: Dp = 1.dp,
    shadowElevation: Dp = 0.dp,
    content: @Composable () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val view = LocalView.current
    val resolvedScale = when (SubJumpMotion.profile) {
        MotionProfile.RICH -> (pressedScale ?: SubJumpMotion.DefaultPressedScale).coerceIn(0.84f, 0.985f)
        MotionProfile.BALANCED -> (pressedScale ?: SubJumpMotion.DefaultPressedScale).coerceIn(0.94f, 0.99f)
        MotionProfile.MINIMAL -> 0.99f
    }

    val scaleState = animateFloatAsState(
        targetValue = if (pressed && enabled) resolvedScale else 1f,
        animationSpec = SubJumpMotion.BouncyPress,
        label = "bouncy_surface_scale",
    )
    val resolvedBg = if (animateColors) {
        animateColorAsState(
            targetValue = color,
            animationSpec = SubJumpMotion.ColorSpring,
            label = "bouncy_surface_bg",
        ).value
    } else {
        color
    }
    val resolvedBorder = if (borderColor != null) {
        val c = if (animateColors) {
            animateColorAsState(
                targetValue = borderColor,
                animationSpec = SubJumpMotion.ColorSpring,
                label = "bouncy_surface_border",
            ).value
        } else {
            borderColor
        }
        BorderStroke(borderWidth, c)
    } else null

    Surface(
        shape = shape,
        color = resolvedBg,
        border = resolvedBorder,
        shadowElevation = shadowElevation,
        modifier = modifier
            .graphicsLayer {
                val s = scaleState.value
                scaleX = s
                scaleY = s
            }
            .clickable(
                enabled = enabled,
                interactionSource = interactionSource,
                indication = null,
                onClick = {
                    if (haptic) {
                        SubJumpHaptics.tick(view)
                    }
                    onClick()
                },
            ),
        content = content,
    )
}

/**
 * Zero-Subcomposition, Zero-Relayout 120Hz Spring Sliding Pill Segmented Control:
 * Draws the sliding indicator pill directly inside `Modifier.drawBehind` (Draw phase only —
 * NO `BoxWithConstraints` subcomposition and ZERO Measure/Layout passes per frame!).
 */
@Composable
fun <T> SubJumpSegmentedControl(
    options: List<T>,
    selectedOption: T,
    onSelect: (T) -> Unit,
    label: (T) -> String,
    modifier: Modifier = Modifier,
    icon: ((T) -> ImageVector?)? = null,
    height: Dp = 36.dp,
    cornerRadius: Dp? = null,
    fontSize: TextUnit = 12.sp,
    useAccentPill: Boolean = true,
) {
    if (options.isEmpty()) return
    val view = LocalView.current
    val selectedIndex = options.indexOf(selectedOption).coerceAtLeast(0)
    val resolvedCorner = cornerRadius ?: SubJumpStyle.ControlCorner
    val trackShape = RoundedCornerShape(resolvedCorner)
    val pillCornerDp = (resolvedCorner - 2.dp).coerceAtLeast(6.dp)
    val accentBrush = SubJumpStyle.AccentGradient
    val neutralFill = SubJumpColors.SurfaceHighlight
    val neutralBorder = SubJumpColors.BorderStrong

    val animatedIndexState = animateFloatAsState(
        targetValue = selectedIndex.toFloat(),
        animationSpec = SubJumpMotion.SlidePillFloat,
        label = "seg_pill_idx",
    )

    Box(
        modifier = modifier
            .height(height)
            .clip(trackShape)
            .background(SubJumpColors.Canvas)
            .border(1.dp, SubJumpColors.Border, trackShape)
            .padding(3.dp)
            .drawBehind {
                val count = options.size.coerceAtLeast(1)
                val segW = size.width / count
                val idxVal = animatedIndexState.value
                val fracDist = if (SubJumpMotion.isRich) abs(idxVal - selectedIndex.toFloat()).coerceAtMost(1f) else 0f
                val extraW = segW * (fracDist * 0.055f)
                val insetY = size.height * (fracDist * 0.025f)
                val pillLeft = (idxVal * segW - extraW * 0.5f).coerceIn(0f, (size.width - segW).coerceAtLeast(0f))
                val pillW = (segW + extraW).coerceAtMost(size.width - pillLeft)
                val pillH = (size.height - insetY * 2f).coerceAtLeast(1f)
                val corner = CornerRadius(pillCornerDp.toPx(), pillCornerDp.toPx())

                if (useAccentPill) {
                    drawRoundRect(
                        brush = accentBrush,
                        topLeft = Offset(pillLeft, insetY),
                        size = Size(pillW, pillH),
                        cornerRadius = corner,
                    )
                } else {
                    drawRoundRect(
                        color = neutralFill,
                        topLeft = Offset(pillLeft, insetY),
                        size = Size(pillW, pillH),
                        cornerRadius = corner,
                    )
                    val strokePx = 1.dp.toPx()
                    val half = strokePx * 0.5f
                    drawRoundRect(
                        color = neutralBorder,
                        topLeft = Offset(pillLeft + half, insetY + half),
                        size = Size((pillW - strokePx).coerceAtLeast(0f), (pillH - strokePx).coerceAtLeast(0f)),
                        cornerRadius = corner,
                        style = Stroke(width = strokePx),
                    )
                }
            },
    ) {
        Row(modifier = Modifier.fillMaxSize()) {
            options.forEachIndexed { idx, item ->
                val isSelected = idx == selectedIndex
                val interaction = remember { MutableInteractionSource() }
                val pressed by interaction.collectIsPressedAsState()
                val pressScaleState = animateFloatAsState(
                    targetValue = if (pressed) SubJumpMotion.DefaultPressedScale else 1f,
                    animationSpec = SubJumpMotion.BouncyPress,
                    label = "seg_item_scale",
                )
                val fg = when {
                    isSelected && useAccentPill -> SubJumpColors.AccentOn
                    isSelected -> SubJumpColors.TextPrimary
                    else -> SubJumpColors.TextSecondary
                }
                val itemIcon = icon?.invoke(item)

                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxHeight()
                        .graphicsLayer {
                            val s = pressScaleState.value
                            scaleX = s
                            scaleY = s
                        }
                        .clickable(
                            interactionSource = interaction,
                            indication = null,
                            onClick = {
                                if (!isSelected) {
                                    SubJumpHaptics.tick(view)
                                    onSelect(item)
                                }
                            },
                        )
                        .padding(horizontal = 6.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        if (itemIcon != null) {
                            Icon(
                                imageVector = itemIcon,
                                contentDescription = null,
                                tint = fg,
                                modifier = Modifier.size(13.5.dp),
                            )
                        }
                        Text(
                            text = label(item),
                            color = fg,
                            fontSize = fontSize,
                            fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
        }
    }
}

private data class BurstParticle(
    val angleRad: Float,
    val speedFactor: Float,
    val radiusDp: Float,
    val isSecondary: Boolean,
    val isRing: Boolean = false,
)

private val DEFAULT_BURST_PARTICLES = List(14) { i ->
    val angle = (i.toFloat() / 14f) * (2f * PI.toFloat()) + (if (i % 2 == 0) 0.14f else -0.11f)
    BurstParticle(
        angleRad = angle,
        speedFactor = 0.68f + (i % 4) * 0.14f,
        radiusDp = 2.4f + (i % 3) * 1.1f,
        isSecondary = i % 2 == 1,
    )
}

/**
 * Refined 120Hz GPU Canvas celebration burst for memorable micro-moments (word bookmarked,
 * daily review pass 5/5, word graduated, queue finished). Runs purely in the Draw phase and
 * idles at 0% GPU cost when inactive; automatically bypassed in MINIMAL motion profile.
 */
@Composable
fun CelebrationBurstOverlay(
    triggerNonce: Int,
    modifier: Modifier = Modifier,
    maxRadiusDp: Dp = 88.dp,
) {
    if (triggerNonce <= 0 || SubJumpMotion.isMinimal) return
    val progress = remember { Animatable(1f) }
    LaunchedEffect(triggerNonce) {
        progress.snapTo(0f)
        progress.animateTo(
            targetValue = 1f,
            animationSpec = tween(durationMillis = 760, easing = FastOutSlowInEasing),
        )
    }

    val accent = SubJumpColors.Accent
    val secondary = SubJumpColors.AccentSecondary
    val success = SubJumpColors.Success

    Canvas(modifier = modifier) {
        val p = progress.value
        if (p <= 0.001f || p >= 0.999f) return@Canvas
        val cx = size.width * 0.5f
        val cy = size.height * 0.5f
        val maxR = maxRadiusDp.toPx()

        // Expanding subtle shockwave halo ring
        val ringAlpha = (1f - p * 1.35f).coerceIn(0f, 0.42f)
        if (ringAlpha > 0.01f) {
            drawCircle(
                color = accent.copy(alpha = ringAlpha),
                radius = maxR * 0.22f + maxR * 0.72f * p,
                center = Offset(cx, cy),
                style = androidx.compose.ui.graphics.drawscope.Stroke(width = (2.4.dp.toPx() * (1f - p)).coerceAtLeast(0.5f)),
            )
        }

        // Radial sparkle particles with gentle gravity arc
        val fadeAlpha = ((1f - p) * 1.35f).coerceIn(0f, 1f)
        val easeOut = 1f - (1f - p) * (1f - p)
        val gravityY = 18.dp.toPx() * p * p
        for ((idx, pt) in DEFAULT_BURST_PARTICLES.withIndex()) {
            val dist = maxR * pt.speedFactor * easeOut
            val px = cx + cos(pt.angleRad) * dist
            val py = cy + sin(pt.angleRad) * dist + gravityY
            val dotR = pt.radiusDp.dp.toPx() * (1f - p * 0.62f)
            val color = when {
                idx % 5 == 0 -> success
                pt.isSecondary -> secondary
                else -> accent
            }
            drawCircle(
                color = color.copy(alpha = fadeAlpha * 0.92f),
                radius = dotR.coerceAtLeast(0.8f),
                center = Offset(px, py),
            )
        }
    }
}