package com.subjump.tablet.ui.theme

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.MotionProfile

/**
 * Per-theme 120Hz spring physics profile so each theme feels physically distinct under touch,
 * scroll, focus transitions, and flashcard flips.
 */
@Immutable
data class ThemeMotionSpec(
    val pressDamping: Float,
    val pressStiffness: Float,
    val pressedScale: Float,
    val heroDamping: Float,
    val heroStiffness: Float,
    val popDamping: Float,
    val popStiffness: Float,
    val slideDamping: Float,
    val slideStiffness: Float,
    val scrollDamping: Float,
    val scrollStiffness: Float,
    val focusDamping: Float,
    val focusStiffness: Float,
    val flipDamping: Float,
    val flipStiffness: Float,
)

/**
 * Per-theme geometric rhythm & surface elevation profile.
 */
@Immutable
data class ThemeShapeSpec(
    val cardCornerDp: Dp,
    val controlCornerDp: Dp,
    val cueCornerDp: Dp,
    val cardElevationDp: Dp,
    val accentBarWidthDp: Dp,
    val overlayRadiusPx: Int,
)

@Immutable
data class SubJumpPalette(
    val theme: AppColorTheme,
    val isLight: Boolean,
    val canvas: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val surfaceHighlight: Color,
    val popoverSurface: Color,
    val scrim: Color,
    val border: Color,
    val borderStrong: Color,
    val accent: Color,
    val accentSecondary: Color,
    val accentOn: Color,
    val accentSoft: Color,
    val accentBorder: Color,
    val savedWordBg: Color,
    val savedWordBorder: Color,
    val speakingWordBg: Color,
    val speakingWordText: Color,
    val textPrimary: Color,
    val textSecondary: Color,
    val textMuted: Color,
    val textDim: Color,
    val cuePastText: Color,
    val cueUpcomingText: Color,
    val cueTranslationActive: Color,
    val danger: Color,
    val dangerSoft: Color,
    val warning: Color,
    val warningSoft: Color,
    val success: Color,
    val successSoft: Color,
    val shimmerBase: Color,
    val shimmerHighlight: Color,
    val motion: ThemeMotionSpec,
    val shape: ThemeShapeSpec,
    // Holistic WebView & In-Player Overlay CSS tokens synced to GeckoView bridge
    val webCanvasCss: String,
    val webSurfaceCss: String,
    val webElevatedCss: String,
    val webTextPrimaryCss: String,
    val webTextSecondaryCss: String,
    val webBorderCss: String,
    val webChipBgCss: String,
    val webAccentCss: String,
    val webAccentSecondaryCss: String,
    val webAccentOnCss: String,
    val webOverlayBgCss: String,
    val webOverlayBorderCss: String,
    val webOverlayGlowCss: String,
    val webOverlayWordBgCss: String,
    val webOverlayWordLineCss: String,
    val webOverlayMotionCss: String,
) {
    // Pre-computed brushes: zero per-frame Brush allocations during 120Hz draw passes.
    val accentGradient: Brush = Brush.horizontalGradient(listOf(accent, accentSecondary))
    val verticalAccentGradient: Brush = Brush.verticalGradient(listOf(accent, accentSecondary))
    val accentLinearGradient: Brush = Brush.linearGradient(listOf(accent, accentSecondary))
}

