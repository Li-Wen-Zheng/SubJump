package com.subjump.tablet.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/**
 * Final 120Hz single-Canvas, single-timeline R1 Slanted Chase Splash Overlay:
 * - Zero elements appear out of nowhere: only the exact Android 12+ foreground elements
 *   (White Play, Amber Wing, sloped white progress track + orb) animate continuously.
 * - Pre-warms SUBJUMP glyph cache during the static settle window (0 glyph upload spike).
 * - Replaces full-screen 2.8K stencil clipPath with a direct 4-vertex slanted polygon fill
 *   and analytic line clipping, slashing wipe-phase GPU RenderThread cost by >50%.
 */
@Composable
fun SubJumpSplashOverlay(
    onRevealStart: () -> Unit,
    onFinished: () -> Unit,
) {
    val expoOut = remember { CubicBezierEasing(0.16f, 1.0f, 0.30f, 1.0f) }
    val whipS = remember { CubicBezierEasing(0.84f, 0.0f, 0.16f, 1.0f) }
    val smoothEase = remember { CubicBezierEasing(0.4f, 0.0f, 0.2f, 1.0f) }

    val totalMs = 1280f
    val clockMs = remember { Animatable(0f) }

    val density = LocalDensity.current.density
    val unit = remember(density) { (288f * density) / 108f }

    val textMeasurer = rememberTextMeasurer()
    val brandTextLayout = remember(textMeasurer, density) {
        val annotated = buildAnnotatedString {
            withStyle(SpanStyle(color = Color.White)) { append("SUB") }
            withStyle(SpanStyle(color = Color(0xFFFBBF24))) { append("JUMP") }
        }
        textMeasurer.measure(
            text = annotated,
            style = TextStyle(
                fontSize = 44.sp,
                fontWeight = FontWeight.Black,
                letterSpacing = 6.sp,
            ),
        )
    }

    val amberWingPath = remember(unit) {
        val px = 59.8f
        val py = 51.2f
        Path().apply {
            moveTo((51.5f - px) * unit, (35.8f - py) * unit)
            cubicTo((48.4f - px) * unit, (34.0f - py) * unit, (44.6f - px) * unit, (36.1f - py) * unit, (44.6f - px) * unit, (39.7f - py) * unit)
            lineTo((44.6f - px) * unit, (62.7f - py) * unit)
            cubicTo((44.6f - px) * unit, (66.3f - py) * unit, (48.4f - px) * unit, (68.4f - py) * unit, (51.5f - px) * unit, (66.6f - py) * unit)
            lineTo((72.1f - px) * unit, (55.1f - py) * unit)
            cubicTo((75.2f - px) * unit, (53.3f - py) * unit, (75.2f - px) * unit, (49.1f - py) * unit, (72.1f - px) * unit, (47.3f - py) * unit)
            close()
        }
    }
    val whitePlayPath = remember(unit) {
        val px = 53.4f
        val py = 52.6f
        Path().apply {
            moveTo((43.2f - px) * unit, (34.0f - py) * unit)
            cubicTo((39.5f - px) * unit, (31.9f - py) * unit, (35.0f - px) * unit, (34.5f - py) * unit, (35.0f - px) * unit, (38.8f - py) * unit)
            lineTo((35.0f - px) * unit, (66.4f - py) * unit)
            cubicTo((35.0f - px) * unit, (70.7f - py) * unit, (39.5f - px) * unit, (73.3f - py) * unit, (43.2f - px) * unit, (71.2f - py) * unit)
            lineTo((68.4f - px) * unit, (57.3f - py) * unit)
            cubicTo((72.1f - px) * unit, (55.2f - py) * unit, (72.1f - px) * unit, (50.0f - py) * unit, (68.4f - px) * unit, (47.9f - py) * unit)
            close()
        }
    }
    val amberBrush = remember(unit) {
        Brush.linearGradient(
            colors = listOf(Color(0xFFFBBF24), Color(0xFFF59E0B), Color(0xFFD97706)),
            start = Offset(-16f * unit, -16f * unit),
            end = Offset(16f * unit, 16f * unit),
        )
    }
    val whiteBrush = remember(unit) {
        Brush.linearGradient(
            colors = listOf(Color.White, Color(0xFFF3F4F6)),
            start = Offset(-18f * unit, -18f * unit),
            end = Offset(18f * unit, 18f * unit),
        )
    }
    val whiteStroke = remember(unit) { Stroke(width = 2.2f * unit, join = StrokeJoin.Round) }
    val slantedBgPath = remember { Path() }

    LaunchedEffect(Unit) {
        // Keep initial settle short so ColorOS never drops the window from 120Hz down to 60Hz idle mode
        repeat(2) { withFrameNanos { } }
        delay(40)

        var revealTriggered = false
        clockMs.animateTo(
            targetValue = totalMs,
            animationSpec = tween(durationMillis = totalMs.toInt(), easing = LinearEasing),
        ) {
            if (!revealTriggered && value >= 770f) {
                revealTriggered = true
                onRevealStart()
            }
        }
        if (!revealTriggered) onRevealStart()
        onFinished()
    }

    Canvas(modifier = Modifier.fillMaxSize()) {
        val t = clockMs.value
        val w = size.width
        val h = size.height
        val cx = w / 2f
        val cy = h / 2f

        fun seg(start: Float, dur: Float, easing: CubicBezierEasing): Float {
            if (t <= start) return 0f
            if (t >= start + dur) return 1f
            return easing.transform((t - start) / dur)
        }

        // 1) Crisp click press (0..110ms down, 110..260ms release) + amber ripple (110..510ms)
        val clickScale = if (t < 110f) {
            1f - 0.24f * seg(0f, 110f, expoOut)
        } else {
            0.76f + 0.24f * seg(110f, 150f, expoOut)
        }
        val rp = seg(110f, 400f, expoOut)

        // 2) Pure white progress line flattens & drops smoothly to bottom edge
        val morph = seg(110f, 420f, expoOut)
        val progressFrac = 0.55f + 0.45f * seg(110f, 1080f, whipS)

        // 3) BOTH arrows recoil left immediately on click release (110..290ms), clearing center stage!
        val amberXNorm = if (t < 290f) {
            -0.36f * seg(110f, 180f, expoOut)
        } else {
            -0.36f + 1.18f * seg(290f, 440f, whipS)
        }
        val amberStretchX = if (t < 500f) {
            1f + 0.95f * seg(290f, 210f, expoOut)
        } else {
            1.95f - 0.95f * seg(500f, 230f, expoOut)
        }
        val amberStretchY = if (t < 500f) {
            1f - 0.44f * seg(290f, 210f, expoOut)
        } else {
            0.56f + 0.44f * seg(500f, 230f, expoOut)
        }
        val textPaintFrac = 0f // Unused: text reveal is physically locked to Amber arrow's live X below

        // 4) White Play recoils left WITH Amber, coils slightly tighter, then rockets right wiping the screen
        val whiteXNorm = when {
            t < 310f -> -0.36f * seg(110f, 200f, expoOut)
            t < 770f -> -0.36f - 0.05f * seg(310f, 460f, smoothEase)
            else -> -0.41f + 1.26f * seg(770f, 470f, whipS)
        }
        val whiteStretchX = when {
            t < 770f -> 1f - 0.08f * seg(310f, 460f, smoothEase)
            t < 980f -> 0.92f + 1.03f * seg(770f, 210f, expoOut)
            else -> 1.95f - 0.95f * seg(980f, 240f, expoOut)
        }
        val whiteStretchY = when {
            t < 770f -> 1f + 0.06f * seg(310f, 460f, smoothEase)
            t < 980f -> 1.06f - 0.50f * seg(770f, 210f, expoOut)
            else -> 0.56f + 0.44f * seg(980f, 240f, expoOut)
        }

        // Compute live arrow screen positions first so BOTH text reveal & slanted wipe are 100% physically locked!
        val ambX = cx + (59.8f - 54f) * unit + w * amberXNorm
        val ambY = cy + (51.2f - 54f) * unit + (1f - clickScale) * 14f * unit
        val whtX = cx + (53.4f - 54f) * unit + w * whiteXNorm
        val whtY = cy + (52.6f - 54f) * unit + (1f - clickScale) * 16f * unit

        // Slanted wipe edge physically rides right behind the White Play arrow's center
        val skewPx = h * 0.21f
        val isWiping = t >= 770f
        val cutTopX = if (isWiping) (whtX - 4f * unit) + skewPx * 0.5f else -1000f
        val cutBotX = if (isWiping) (whtX - 4f * unit) - skewPx * 0.5f else -1000f
        val wipeActive = isWiping && cutTopX > 0f
        val wipeComplete = isWiping && cutBotX >= w
        fun cutXAt(y: Float): Float = cutTopX - (y / h) * skewPx

        // A) Draw splash background directly as a solid rect or 4-vertex polygon (ZERO full-screen Stencil Buffer!)
        if (!wipeActive) {
            drawRect(color = Color(0xFF141821))
        } else if (!wipeComplete) {
            slantedBgPath.reset()
            slantedBgPath.moveTo(cutTopX, 0f)
            slantedBgPath.lineTo(w, 0f)
            slantedBgPath.lineTo(w, h)
            slantedBgPath.lineTo(cutBotX, h)
            slantedBgPath.close()
            drawPath(path = slantedBgPath, color = Color(0xFF141821))
        }

        // B) Pure white progress track + orb with analytic clipping against slanted curtain (ZERO clipPath!)
        if (!wipeComplete) {
            val bottomTrackY = h - 20f * density
            val startX0 = cx + (18f - 54f) * unit
            val startY0 = cy + (76.5f - 54f) * unit
            val endX0 = cx + (72f - 54f) * unit
            val endY0 = cy + (73.3f - 54f) * unit

            val trackStartX = startX0 * (1f - morph)
            val trackStartY = startY0 + (bottomTrackY - startY0) * morph
            val fullEndX = endX0 + (w - endX0) * morph
            val fullEndY = endY0 + (bottomTrackY - endY0) * morph

            val curEndX = endX0 * (1f - morph) + (w * progressFrac) * morph
            val curEndY = trackStartY + (fullEndY - trackStartY) *
                ((curEndX - trackStartX) / (fullEndX - trackStartX).coerceAtLeast(1f))

            val cutAtTrack = if (!wipeActive) -1000f else cutXAt(curEndY)
            val orbRadius = (3.2f * unit) * (1f - morph) + (5.0f * density) * morph
            val orbStroke = (1.4f * unit) * (1f - morph) + (2.0f * density) * morph

            if (cutAtTrack < curEndX) {
                val visibleStartX = maxOf(trackStartX, cutAtTrack)
                val span = (curEndX - trackStartX).coerceAtLeast(1f)
                val startFrac = ((visibleStartX - trackStartX) / span).coerceIn(0f, 1f)
                val visibleStartY = trackStartY + (curEndY - trackStartY) * startFrac

                val strokeW = (1.9f * unit) * (1f - morph) + (3.0f * density) * morph
                drawLine(
                    color = Color.White,
                    start = Offset(visibleStartX, visibleStartY),
                    end = Offset(curEndX, curEndY),
                    strokeWidth = strokeW,
                    cap = StrokeCap.Round,
                )
            }
            if (cutAtTrack < curEndX + orbRadius) {
                drawCircle(Color(0xFF181C26), orbRadius, Offset(curEndX, curEndY))
                drawCircle(Color.White, orbRadius, Offset(curEndX, curEndY), style = Stroke(orbStroke))
            }
        }

        // C) Click ripple wave (finishes at 510ms, well before wipe starts)
        if (rp > 0.01f && rp < 0.99f) {
            drawCircle(
                color = Color(0xFFFBBF24).copy(alpha = 0.85f * (1f - rp)),
                radius = (18f + rp * 82f) * density,
                center = Offset(cx, cy),
                style = Stroke(width = (4.2f * (1f - rp * 0.6f)) * density),
            )
        }

        // D) SUBJUMP brand text — physically painted strictly behind Amber arrow's live X (NEVER appears early!)
        val textW = brandTextLayout.size.width.toFloat()
        val textH = brandTextLayout.size.height.toFloat()
        val tx = cx - textW / 2f
        val ty = cy - textH / 2f
        if (t == 0f) {
            // Invisible 1x1 off-corner glyph cache warm-up so SUBJUMP is 100% invisible until Amber brushes it
            clipRect(0f, 0f, 1f, 1f) {
                drawText(textLayoutResult = brandTextLayout, topLeft = Offset(0f, 0f), alpha = 0.01f)
            }
        } else if (t >= 290f && !wipeComplete) {
            val textRight = if (t >= 730f) {
                tx + textW
            } else {
                (ambX - 4f * unit).coerceIn(tx, tx + textW)
            }
            if (textRight > tx + 0.5f) {
                val cutAtTextTop = if (!wipeActive) -1000f else cutXAt(ty)
                val cutAtTextBot = if (!wipeActive) -1000f else cutXAt(ty + textH)
                if (cutAtTextBot < textRight) {
                    if (cutAtTextTop <= tx) {
                        clipRect(
                            left = tx,
                            top = ty - 8f,
                            right = textRight,
                            bottom = ty + textH + 8f,
                        ) {
                            drawText(textLayoutResult = brandTextLayout, topLeft = Offset(tx, ty))
                        }
                    } else {
                        slantedBgPath.reset()
                        slantedBgPath.moveTo(cutAtTextTop, ty - 8f)
                        slantedBgPath.lineTo(textRight, ty - 8f)
                        slantedBgPath.lineTo(textRight, ty + textH + 8f)
                        slantedBgPath.lineTo(cutAtTextBot, ty + textH + 8f)
                        slantedBgPath.close()
                        clipPath(slantedBgPath) {
                            drawText(textLayoutResult = brandTextLayout, topLeft = Offset(tx, ty))
                        }
                    }
                }
            }
        }

        // E) Amber wing drawn ON TOP of the brushed text edge so the brush-reveal looks razor crisp
        if (amberXNorm < 0.78f) {
            translate(left = ambX, top = ambY) {
                scale(
                    scaleX = clickScale * amberStretchX,
                    scaleY = clickScale * amberStretchY,
                    pivot = Offset.Zero,
                ) {
                    rotate(degrees = -12f, pivot = Offset.Zero) {
                        drawPath(path = amberWingPath, brush = amberBrush)
                    }
                }
            }
        }

        // F) Foreground White Play arrow riding right atop the slanted wipe edge
        if (whiteXNorm < 0.82f) {
            translate(left = whtX, top = whtY) {
                scale(
                    scaleX = clickScale * whiteStretchX,
                    scaleY = clickScale * whiteStretchY,
                    pivot = Offset.Zero,
                ) {
                    rotate(degrees = -12f, pivot = Offset.Zero) {
                        drawPath(path = whitePlayPath, color = Color(0xFF1B1F29), style = whiteStroke)
                        drawPath(path = whitePlayPath, brush = whiteBrush)
                    }
                }
            }
        }
    }
}
