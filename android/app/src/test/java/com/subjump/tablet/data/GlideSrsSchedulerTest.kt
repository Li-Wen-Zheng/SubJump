package com.subjump.tablet.data

import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.VocabItem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GlideSrsSchedulerTest {
    private val t0 = 1_760_000_000_000L

    private fun sampleItem(
        id: Long = 1L,
        term: String = "neural",
        createdAt: Long = t0 - 10_000L,
        due: Long = t0 - 1_000L,
        stability: Double = 0.0,
        mastered: Boolean = false,
    ) = VocabItem(
        id = id,
        term = term,
        category = VocabCategory.WORD,
        meaning = "神经的",
        nextReviewAt = due,
        createdAt = createdAt,
        stability = stability,
        mastered = mastered,
    )

    @Test
    fun resolveGradeFollowsAllSixGlideRules() {
        assertEquals(1, GlideSrsScheduler.resolveGrade(1, 1, 1500L))
        assertEquals(2, GlideSrsScheduler.resolveGrade(2, 1, 1500L))
        assertEquals(2, GlideSrsScheduler.resolveGrade(3, 2, 1500L))
        assertEquals(2, GlideSrsScheduler.resolveGrade(3, 1, 9000L))
        assertEquals(3, GlideSrsScheduler.resolveGrade(3, 1, 5000L))
        assertEquals(4, GlideSrsScheduler.resolveGrade(3, 1, 2000L))
    }

    @Test
    fun dailyPassScoreRequiresFivePointsAndResetsOnAgain() {
        val item = sampleItem()

        // First Good (+2) -> score 2/5, stays due today
        val r1 = GlideSrsScheduler.scheduleMainReview(item, GlideSrsScheduler.GRADE_GOOD, t0)
        assertFalse(r1.passedToday)
        assertEquals(2, r1.updatedItem.dailyScore)
        assertEquals(0, r1.intervalDays)
        assertEquals(t0, r1.updatedItem.nextReviewAt)

        // Again -> resets daily score back to 0
        val lapse = GlideSrsScheduler.scheduleMainReview(r1.updatedItem, GlideSrsScheduler.GRADE_AGAIN, t0 + 10_000L)
        assertFalse(lapse.passedToday)
        assertEquals(0, lapse.updatedItem.dailyScore)

        // Easy (+3) -> 3/5, still today
        val r2 = GlideSrsScheduler.scheduleMainReview(lapse.updatedItem, GlideSrsScheduler.GRADE_EASY, t0 + 20_000L)
        assertFalse(r2.passedToday)
        assertEquals(3, r2.updatedItem.dailyScore)

        // Good (+2) -> 5/5, passes today and schedules >= tomorrow
        val r3 = GlideSrsScheduler.scheduleMainReview(r2.updatedItem, GlideSrsScheduler.GRADE_GOOD, t0 + 30_000L)
        assertTrue(r3.passedToday)
        assertEquals(5, r3.updatedItem.dailyScore)
        assertTrue(r3.intervalDays >= 1)
        assertTrue(r3.updatedItem.nextReviewAt >= GlideSrsScheduler.startOfTomorrow(t0 + 30_000L))
    }

    @Test
    fun autoGraduationTriggersWhenStableAndRepeated() {
        val veteran = sampleItem(stability = 55.0).copy(
            srsState = GlideSrsScheduler.STATE_REVIEW,
            repetitions = 3,
            intervalDays = 55.0,
            dailyScore = 3,
            dailyDate = GlideSrsScheduler.localDateKey(t0),
            lastReviewAt = t0 - 55L * GlideSrsScheduler.DAY_MS,
        )
        val res = GlideSrsScheduler.scheduleMainReview(veteran, GlideSrsScheduler.GRADE_GOOD, t0)
        assertTrue(res.passedToday)
        assertTrue(res.autoMastered)
        assertTrue(res.updatedItem.mastered)
    }

    @Test
    fun queueAssemblyRespectsOrderBudgetAndExcludesMastered() {
        val a = sampleItem(id = 1, term = "beta", createdAt = 100L, stability = 10.0)
        val b = sampleItem(id = 2, term = "alpha", createdAt = 300L, stability = 2.0)
        val c = sampleItem(id = 3, term = "gamma", createdAt = 200L, stability = 5.0, mastered = true)

        val newest = GlideSrsScheduler.assembleMainQueue(listOf(a, b, c), ReviewQueueOrder.ADDED_DESC, t0)
        assertEquals(listOf(2L, 1L), newest.items.map { it.id })
        assertEquals(0, newest.spilled)

        val alpha = GlideSrsScheduler.assembleMainQueue(listOf(a, b, c), ReviewQueueOrder.ALPHA, t0)
        assertEquals(listOf(2L, 1L), alpha.items.map { it.id })

        val tightBudget = GlideSrsScheduler.assembleMainQueue(listOf(a, b), ReviewQueueOrder.ADDED_DESC, t0, budgetMinutes = 0)
        assertEquals(1, tightBudget.items.size)
        assertEquals(1, tightBudget.spilled)
    }
}