fun paletteForTheme(theme: AppColorTheme): SubJumpPalette = when (theme) {
    AppColorTheme.OBSIDIAN -> SubJumpPalette(
        theme = theme,
        isLight = false,
        canvas = Color(0xFF121211),
        surface = Color(0xFF1A1A19),
        surfaceElevated = Color(0xFF252524),
        surfaceHighlight = Color(0xFF323230),
        popoverSurface = Color(0xFF242422),
        scrim = Color(0x6E000000),
        border = Color(0xFF333331),
        borderStrong = Color(0xFF494946),
        accent = Color(0xFFFF9B69),
        accentSecondary = Color(0xFFFFB477),
        accentOn = Color(0xFF121211),
        accentSoft = Color(0x1CFF9761),
        accentBorder = Color(0x61FF9761),
        savedWordBg = Color(0x2BFBBF24),
        savedWordBorder = Color(0x73FBBF24),
        speakingWordBg = Color(0x38FF9761),
        speakingWordText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFFF6F5F1),
        textSecondary = Color(0xFFBFBEBA),
        textMuted = Color(0xFF9E9D99),
        textDim = Color(0xFF777671),
        cuePastText = Color(0xFFDAD9D5),
        cueUpcomingText = Color(0xFFB2B1AD),
        cueTranslationActive = Color(0xFFD9D7D1),
        danger = Color(0xFFF87171),
        dangerSoft = Color(0x22F87171),
        warning = Color(0xFFFBBF24),
        warningSoft = Color(0x22FBBF24),
        success = Color(0xFF34D399),
        successSoft = Color(0x2234D399),
        shimmerBase = Color(0xFF1F1F1E),
        shimmerHighlight = Color(0xFF2D2D2C),
        motion = ThemeMotionSpec(
            pressDamping = 0.98f,
            pressStiffness = 640f,
            pressedScale = 0.975f,
            heroDamping = 0.64f,
            heroStiffness = 560f,
            popDamping = 0.70f,
            popStiffness = 580f,
            slideDamping = 0.82f,
            slideStiffness = 540f,
            scrollDamping = 0.94f,
            scrollStiffness = 210f,
            focusDamping = 0.88f,
            focusStiffness = 270f,
            flipDamping = 0.84f,
            flipStiffness = 380f,
        ),
        shape = ThemeShapeSpec(
            cardCornerDp = 14.dp,
            controlCornerDp = 10.dp,
            cueCornerDp = 11.dp,
            cardElevationDp = 2.dp,
            accentBarWidthDp = 3.dp,
            overlayRadiusPx = 11,
        ),
        webCanvasCss = "#121211",
        webSurfaceCss = "#1a1a19",
        webElevatedCss = "#252524",
        webTextPrimaryCss = "#f6f5f1",
        webTextSecondaryCss = "#aaa9a4",
        webBorderCss = "rgba(255, 255, 255, 0.10)",
        webChipBgCss = "#252524",
        webAccentCss = "#ff9b69",
        webAccentSecondaryCss = "#ffb477",
        webAccentOnCss = "#121211",
        webOverlayBgCss = "rgba(18, 18, 17, 0.86)",
        webOverlayBorderCss = "transparent",
        webOverlayGlowCss = "none",
        webOverlayWordBgCss = "rgba(255, 155, 105, 0.27)",
        webOverlayWordLineCss = "#ff9b69",
        webOverlayMotionCss = "ease-out",
    )

    AppColorTheme.OCEAN -> SubJumpPalette(
        theme = theme,
        isLight = false,
        canvas = Color(0xFF040B14),
        surface = Color(0xFF091524),
        surfaceElevated = Color(0xFF102238),
        surfaceHighlight = Color(0xFF18314F),
        popoverSurface = Color(0xF50B1B2E),
        scrim = Color(0x7002070E),
        border = Color(0xFF19324E),
        borderStrong = Color(0xFF2B527B),
        accent = Color(0xFF38BDF8),
        accentSecondary = Color(0xFF2DD4BF),
        accentOn = Color(0xFF031424),
        accentSoft = Color(0x2838BDF8),
        accentBorder = Color(0x7A38BDF8),
        savedWordBg = Color(0x2CFBBF24),
        savedWordBorder = Color(0x78FBBF24),
        speakingWordBg = Color(0x4238BDF8),
        speakingWordText = Color(0xFFFFFFFF),
        textPrimary = Color(0xFFF0F9FF),
        textSecondary = Color(0xFF93B4D1),
        textMuted = Color(0xFF86A5BE),
        textDim = Color(0xFF3E5B78),
        cuePastText = Color(0xFFC8E0F4),
        cueUpcomingText = Color(0xFF7FA0BF),
        cueTranslationActive = Color(0xFFB9DCF5),
        danger = Color(0xFFFF7B72),
        dangerSoft = Color(0x26FF7B72),
        warning = Color(0xFFF2CC60),
        warningSoft = Color(0x26F2CC60),
        success = Color(0xFF2DD4BF),
        successSoft = Color(0x262DD4BF),
        shimmerBase = Color(0xFF0B1A2B),
        shimmerHighlight = Color(0xFF17314D),
        motion = ThemeMotionSpec(
            pressDamping = 0.94f,
            pressStiffness = 430f,
            pressedScale = 0.975f,
            heroDamping = 0.42f,
            heroStiffness = 400f,
            popDamping = 0.50f,
            popStiffness = 440f,
            slideDamping = 0.64f,
            slideStiffness = 380f,
            scrollDamping = 0.84f,
            scrollStiffness = 148f,
            focusDamping = 0.72f,
            focusStiffness = 195f,
            flipDamping = 0.68f,
            flipStiffness = 290f,
        ),
        shape = ThemeShapeSpec(
            cardCornerDp = 20.dp,
            controlCornerDp = 14.dp,
            cueCornerDp = 16.dp,
            cardElevationDp = 4.dp,
            accentBarWidthDp = 4.dp,
            overlayRadiusPx = 16,
        ),
        webCanvasCss = "#040b14",
        webSurfaceCss = "#091524",
        webElevatedCss = "#102238",
        webTextPrimaryCss = "#f0f9ff",
        webTextSecondaryCss = "#8eb0cf",
        webBorderCss = "rgba(56, 189, 248, 0.18)",
        webChipBgCss = "#0f2034",
        webAccentCss = "#38bdf8",
        webAccentSecondaryCss = "#2dd4bf",
        webAccentOnCss = "#031424",
        webOverlayBgCss = "linear-gradient(135deg, rgba(10, 26, 46, 0.86), rgba(6, 20, 34, 0.90))",
        webOverlayBorderCss = "transparent",
        webOverlayGlowCss = "none",
        webOverlayWordBgCss = "rgba(56, 189, 248, 0.32)",
        webOverlayWordLineCss = "#2dd4bf",
        webOverlayMotionCss = "ease-out",
    )

    AppColorTheme.PAPER -> SubJumpPalette(
        theme = theme,
        isLight = true,
        canvas = Color(0xFFF3EDE2),
        surface = Color(0xFFFAF6EE),
        surfaceElevated = Color(0xFFFFFDFA),
        surfaceHighlight = Color(0xFFE9E0D1),
        popoverSurface = Color(0xFCFFFDF9),
        scrim = Color(0x451C1917),
        border = Color(0xFFDFD6C7),
        borderStrong = Color(0xFFC5B9A5),
        accent = Color(0xFFA63812),
        accentSecondary = Color(0xFFAA471B),
        accentOn = Color(0xFFFFFBF7),
        accentSoft = Color(0x1AA63812),
        accentBorder = Color(0x52A63812),
        savedWordBg = Color(0x3DF59E0B),
        savedWordBorder = Color(0x90D97706),
        speakingWordBg = Color(0x24A63812),
        speakingWordText = Color(0xFF7C2D12),
        textPrimary = Color(0xFF1C1917),
        textSecondary = Color(0xFF57534E),
        textMuted = Color(0xFF69635D),
        textDim = Color(0xFFA8A29E),
        cuePastText = Color(0xFF44403C),
        cueUpcomingText = Color(0xFF78716C),
        cueTranslationActive = Color(0xFF44403C),
        danger = Color(0xFFDC2626),
        dangerSoft = Color(0x1ADC2626),
        warning = Color(0xFFAA471B),
        warningSoft = Color(0x1ED97706),
        success = Color(0xFF059669),
        successSoft = Color(0x1C059669),
        shimmerBase = Color(0xFFE6DDD0),
        shimmerHighlight = Color(0xFFF6F1E7),
        motion = ThemeMotionSpec(
            pressDamping = 1.0f,
            pressStiffness = 520f,
            pressedScale = 0.975f,
            heroDamping = 0.72f,
            heroStiffness = 480f,
            popDamping = 0.78f,
            popStiffness = 500f,
            slideDamping = 0.86f,
            slideStiffness = 480f,
            scrollDamping = 0.94f,
            scrollStiffness = 185f,
            focusDamping = 0.90f,
            focusStiffness = 240f,
            flipDamping = 0.86f,
            flipStiffness = 340f,
        ),
        shape = ThemeShapeSpec(
            cardCornerDp = 12.dp,
            controlCornerDp = 9.dp,
            cueCornerDp = 10.dp,
            cardElevationDp = 1.5.dp,
            accentBarWidthDp = 3.dp,
            overlayRadiusPx = 10,
        ),
        // Full seamless Warm Paper light styling inside YouTube Home/Feed!
        webCanvasCss = "#f3ede2",
        webSurfaceCss = "#faf6ee",
        webElevatedCss = "#fffdfa",
        webTextPrimaryCss = "#1c1917",
        webTextSecondaryCss = "#57534e",
        webBorderCss = "rgba(28, 25, 23, 0.11)",
        webChipBgCss = "#e8dfd0",
        webAccentCss = "#a63812",
        webAccentSecondaryCss = "#aa471b",
        webAccentOnCss = "#fffbf7",
        webOverlayBgCss = "linear-gradient(180deg, rgba(32, 26, 22, 0.86), rgba(20, 16, 13, 0.90))",
        webOverlayBorderCss = "transparent",
        webOverlayGlowCss = "none",
        webOverlayWordBgCss = "rgba(245, 158, 11, 0.32)",
        webOverlayWordLineCss = "#fbbf24",
        webOverlayMotionCss = "ease-out",
    )
}

