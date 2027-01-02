package com.subjump.tablet.viewmodel

import com.subjump.tablet.data.CachedHomeVideo
import com.subjump.tablet.data.HomeCategoryChip
import com.subjump.tablet.data.HomeFeedCacheStore
import com.subjump.tablet.webview.YouTubeWebViewController
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Isolated state coordinator for the 120Hz Native Discover Feed:
 * handles category chips, snapshot reconciliation, pagination, timeouts, and disk caching.
 */
internal class HomeFeedCoordinator(
    private val scope: CoroutineScope,
    private val cacheStore: HomeFeedCacheStore,
    private val getWebController: () -> YouTubeWebViewController?,
    private val isOnWatchPage: () -> Boolean,
    private val showToast: (String) -> Unit,
) {
    private val _displayedHomeVideos = MutableStateFlow(cacheStore.items.value)
    val displayedHomeVideos: StateFlow<List<CachedHomeVideo>> = _displayedHomeVideos.asStateFlow()

    private val _homeCategoryChips = MutableStateFlow<List<HomeCategoryChip>>(emptyList())
    val homeCategoryChips: StateFlow<List<HomeCategoryChip>> = _homeCategoryChips.asStateFlow()

    private val _pendingFreshHomeVideos = MutableStateFlow<List<CachedHomeVideo>>(emptyList())
    val pendingFreshHomeVideos: StateFlow<List<CachedHomeVideo>> = _pendingFreshHomeVideos.asStateFlow()

    private val _homeFeedRefreshing = MutableStateFlow(false)
    val homeFeedRefreshing: StateFlow<Boolean> = _homeFeedRefreshing.asStateFlow()

    private val _feedFooter = MutableStateFlow(FeedFooter.READY)
    val feedFooter: StateFlow<FeedFooter> = _feedFooter.asStateFlow()

    val gridPositions = mutableMapOf<String, Pair<Int, Int>>()
    var localQueueVisible = false

    private var homeSerial = 0
    private var homeGeneration = 0
    private var requestedChip: Int? = null
    private var displayedChip = 0
    private val categoryLists = mutableMapOf<Int, List<CachedHomeVideo>>()
    private var restoringCategory = false
    private var homeRefreshTimeoutJob: Job? = null
    private var saveHomeJob: Job? = null
    private val homeVideoId = Regex("[a-zA-Z0-9_-]{6,20}")

    fun onLeaveDiscover() {
        homeRefreshTimeoutJob?.cancel()
        requestedChip = null
        homeGeneration = 0
        _homeFeedRefreshing.value = false
        _feedFooter.value = FeedFooter.READY
        _pendingFreshHomeVideos.value = emptyList()
    }

    fun handleHomeFeedError(generation: Int) {
        if (generation == homeGeneration) failHomeRequest()
    }

    fun handleHomeFeedSnapshot(json: JSONObject) {
        if (json.optInt("generation", -1) != homeGeneration || isOnWatchPage()) return
        val append = json.optBoolean("append")
        if (append != (_feedFooter.value == FeedFooter.LOADING)) return
        val arr = json.optJSONArray("items") ?: return
        if (append && arr.length() == 0) {
            homeRefreshTimeoutJob?.cancel()
            _feedFooter.value = if (json.optBoolean("end")) FeedFooter.END else FeedFooter.RETRY
            return
        }
        val parsed = buildList(arr.length()) {
            for (i in 0 until arr.length()) {
                val o = arr.optJSONObject(i) ?: continue
                val id = o.optString("videoId").trim()
                val title = o.optString("title").trim()
                if (homeVideoId.matches(id) && title.isNotEmpty()) {
                    add(
                        CachedHomeVideo(
                            videoId = id,
                            title = title,
                            channel = o.optString("channel").trim(),
                            meta = o.optString("meta").trim(),
                            duration = o.optString("duration").trim(),
                            thumbUrl = "https://i.ytimg.com/vi/$id/hqdefault.jpg",
                        )
                    )
                }
            }
        }.distinctBy { it.videoId }
        if (parsed.isEmpty()) return

        val chipsArr = json.optJSONArray("chips")
        val chips = buildList {
            if (chipsArr != null) {
                for (i in 0 until chipsArr.length()) {
                    val c = chipsArr.optJSONObject(i) ?: continue
                    val label = c.optString("label").trim()
                    if (label.isNotEmpty()) {
                        add(HomeCategoryChip(label, c.optInt("index", i), c.optBoolean("selected")))
                    }
                }
            }
        }
        val selected = chips.firstOrNull { it.selected }?.index ?: 0
        if (requestedChip != null && requestedChip != selected) return

        val current = _displayedHomeVideos.value
        val replace = _homeFeedRefreshing.value || current.isEmpty()
        if (append && selected != displayedChip) {
            failHomeRequest()
            return
        }
        if (!replace && selected != displayedChip) {
            val label = _homeCategoryChips.value.firstOrNull { it.selected }?.label
            val match = chips.firstOrNull { it.label == label }
            if (match != null && match.index != selected) {
                restoringCategory = true
                beginHomeRequest(false, match.index)
                getWebController()?.selectHomeChip(match.index, homeGeneration)
                return
            }
            if (selected != 0) return
        }
        if (chips.isNotEmpty()) _homeCategoryChips.value = chips
        homeRefreshTimeoutJob?.cancel()
        when {
            replace || selected != displayedChip -> {
                if (displayedChip != selected) categoryLists[displayedChip] = current
                val previous = when {
                    restoringCategory -> current
                    requestedChip != null -> categoryLists[selected].orEmpty()
                    else -> emptyList()
                }
                restoringCategory = false
                requestedChip = null
                displayedChip = selected
                _homeFeedRefreshing.value = false
                _feedFooter.value = FeedFooter.READY
                _pendingFreshHomeVideos.value = emptyList()
                val restored = mergeFeed(previous, parsed, append = true)
                _displayedHomeVideos.value = restored
                persistHome(restored)
            }
            append -> {
                val merged = mergeFeed(current, parsed, append = true)
                _displayedHomeVideos.value = merged
                _feedFooter.value = if (merged.size > current.size) FeedFooter.READY else FeedFooter.RETRY
                persistHome(merged)
            }
            else -> {
                val sameTop = current.take(3).zip(parsed).all { (a, b) -> a.videoId == b.videoId }
                val updated = mergeFeed(current, parsed, append = sameTop)
                _displayedHomeVideos.value = updated
                _pendingFreshHomeVideos.value = if (sameTop) emptyList() else parsed
                persistHome(if (sameTop) updated else parsed)
            }
        }
    }

    private fun persistHome(items: List<CachedHomeVideo>) {
        if (displayedChip != 0) return
        saveHomeJob?.cancel()
        saveHomeJob = scope.launch {
            delay(200)
            cacheStore.saveSnapshot(items)
        }
    }

    fun applyPendingFreshHome() {
        val pending = _pendingFreshHomeVideos.value
        if (pending.isEmpty()) return
        _displayedHomeVideos.value = pending
        _pendingFreshHomeVideos.value = emptyList()
        _feedFooter.value = FeedFooter.READY
        persistHome(pending)
    }

    private fun failHomeRequest() {
        homeRefreshTimeoutJob?.cancel()
        if (_feedFooter.value == FeedFooter.LOADING) {
            _feedFooter.value = FeedFooter.RETRY
        } else {
            if (requestedChip != null) homeGeneration = -1
            requestedChip = null
            _homeFeedRefreshing.value = false
            showToast("推荐暂时未更新，请重试")
        }
    }

    private fun beginHomeRequest(append: Boolean, chip: Int? = null) {
        homeRefreshTimeoutJob?.cancel()
        if (chip == null) restoringCategory = false
        requestedChip = chip
        homeGeneration = if (append || chip != null) ++homeSerial else 0
        _homeFeedRefreshing.value = !append
        _feedFooter.value = if (append) FeedFooter.LOADING else FeedFooter.READY
        if (!append) _pendingFreshHomeVideos.value = emptyList()
        homeRefreshTimeoutJob = scope.launch {
            delay(if (append || chip != null) 8_000L else 12_000L)
            failHomeRequest()
        }
    }

    fun refreshNativeHomeFeed() {
        if (_pendingFreshHomeVideos.value.isNotEmpty()) {
            applyPendingFreshHome()
            return
        }
        beginHomeRequest(append = false)
        getWebController()?.refreshHomeFeed()
    }

    fun selectHomeCategoryChip(index: Int) {
        restoringCategory = false
        if (requestedChip == index) return
        if (index == displayedChip && !_homeFeedRefreshing.value && homeGeneration >= 0) return
        beginHomeRequest(append = false, chip = index)
        getWebController()?.selectHomeChip(index, homeGeneration)
    }

    fun loadMoreNativeHomeFeed() {
        if (_homeFeedRefreshing.value || _feedFooter.value == FeedFooter.LOADING) return
        if (homeGeneration < 0) {
            selectHomeCategoryChip(displayedChip)
            return
        }
        beginHomeRequest(append = true)
        getWebController()?.loadMoreHomeFeed(_displayedHomeVideos.value.map { it.videoId }, homeGeneration)
    }
}
