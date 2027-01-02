package com.subjump.tablet.data

import com.subjump.tablet.model.ReviewRating
import com.subjump.tablet.model.VocabItem
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * SM-2 spaced repetition scheduler for words, phrases, and collocations.
 */
object Sm2Scheduler {
    private const val DAY_MS = 24L * 60L * 60L * 1000L
    private const val TEN_MIN_MS = 10L * 60L * 1000L
    private const val MIN_EASE = 1.3

    fun review(item: VocabItem, rating: ReviewRating, nowMillis: Long = System.currentTimeMillis()): VocabItem {
        val currentEase = item.easeFactor.coerceAtLeast(MIN_EASE)
        val currentInterval = item.intervalDays.coerceAtLeast(0.0)
        val currentReps = item.repetitions.coerceAtLeast(0)

        var nextEase = currentEase
        val nextReps: Int
        val nextIntervalDays: Double
        val nextReviewAt: Long
        var nextLapses = item.lapses

        when (rating) {
            ReviewRating.AGAIN -> {
                nextReps = 0
                nextIntervalDays = 0.0
                nextEase = max(MIN_EASE, currentEase - 0.2)
                nextLapses += 1
                nextReviewAt = nowMillis + TEN_MIN_MS
            }
            ReviewRating.HARD -> {
                nextReps = max(1, currentReps)
                nextEase = max(MIN_EASE, currentEase - 0.15)
                nextIntervalDays = if (currentInterval < 1.0) 1.0 else max(1.0, currentInterval * 1.2)
                nextReviewAt = nowMillis + (nextIntervalDays * DAY_MS).toLong()
            }
            ReviewRating.GOOD -> {
                nextReps = currentReps + 1
                nextIntervalDays = when (currentReps) {
                    0 -> 1.0
                    1 -> 6.0
                    else -> max(1.0, currentInterval * currentEase)
                }
                nextReviewAt = nowMillis + (nextIntervalDays * DAY_MS).toLong()
            }
            ReviewRating.EASY -> {
                nextReps = currentReps + 1
                nextEase = currentEase + 0.15
                nextIntervalDays = when (currentReps) {
                    0 -> 4.0
                    1 -> 9.0
                    else -> max(2.0, currentInterval * currentEase * 1.3)
                }
                nextReviewAt = nowMillis + (nextIntervalDays * DAY_MS).toLong()
            }
        }

        return item.copy(
            easeFactor = nextEase,
            intervalDays = nextIntervalDays,
            repetitions = nextReps,
            lapses = nextLapses,
            nextReviewAt = nextReviewAt,
            updatedAt = nowMillis,
        )
    }

    fun formatIntervalHint(item: VocabItem, rating: ReviewRating): String {
        if (rating == ReviewRating.AGAIN) return "10分钟后"
        val preview = review(item, rating, 0L)
        val days = preview.intervalDays.roundToInt().coerceAtLeast(1)
        return when {
            days >= 30 -> "${days / 30}个月"
            else -> "${days}天"
        }
    }
}