/**
 * Snapshot-reactive design token accessor for SubJump Tablet.
 * Backed by Compose State so BOTH `@Composable` trees and GPU `Modifier.drawBehind` phases
 * read the same palette and geometry.
 */
object SubJumpColors {
    internal var current by mutableStateOf(paletteForTheme(AppColorTheme.OBSIDIAN))

    val Theme: AppColorTheme get() = current.theme
    val IsLight: Boolean get() = current.isLight

    val Canvas: Color get() = current.canvas
    val Surface: Color get() = current.surface
    val SurfaceElevated: Color get() = current.surfaceElevated
    val SurfaceHighlight: Color get() = current.surfaceHighlight
    val PopoverSurface: Color get() = current.popoverSurface
    val Scrim: Color get() = current.scrim
    val Border: Color get() = current.border
    val BorderStrong: Color get() = current.borderStrong

    val Accent: Color get() = current.accent
    val AccentSecondary: Color get() = current.accentSecondary
    val AccentOn: Color get() = current.accentOn
    val AccentSoft: Color get() = current.accentSoft
    val AccentBorder: Color get() = current.accentBorder


    val SavedWordBg: Color get() = current.savedWordBg
    val SavedWordBorder: Color get() = current.savedWordBorder
    val SpeakingWordBg: Color get() = current.speakingWordBg
    val SpeakingWordText: Color get() = current.speakingWordText

