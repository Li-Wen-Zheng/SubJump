package com.subjump.tablet.viewmodel

import com.subjump.tablet.data.ApiKeyCipher
import com.subjump.tablet.data.SettingsStore
import com.subjump.tablet.model.LastWatchedVideo
import com.subjump.tablet.model.PlaybackState
import com.subjump.tablet.model.SubtitleTranslateEngine
import com.subjump.tablet.network.AiApiClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SubJumpImprovementsTest {

    @Test
    fun normalizeLoopRange_clampsAndOrdersStartAndEnd() {
        assertNull(SubJumpViewModel.normalizeLoopRange(0, 1, 0))
        assertEquals(2 to 5, SubJumpViewModel.normalizeLoopRange(2, 5, 10))
        assertEquals(2 to 5, SubJumpViewModel.normalizeLoopRange(5, 2, 10))
        assertEquals(3 to 3, SubJumpViewModel.normalizeLoopRange(3, -1, 10))
        assertEquals(0 to 9, SubJumpViewModel.normalizeLoopRange(-4, 99, 10))
    }

    @Test
    fun playbackState_reportsSingleAndMultiCueLoopRangeAccurately() {
        val single = PlaybackState(loopCue = true, loopCueIndex = 4, loopCueEndIndex = 4)
        assertEquals(4, single.effectiveLoopEndIndex)
        assertFalse(single.hasLoopRange)

        val multi = PlaybackState(loopCue = true, loopCueIndex = 4, loopCueEndIndex = 7)
        assertEquals(7, multi.effectiveLoopEndIndex)
        assertTrue(multi.hasLoopRange)

        val legacySingle = PlaybackState(loopCue = true, loopCueIndex = 4, loopCueEndIndex = -1)
        assertEquals(4, legacySingle.effectiveLoopEndIndex)
        assertFalse(legacySingle.hasLoopRange)
    }

    @Test
    fun watchHistory_deduplicatesCapsAndRoundTripsJson() {
        val first = LastWatchedVideo("vidA123", "Alpha", 12.5, updatedAt = 100L, durationSec = 120.0)
        val second = LastWatchedVideo("vidB456", "Beta", 30.0, updatedAt = 200L, durationSec = 300.0)
        val updatedFirst = first.copy(timestampSec = 45.0, updatedAt = 300L)

        val step1 = SettingsStore.upsertWatchHistory(emptyList(), first, limit = 2)
        val step2 = SettingsStore.upsertWatchHistory(step1, second, limit = 2)
        val step3 = SettingsStore.upsertWatchHistory(step2, updatedFirst, limit = 2)

        assertEquals(listOf("vidA123", "vidB456"), step3.map { it.videoId })
        assertEquals(45.0, step3.first().timestampSec, 0.001)

        val third = LastWatchedVideo("vidC789", "Gamma", 5.0, updatedAt = 400L, durationSec = 60.0)
        val capped = SettingsStore.upsertWatchHistory(step3, third, limit = 2)
        assertEquals(listOf("vidC789", "vidA123"), capped.map { it.videoId })

        val serialized = SettingsStore.serializeWatchHistoryJson(capped)
        val parsed = SettingsStore.parseWatchHistoryJson(serialized)
        assertEquals(capped, parsed)
    }

    @Test
    fun fallbackFreeEngines_excludesPrimaryAndSkipsLlm() {
        val googleFallbacks = AiApiClient.fallbackFreeEnginesFor(SubtitleTranslateEngine.GOOGLE_FREE)
        assertEquals(4, googleFallbacks.size)
        assertFalse(googleFallbacks.contains(SubtitleTranslateEngine.GOOGLE_FREE))
        assertTrue(googleFallbacks.all { it.isFreeMachine })

        val llmFallbacks = AiApiClient.fallbackFreeEnginesFor(SubtitleTranslateEngine.LLM_API)
        assertTrue(llmFallbacks.isEmpty())
    }

    @Test
    fun apiKeyCipher_handlesBlankAndPlaintextFallbackGracefullyOnJvm() {
        assertEquals("", ApiKeyCipher.encrypt("   "))
        assertEquals("", ApiKeyCipher.decrypt(""))
        assertFalse(ApiKeyCipher.isEncrypted("sk-plain-key"))
        assertEquals("sk-plain-key", ApiKeyCipher.decrypt("sk-plain-key"))
    }
}
