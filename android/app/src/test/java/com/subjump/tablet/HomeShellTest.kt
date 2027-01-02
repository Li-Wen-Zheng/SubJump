package com.subjump.tablet

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.SubtitleSizes
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.LastWatchedVideo
import com.subjump.tablet.ui.components.HomeNavDestination
import com.subjump.tablet.ui.theme.paletteForTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HomeShellTest {
    @Test
    fun navigationRecognizesOnlyActualFeedRoutes() {
        HomeNavDestination.entries.forEach {
            assertEquals(it, HomeNavDestination.fromWebPath(it.path))
        }
        assertEquals(HomeNavDestination.DISCOVER, HomeNavDestination.fromWebPath("/?app=desktop"))
        assertEquals(HomeNavDestination.HISTORY, HomeNavDestination.fromWebPath("/feed/history/?q=abc"))
        assertEquals(HomeNavDestination.WATCH_LATER, HomeNavDestination.fromWebPath("/playlist?index=1&list=WL#top"))
        assertNull(HomeNavDestination.fromWebPath("/playlist?list=WL123"))
        assertNull(HomeNavDestination.fromWebPath("/results?search_query=list=WL"))
        assertNull(HomeNavDestination.fromWebPath("/feed/history-other"))
    }

    @Test
    fun resumeHandlesOldRecordsLiveStreamsAndSeekBounds() {
        val old = LastWatchedVideo("id", "title", 12.0)
        assertNull(old.progress)
        assertNull(old.copy(durationSec = Double.POSITIVE_INFINITY).progress)
        assertEquals(0.25f, old.copy(durationSec = 48.0).progress)
        assertEquals(1f, old.copy(durationSec = 10.0).progress)
        assertEquals(0f, old.copy(durationSec = 10.0, timestampSec = -1.0).progress)
    }

    @Test
    fun legacySizesSeedBothOrientationsThenChangeIndependently() {
        val old = AppSettings(landscapeSizes = SubtitleSizes(17f, 23f))
        assertEquals(old.sizes(true), old.sizes(false))
        val edited = old.withSizes(false) { it.copy(overlayPx = 30f) }
            .withSizes(true) { it.copy(sidebarSp = 20f) }
        assertEquals(SubtitleSizes(17f, 30f), edited.sizes(false))
        assertEquals(SubtitleSizes(20f, 23f), edited.sizes(true))
        assertEquals(SubtitleSizes(13f, 34f), edited.withSizes(false) { SubtitleSizes(6f, 55f) }.sizes(false))
    }

    @Test
    fun colorThemesAreTrimmedToThreeAndLegacyCodesMigrate() {
        assertEquals(3, AppColorTheme.entries.size)
        assertEquals(listOf(AppColorTheme.OBSIDIAN, AppColorTheme.OCEAN, AppColorTheme.PAPER), AppColorTheme.entries)
        assertEquals(AppColorTheme.OBSIDIAN, AppColorTheme.fromCode("amber"))
        assertEquals(AppColorTheme.OBSIDIAN, AppColorTheme.fromCode("violet"))
        assertEquals(AppColorTheme.PAPER, AppColorTheme.fromCode("emerald"))
        assertEquals(AppColorTheme.OCEAN, AppColorTheme.fromCode("ocean"))
    }

    @Test
    fun homeTextHasEnoughContrastInEveryTheme() {
        fun checkText(fg: Color, bg: Color) {
            val a = fg.luminance()
            val b = bg.luminance()
            val ratio = (maxOf(a, b) + 0.05f) / (minOf(a, b) + 0.05f)
            assertTrue("$fg on $bg has contrast $ratio", ratio >= 4.5f)
        }
        AppColorTheme.entries.forEach {
            val p = paletteForTheme(it)
            checkText(p.textMuted, p.surfaceElevated)
            checkText(p.textSecondary, p.canvas)
            checkText(p.accent, p.accentSoft.compositeOver(p.surface))
            checkText(p.accentOn, p.accent)
            checkText(p.accentOn, p.accentSecondary)
        }
    }

    @Test
    fun nativeAndFeedCanvasAgreeAndPressMotionIsRestrained() {
        AppColorTheme.entries.forEach {
            val palette = paletteForTheme(it)
            assertEquals(palette.canvas.toArgb() and 0xffffff, palette.webCanvasCss.drop(1).toInt(16))
            assertTrue(palette.motion.pressedScale in 0.97f..1f)
            assertTrue(palette.motion.pressDamping >= 0.9f)
        }
    }
}
