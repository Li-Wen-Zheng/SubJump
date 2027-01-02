package com.subjump.tablet.data

import com.subjump.tablet.model.ReviewRating
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.VocabItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class Sm2SchedulerTest {
    private val baseItem = VocabItem(
        id = 1L,
        term = "take it for granted",
        category = VocabCategory.COLLOCATION,
        meaning = "认为……理所当然",
        easeFactor = 2.5,
        intervalDays = 0.0,
        repetitions = 0,
        lapses = 0,
        nextReviewAt = 0L,
    )

    @Test
    fun goodRatingProgressesOneDayThenSixDaysThenMultipliesByEase() {
        val t0 = 1_700_000_000_000L
        val r1 = Sm2Scheduler.review(baseItem, ReviewRating.GOOD, t0)
        assertEquals(1, r1.repetitions)
        assertEquals(1.0, r1.intervalDays, 0.001)
        assertEquals(t0 + 86_400_000L, r1.nextReviewAt)

        val r2 = Sm2Scheduler.review(r1, ReviewRating.GOOD, t0)
        assertEquals(2, r2.repetitions)
        assertEquals(6.0, r2.intervalDays, 0.001)

        val r3 = Sm2Scheduler.review(r2, ReviewRating.GOOD, t0)
        assertEquals(3, r3.repetitions)
        assertEquals(15.0, r3.intervalDays, 0.001)
    }

    @Test
    fun againRatingResetsRepetitionsAndIncrementsLapses() {
        val t0 = 1_700_000_000_000L
        val learned = baseItem.copy(repetitions = 4, intervalDays = 20.0, easeFactor = 2.5)
        val failed = Sm2Scheduler.review(learned, ReviewRating.AGAIN, t0)
        assertEquals(0, failed.repetitions)
        assertEquals(1, failed.lapses)
        assertEquals(0.0, failed.intervalDays, 0.001)
        assertEquals(2.3, failed.easeFactor, 0.001)
        assertEquals(t0 + 600_000L, failed.nextReviewAt)
    }

    @Test
    fun easyRatingBoostsEaseAndInterval() {
        val t0 = 1_700_000_000_000L
        val r1 = Sm2Scheduler.review(baseItem, ReviewRating.EASY, t0)
        assertEquals(4.0, r1.intervalDays, 0.001)
        assertEquals(2.65, r1.easeFactor, 0.001)
        assertEquals("4天", Sm2Scheduler.formatIntervalHint(baseItem, ReviewRating.EASY))
        assertEquals("10分钟后", Sm2Scheduler.formatIntervalHint(baseItem, ReviewRating.AGAIN))
    }

    @Test
    fun easeNeverDropsBelowMinimum() {
        val lowEase = baseItem.copy(easeFactor = 1.3)
        val next = Sm2Scheduler.review(lowEase, ReviewRating.AGAIN, 0L)
        assertTrue(next.easeFactor >= 1.3)
    }
}