    val Danger: Color get() = current.danger
    val DangerSoft: Color get() = current.dangerSoft
    val Warning: Color get() = current.warning
    val WarningSoft: Color get() = current.warningSoft
    val Success: Color get() = current.success
    val SuccessSoft: Color get() = current.successSoft

    val TextPrimary: Color get() = current.textPrimary
    val TextSecondary: Color get() = current.textSecondary
    val TextMuted: Color get() = current.textMuted
    val TextDim: Color get() = current.textDim

    val CuePastText: Color get() = current.cuePastText
    val CueUpcomingText: Color get() = current.cueUpcomingText
    val CueTranslationActive: Color get() = current.cueTranslationActive

    val ShimmerBase: Color get() = current.shimmerBase
    val ShimmerHighlight: Color get() = current.shimmerHighlight
}

/**
 * Shared component shapes and accent brushes.
 */
object SubJumpStyle {
    val CardCorner: Dp get() = SubJumpColors.current.shape.cardCornerDp
    val ControlCorner: Dp get() = SubJumpColors.current.shape.controlCornerDp
    val CueCorner: Dp get() = SubJumpColors.current.shape.cueCornerDp
    val CardElevation: Dp get() = SubJumpColors.current.shape.cardElevationDp
    val AccentBarWidth: Dp get() = SubJumpColors.current.shape.accentBarWidthDp

