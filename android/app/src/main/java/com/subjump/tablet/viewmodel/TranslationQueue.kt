package com.subjump.tablet.viewmodel

import java.util.TreeSet

/** Re-evaluate the playhead between requests, including after backwards seeks. */
internal class TranslationQueue(count: Int, cached: Map<Int, String>) {
    private val pending = TreeSet<Int>().apply {
        for (i in 0 until count) if (cached[i].isNullOrBlank()) add(i)
    }

    fun next(pivot: Int, limit: Int): List<Int> = buildList {
        while (size < limit && pending.isNotEmpty()) {
            val i = pending.ceiling(pivot.coerceAtLeast(0)) ?: pending.first()
            pending.remove(i)
            add(i)
        }
    }
}
