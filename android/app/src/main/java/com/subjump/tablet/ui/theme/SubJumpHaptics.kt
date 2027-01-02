package com.subjump.tablet.ui.theme

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.HapticFeedbackConstants
import android.view.SoundEffectConstants
import android.view.View
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * Unified tactile haptics engine for SubJump Tablet.
 * - Uses modern VibrationEffect primitives (API 30+) / predefined effects (API 29+) when a hardware
 *   vibration motor is present, paired with View.performHapticFeedback fallbacks.
 * - Respects user preference toggles (`hapticsEnabled`, `tactileSoundEnabled`) and transparently
 *   exposes `hasHardwareVibrator(context)` so motorless tablets can pair tactile micro-motion with
 *   optional crisp mechanical click sounds.
 */
object SubJumpHaptics {
    var enabled by mutableStateOf(true)
    var tactileSoundEnabled by mutableStateOf(false)

    @Volatile
    private var cachedHasVibrator: Boolean? = null

    fun hasHardwareVibrator(context: Context): Boolean {
        cachedHasVibrator?.let { return it }
        val result = runCatching { resolveVibrator(context)?.hasVibrator() == true }.getOrDefault(false)
        cachedHasVibrator = result
        return result
    }

    private fun resolveVibrator(context: Context): Vibrator? {
        val appCtx = context.applicationContext
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val vm = appCtx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            vm?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            appCtx.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    /** Crisp light detent for toggles, word taps, and list actions. */
    fun tick(view: View) {
        if (!enabled) return
        val fired = vibrateHardware(view.context, HapticProfile.TICK)
        if (!fired) {
            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
        }
        if (tactileSoundEnabled) {
            runCatching { view.playSoundEffect(SoundEffectConstants.CLICK) }
        }
    }

    /** Apple Alarm / Picker wheel notch tick fired on every step crossing. */
    fun wheelDetent(view: View) {
        if (!enabled) return
        val fired = vibrateHardware(view.context, HapticProfile.WHEEL_DETENT)
        if (!fired) {
            val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
            } else {
                HapticFeedbackConstants.CLOCK_TICK
            }
            view.performHapticFeedback(constant)
        }
        if (tactileSoundEnabled) {
            runCatching { view.playSoundEffect(SoundEffectConstants.CLICK) }
        }
    }

    /** Punchy tactile click for Play/Pause, Prev/Next Cue, Replay, and primary actions. */
    fun playImpact(view: View) {
        if (!enabled) return
        val fired = vibrateHardware(view.context, HapticProfile.PLAY_IMPACT)
        if (!fired) {
            val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.CONFIRM
            } else {
                HapticFeedbackConstants.CONTEXT_CLICK
            }
            view.performHapticFeedback(constant)
        }
        if (tactileSoundEnabled) {
            runCatching { view.playSoundEffect(SoundEffectConstants.CLICK) }
        }
    }

    /** Celebratory crisp double-tap for vocabulary save, daily pass, or graduation. */
    fun confirm(view: View) {
        if (!enabled) return
        val fired = vibrateHardware(view.context, HapticProfile.CONFIRM)
        if (!fired) {
            val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.CONFIRM
            } else {
                HapticFeedbackConstants.CONTEXT_CLICK
            }
            view.performHapticFeedback(constant)
        }
        if (tactileSoundEnabled) {
            runCatching { view.playSoundEffect(SoundEffectConstants.CLICK) }
        }
    }

    /** Subtle negative pulse for "Don't know" or invalid action. */
    fun reject(view: View) {
        if (!enabled) return
        val fired = vibrateHardware(view.context, HapticProfile.REJECT)
        if (!fired) {
            val constant = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                HapticFeedbackConstants.REJECT
            } else {
                HapticFeedbackConstants.LONG_PRESS
            }
            view.performHapticFeedback(constant)
        }
    }

    private enum class HapticProfile {
        TICK,
        WHEEL_DETENT,
        PLAY_IMPACT,
        CONFIRM,
        REJECT,
    }

    private fun vibrateHardware(context: Context, profile: HapticProfile): Boolean {
        if (!hasHardwareVibrator(context)) return false
        val vibrator = resolveVibrator(context) ?: return false
        return runCatching {
            val effect = buildVibrationEffect(vibrator, profile)
            if (effect != null) {
                vibrator.vibrate(effect)
                true
            } else {
                false
            }
        }.getOrDefault(false)
    }

    private fun buildVibrationEffect(vibrator: Vibrator, profile: HapticProfile): VibrationEffect? {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val supportsTick = vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_TICK)
            val supportsClick = vibrator.areAllPrimitivesSupported(VibrationEffect.Composition.PRIMITIVE_CLICK)
            if (supportsTick && supportsClick) {
                val comp = VibrationEffect.startComposition()
                when (profile) {
                    HapticProfile.TICK -> comp.addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.55f)
                    HapticProfile.WHEEL_DETENT -> comp.addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.42f)
                    HapticProfile.PLAY_IMPACT -> comp.addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.85f)
                    HapticProfile.CONFIRM -> comp
                        .addPrimitive(VibrationEffect.Composition.PRIMITIVE_TICK, 0.6f)
                        .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.9f, 55)
                    HapticProfile.REJECT -> comp
                        .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.7f)
                        .addPrimitive(VibrationEffect.Composition.PRIMITIVE_CLICK, 0.55f, 70)
                }
                return comp.compose()
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            return when (profile) {
                HapticProfile.TICK, HapticProfile.WHEEL_DETENT ->
                    VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                HapticProfile.PLAY_IMPACT ->
                    VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                HapticProfile.CONFIRM ->
                    VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK)
                HapticProfile.REJECT ->
                    VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
            }
        }
        return when (profile) {
            HapticProfile.TICK -> VibrationEffect.createOneShot(12L, 90)
            HapticProfile.WHEEL_DETENT -> VibrationEffect.createOneShot(8L, 75)
            HapticProfile.PLAY_IMPACT -> VibrationEffect.createOneShot(22L, 175)
            HapticProfile.CONFIRM -> VibrationEffect.createWaveform(longArrayOf(0, 14, 48, 22), intArrayOf(0, 120, 0, 200), -1)
            HapticProfile.REJECT -> VibrationEffect.createWaveform(longArrayOf(0, 18, 55, 18), intArrayOf(0, 150, 0, 130), -1)
        }
    }
}