    val AccentGradient: Brush get() = SubJumpColors.current.accentGradient
    val VerticalAccentGradient: Brush get() = SubJumpColors.current.verticalAccentGradient
    val AccentLinearGradient: Brush get() = SubJumpColors.current.accentLinearGradient
}

private fun buildMaterialColorScheme(p: SubJumpPalette): ColorScheme =
    if (p.isLight) {
        lightColorScheme(
            primary = p.accent,
            onPrimary = p.accentOn,
            primaryContainer = p.surfaceHighlight,
            onPrimaryContainer = p.textPrimary,
            secondary = p.accentSecondary,
            onSecondary = p.accentOn,
            secondaryContainer = p.surfaceElevated,
            onSecondaryContainer = p.textPrimary,
            tertiary = p.textSecondary,
            onTertiary = p.canvas,
            background = p.canvas,
            onBackground = p.textPrimary,
            surface = p.surface,
            onSurface = p.textPrimary,
            surfaceVariant = p.surfaceElevated,
            onSurfaceVariant = p.textSecondary,
            outline = p.borderStrong,
            outlineVariant = p.border,
            error = p.danger,
        )
    } else {
        darkColorScheme(
            primary = p.accent,
            onPrimary = p.accentOn,
            primaryContainer = p.surfaceHighlight,
            onPrimaryContainer = p.textPrimary,
            secondary = p.accentSecondary,
            onSecondary = p.accentOn,
            secondaryContainer = p.surfaceElevated,
            onSecondaryContainer = p.textPrimary,
            tertiary = p.textSecondary,
            onTertiary = p.canvas,
            background = p.canvas,
            onBackground = p.textPrimary,
            surface = p.surface,
            onSurface = p.textPrimary,
            surfaceVariant = p.surfaceElevated,
            onSurfaceVariant = p.textSecondary,
            outline = p.border,
            outlineVariant = p.borderStrong,
            error = p.danger,
        )
    }

val TabularNumTextStyle = TextStyle(
    fontFamily = FontFamily.SansSerif,
    fontFeatureSettings = "tnum",
)

private val SubJumpTypography = Typography(
    headlineMedium = TextStyle(
        fontSize = 26.sp,
        lineHeight = 33.sp,
        fontWeight = FontWeight.Bold,
        letterSpacing = (-0.4).sp,
    ),
    headlineSmall = TextStyle(
        fontSize = 21.sp,
        lineHeight = 28.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = (-0.3).sp,
    ),
    titleMedium = TextStyle(
        fontSize = 16.sp,
        lineHeight = 22.sp,
        fontWeight = FontWeight.SemiBold,
        letterSpacing = (-0.15).sp,
    ),
    bodyLarge = TextStyle(
        fontSize = 16.sp,
        lineHeight = 24.sp,
        fontWeight = FontWeight.Normal,
        letterSpacing = (-0.1).sp,
    ),
    bodyMedium = TextStyle(
        fontSize = 14.sp,
        lineHeight = 21.sp,
        fontWeight = FontWeight.Normal,
    ),
    labelMedium = TextStyle(
        fontSize = 12.sp,
        lineHeight = 16.sp,
        fontWeight = FontWeight.Medium,
        fontFeatureSettings = "tnum",
    ),
)

@Composable
fun SubJumpTheme(
    colorTheme: AppColorTheme = AppColorTheme.OBSIDIAN,
    motionProfile: MotionProfile = MotionProfile.RICH,
    hapticsEnabled: Boolean = true,
    tactileSoundEnabled: Boolean = false,
    content: @Composable () -> Unit,
) {
    val target = remember(colorTheme) { paletteForTheme(colorTheme) }
    val materialScheme = remember(target) { buildMaterialColorScheme(target) }
    // Commit all colors, motion profile, haptics, and metrics together. Gecko also switches palettes in one frame.
    SubJumpColors.current = target
    SubJumpMotion.profile = motionProfile
    SubJumpHaptics.enabled = hapticsEnabled
    SubJumpHaptics.tactileSoundEnabled = tactileSoundEnabled

    MaterialTheme(
        colorScheme = materialScheme,
        typography = SubJumpTypography,
        content = content,
    )
}
