package com.subjump.tablet.viewmodel

import com.subjump.tablet.data.CachedHomeVideo

enum class FeedFooter { READY, LOADING, RETRY, END }

/** Preserve scroll anchors and fill in metadata that YouTube renders after the thumbnail. */
internal fun mergeFeed(
    current: List<CachedHomeVideo>,
    incoming: List<CachedHomeVideo>,
    append: Boolean,
): List<CachedHomeVideo> {
    val updates = incoming.associateByTo(linkedMapOf()) { it.videoId }
    return buildList {
        for (old in current) {
            val item = updates.remove(old.videoId)
            add(if (item == null) old else item.copy(
                channel = item.channel.ifBlank { old.channel },
                meta = item.meta.ifBlank { old.meta },
                duration = item.duration.ifBlank { old.duration },
            ))
        }
        if (append) addAll(updates.values)
    }
}
