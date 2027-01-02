package com.subjump.tablet.data

import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.VocabItem
import java.util.Calendar
import java.util.Locale
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.random.Random

/**
 * Pure Kotlin port of Glide's SRS engine (`src/core/srs/grade.ts`, `schedule.ts`, `queue.ts`).
 *
 * Key design pillars:
 * 1. Objective grade resolution (`resolveGrade`): combines initial decision + reveal stage + recall time.
 * 2. Daily pass score (`DAILY_PASS_SCORE = 5`): Again resets to 0; Hard +1, Good +2, Easy +3.
 *    Cards stay in today's session until reaching 5 points, then advance on the FSRS curve (>= tomorrow).
 * 3. Daily budget cap (15 min = 90 cards, never overtime) + 5 queue ordering modes (default: newest first).
 * 4. Auto-graduation (`reps >= 3 && stability > 60`) + manual master + deterministic snapshot undo.
 */
object GlideSrsScheduler {
    const val DAY_MS = 86_400_000L

    /** FSRS four grades: 1 Again / 2 Hard / 3 Good / 4 Easy */
    const val GRADE_AGAIN = 1
    const val GRADE_HARD = 2
    const val GRADE_GOOD = 3
    const val GRADE_EASY = 4

    /** Recall timing thresholds (ms) matching Glide `grade.ts`. */
    const val SLOW_MS = 8_000L
    const val FAST_MS = 3_000L
    const val REVEAL_GUARD_MS = 280L

    /** Daily pass score threshold matching Glide `DAILY_PASS_SCORE`. */
    const val DAILY_PASS_SCORE = 5

    /** Daily budget (minutes) & estimated seconds/card matching Glide `queue.ts`. */
    const val DEFAULT_BUDGET_MINUTES = 15
    const val DEFAULT_SECONDS_PER_CARD = 10

    const val STATE_NEW = 0
    const val STATE_LEARNING = 1
    const val STATE_REVIEW = 2
    const val STATE_RELEARNING = 3

    data class MainScheduleResult(
        val updatedItem: VocabItem,
        val passedToday: Boolean,
        val intervalDays: Int,
        val autoMastered: Boolean,
    )

    data class AssembledQueue(
        val items: List<VocabItem>,
        val spilled: Int,
        val limit: Int,
    )

    /**
     * Exact port of Glide `resolveGrade(raw: 1|2|3, revealStage: 1|2, elapsedMs)`.
     */
    fun resolveGrade(raw: Int, revealStage: Int, elapsedMs: Long): Int {
        if (raw <= 1) return GRADE_AGAIN
        if (raw == 2) return GRADE_HARD
        if (revealStage >= 2) return GRADE_HARD
        if (elapsedMs > SLOW_MS) return GRADE_HARD
        if (elapsedMs < FAST_MS) return GRADE_EASY
        return GRADE_GOOD
    }

    fun dailyScoreDelta(grade: Int): Int = when (grade) {
        GRADE_AGAIN -> 0
        GRADE_HARD -> 1
        GRADE_GOOD -> 2
        else -> 3
    }

    fun nextDailyScore(currentScore: Int, grade: Int): Int {
        if (grade <= GRADE_AGAIN) return 0
        return min(DAILY_PASS_SCORE, max(0, currentScore) + dailyScoreDelta(grade))
    }

    fun localDateKey(nowMillis: Long): String {
        val cal = Calendar.getInstance().apply { timeInMillis = nowMillis }
        val y = cal.get(Calendar.YEAR)
        val m = cal.get(Calendar.MONTH) + 1
        val d = cal.get(Calendar.DAY_OF_MONTH)
        return String.format(Locale.US, "%04d-%02d-%02d", y, m, d)
    }

