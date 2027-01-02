package com.subjump.tablet.viewmodel

import com.subjump.tablet.data.CachedHomeVideo
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.ScrollEasingStyle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class TabletExperienceTest {
    private fun card(index: Int, channel: String = "", duration: String = "") =
        CachedHomeVideo("id-$index", "video $index", channel, "", duration, "")

    @Test fun appendBeyond48AndDeduplicateOverlaps() {
        val current = (1..48).map { card(it) }
        val next = (45..96).map { card(it) } + card(90)
        assertEquals((1..96).map { card(it) }, mergeFeed(current, next, true))
    }

    @Test fun lateMetadataPreservesScrollOrderAndExistingDetails() {
        val current = listOf(card(2, "channel"), card(1))
        val updates = listOf(card(3), card(1), card(2, duration = "3:01"))
        assertEquals(listOf(card(2, "channel", "3:01"), card(1)), mergeFeed(current, updates, false))
    }

    @Test fun translationFollowsForwardAndBackwardSeeks() {
        val queue = TranslationQueue(10, mapOf(6 to "cached"))
        assertEquals(listOf(0, 1), queue.next(-1, 2))
        assertEquals(listOf(5, 7), queue.next(5, 2))
        assertEquals(listOf(2, 3), queue.next(2, 2))
        assertEquals(listOf(9, 4, 8), queue.next(9, 12))
        assertTrue(queue.next(0, 12).isEmpty())
    }

    @Test fun fullCacheNeedsNoTranslationRequests() {
        val cached = mapOf(0 to "一", 1 to "二")
        assertTrue(TranslationQueue(2, cached).next(0, 12).isEmpty())
    }

    @Test fun scrollEasingStyleDefaultsAndRoundTripCodes() {
        assertEquals(ScrollEasingStyle.SILK_GLIDE, AppSettings().scrollEasingStyle)
        assertEquals(ScrollEasingStyle.SILK_GLIDE, ScrollEasingStyle.fromCode(null))
        assertEquals(ScrollEasingStyle.SILK_GLIDE, ScrollEasingStyle.fromCode("fast_in_slow_out"))
        assertEquals(ScrollEasingStyle.SILK_GLIDE, ScrollEasingStyle.fromCode("unknown"))
        for (style in ScrollEasingStyle.entries) {
            assertEquals(style, ScrollEasingStyle.fromCode(style.code))
        }
    }
}