    fun startOfToday(nowMillis: Long): Long {
        val cal = Calendar.getInstance().apply {
            timeInMillis = nowMillis
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return cal.timeInMillis
    }

    fun startOfTomorrow(nowMillis: Long): Long {
        val cal = Calendar.getInstance().apply {
            timeInMillis = nowMillis
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            add(Calendar.DAY_OF_YEAR, 1)
        }
        return cal.timeInMillis
    }

    fun effectiveDailyScore(item: VocabItem, nowMillis: Long): Int {
        if (item.dailyDate != localDateKey(nowMillis)) return 0
        return item.dailyScore.coerceIn(0, DAILY_PASS_SCORE)
    }

    fun scheduleMainReview(
        item: VocabItem,
        grade: Int,
        nowMillis: Long = System.currentTimeMillis(),
    ): MainScheduleResult {
        val today = localDateKey(nowMillis)
        val prevScore = effectiveDailyScore(item, nowMillis)
        val nextScore = nextDailyScore(prevScore, grade)
        val passedToday = nextScore >= DAILY_PASS_SCORE

        val prevS = when {
            item.stability > 0.0 -> item.stability
            item.intervalDays > 0.0 -> item.intervalDays
            else -> 0.0
        }
        val prevD = item.difficulty.coerceIn(1.0, 10.0)

        if (grade <= GRADE_AGAIN) {
            val alreadyLapsedToday =
                item.dailyDate == today &&
                    (item.srsState == STATE_LEARNING || item.srsState == STATE_RELEARNING) &&
                    item.repetitions > 0
            if (alreadyLapsedToday) {
                return MainScheduleResult(
                    updatedItem = item.copy(
                        nextReviewAt = nowMillis,
                        dailyScore = 0,
                        dailyDate = today,
                        lastReviewAt = nowMillis,
                        updatedAt = nowMillis,
                    ),
                    passedToday = false,
                    intervalDays = 0,
                    autoMastered = false,
                )
            }
            val nextS = if (prevS > 0.0) max(0.5, prevS * 0.35) else 0.5
            val nextD = min(10.0, prevD + 0.8)
            val nextState = if (item.repetitions > 0) STATE_RELEARNING else STATE_LEARNING
            val nextLapses = if (item.repetitions > 0) item.lapses + 1 else item.lapses
            return MainScheduleResult(
                updatedItem = item.copy(
                    srsState = nextState,
                    stability = nextS,
                    difficulty = nextD,
                    intervalDays = 0.0,
                    repetitions = item.repetitions + 1,
                    lapses = nextLapses,
                    nextReviewAt = nowMillis,
                    dailyScore = 0,
                    dailyDate = today,
                    lastReviewAt = nowMillis,
                    updatedAt = nowMillis,
                ),
                passedToday = false,
                intervalDays = 0,
                autoMastered = false,
            )
        }

        if (!passedToday) {
            return MainScheduleResult(
                updatedItem = item.copy(
                    srsState = if (item.srsState == STATE_NEW) STATE_LEARNING else item.srsState,
                    nextReviewAt = nowMillis,
                    dailyScore = nextScore,
                    dailyDate = today,
                    updatedAt = nowMillis,
                ),
                passedToday = false,
                intervalDays = 0,
                autoMastered = false,
            )
        }

        // Passed today's score threshold -> advance long-term FSRS memory state
        val nextD: Double
        val nextS: Double
        if (prevS < 0.5 || item.srsState == STATE_NEW) {
            nextD = when (grade) {
                GRADE_HARD -> 6.5
                GRADE_GOOD -> 5.0
                else -> 3.5
            }
            nextS = when (grade) {
                GRADE_HARD -> 1.0
                GRADE_GOOD -> 3.0
                else -> 7.0
            }
        } else {
            val elapsedDays = if (item.lastReviewAt > 0L) {
                ((nowMillis - item.lastReviewAt).toDouble() / DAY_MS).coerceAtLeast(0.5)
            } else {
                prevS
            }
            val retrievability = (1.0 + elapsedDays / (9.0 * prevS)).pow(-1.0)
            val deltaD = when (grade) {
                GRADE_HARD -> 0.45
                GRADE_GOOD -> -0.05
                else -> -0.55
            }
            nextD = (0.9 * (prevD + deltaD) + 0.1 * 5.0).coerceIn(1.0, 10.0)
            val goodFactor = (
                1.0 + (11.0 - nextD) * 0.15 * prevS.pow(-0.12) * (exp(0.85 * (1.0 - retrievability)) - 0.1)
                ).coerceIn(1.4, 3.2)
            val growthFactor = when (grade) {
                GRADE_HARD -> 1.2
                GRADE_GOOD -> goodFactor
                else -> (goodFactor * 1.35).coerceIn(1.8, 4.2)
            }
            nextS = max(prevS + 1.0, prevS * growthFactor)
        }

        val scheduledDays = nextS.roundToInt().coerceAtLeast(1)
        val tomorrow = startOfTomorrow(nowMillis)
        val nextDue = max(tomorrow, nowMillis + scheduledDays * DAY_MS)
        val finalDays = max(1, ((nextDue - nowMillis).toDouble() / DAY_MS).roundToInt())
        val nextReps = item.repetitions + 1
        val autoMastered = !item.mastered && grade >= GRADE_GOOD && nextReps >= 3 && nextS > 60.0

        return MainScheduleResult(
            updatedItem = item.copy(
                srsState = STATE_REVIEW,
                stability = nextS,
                difficulty = nextD,
                intervalDays = finalDays.toDouble(),
                repetitions = nextReps,
                nextReviewAt = nextDue,
                dailyScore = nextScore,
                dailyDate = today,
                lastReviewAt = nowMillis,
                mastered = item.mastered || autoMastered,
                updatedAt = nowMillis,
            ),
            passedToday = true,
            intervalDays = finalDays,
            autoMastered = autoMastered,
        )
    }

    /** Preview next interval days for raw grades 1 / 2 / 3 (0 = stays in today's session). */
    fun previewIntervalDays(
        item: VocabItem,
        grade: Int,
        nowMillis: Long = System.currentTimeMillis(),
    ): Int = scheduleMainReview(item, grade, nowMillis).intervalDays

    fun formatIntervalDays(days: Int): String = when {
        days <= 0 -> "今天"
        days >= 60 -> "${(days / 30.0).roundToInt()} 个月"
        else -> "$days 天"
    }

    /** Re-insertion offset in today's session when a card hasn't passed `DAILY_PASS_SCORE` yet. */
    fun reinsertIndex(dailyScore: Int, rawGrade: Int, remainingSize: Int): Int {
        val gap = when {
            dailyScore == 0 -> 2
            rawGrade == 2 || dailyScore <= 2 -> 4
            else -> 6
        }
        return min(gap, remainingSize.coerceAtLeast(0))
    }

    fun budgetLimit(
        budgetMinutes: Int = DEFAULT_BUDGET_MINUTES,
        secondsPerCard: Int = DEFAULT_SECONDS_PER_CARD,
    ): Int {
        if (budgetMinutes <= 0 || secondsPerCard <= 0) return 1
        return max(1, (budgetMinutes * 60) / secondsPerCard)
    }

    fun assembleMainQueue(
        items: List<VocabItem>,
        order: ReviewQueueOrder = ReviewQueueOrder.ADDED_DESC,
        nowMillis: Long = System.currentTimeMillis(),
        budgetMinutes: Int = DEFAULT_BUDGET_MINUTES,
        random: Random = Random.Default,
    ): AssembledQueue {
        val limit = budgetLimit(budgetMinutes)
        val todayStart = startOfToday(nowMillis)
        val todayKey = localDateKey(nowMillis)

        val learning = mutableListOf<VocabItem>()
        val rest = mutableListOf<VocabItem>()
        for (item in items) {
            if (item.mastered || item.nextReviewAt > nowMillis) continue
            val inTodayProgress =
                (item.dailyDate == todayKey && item.dailyScore in 1 until DAILY_PASS_SCORE) ||
                    (item.srsState == STATE_LEARNING && item.createdAt >= todayStart)
            if (inTodayProgress) {
                learning.add(item)
            } else {
                rest.add(item)
            }
        }

        learning.sortBy { it.nextReviewAt }

        when (order) {
            ReviewQueueOrder.ADDED_DESC -> rest.sortWith(
                compareByDescending<VocabItem> { it.createdAt }.thenBy { it.nextReviewAt }
            )
            ReviewQueueOrder.ADDED_ASC -> rest.sortWith(
                compareBy<VocabItem> { it.createdAt }.thenBy { it.nextReviewAt }
            )
            ReviewQueueOrder.RANDOM -> rest.shuffle(random)
            ReviewQueueOrder.ALPHA -> rest.sortWith(
                compareBy<VocabItem> { it.term.trim().lowercase(Locale.ROOT) }
                    .thenByDescending { it.createdAt }
            )
            ReviewQueueOrder.DUE -> rest.sortWith(
                compareBy<VocabItem> { if (it.stability > 0.0) it.stability else it.intervalDays }
                    .thenBy { it.nextReviewAt }
            )
        }

        val combined = learning + rest
        val kept = combined.take(limit)
        return AssembledQueue(
            items = kept,
            spilled = (combined.size - kept.size).coerceAtLeast(0),
            limit = limit,
        )
    }
}
