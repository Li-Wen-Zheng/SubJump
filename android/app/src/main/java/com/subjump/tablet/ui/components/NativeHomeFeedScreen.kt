package com.subjump.tablet.ui.components

import android.graphics.Bitmap
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.grid.rememberLazyGridState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.data.CachedHomeVideo
import com.subjump.tablet.data.HomeCategoryChip
import com.subjump.tablet.ui.theme.BouncySurface
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import com.subjump.tablet.ui.theme.bouncyClickable
import com.subjump.tablet.viewmodel.FeedFooter
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.boundsInParent
import androidx.compose.ui.draw.drawBehind
import androidx.compose.animation.core.VectorConverter
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.geometry.Rect
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem

/**
 * Unified 120Hz Native Compose Home Feed (Solution 2):
 * - Instant 0.2s cold start from disk-cached videos & thumbnails
 * - NEVER rug-pulls what the user is looking at: shows an X-style floating
 *   "✦ 发现新推荐 · 点击刷新" pill when fresh recommendations arrive in the background
 * - Supports pull-to-refresh, YouTube category chips, and infinite scroll via background GeckoView
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NativeHomeFeedScreen(
    footer: FeedFooter,
    items: List<CachedHomeVideo>,
    owner: com.subjump.tablet.viewmodel.SubJumpViewModel,
    onCover: (Bitmap, Rect) -> Unit,
    chips: List<HomeCategoryChip>,
    pendingFreshCount: Int,
    isRefreshing: Boolean,
    isLandscape: Boolean,
    getMemoryBitmap: (String) -> Bitmap?,
    loadOrFetchBitmap: suspend (String, String) -> Bitmap?,
    onApplyPendingFresh: () -> Unit,
    onRefresh: () -> Unit,
    onSelectChip: (Int) -> Unit,
    onLoadMore: () -> Unit,
    onSelectVideo: (CachedHomeVideo) -> Unit,
    modifier: Modifier = Modifier,
) {
    val cols = if (isLandscape) 3 else 2
    val scope = rememberCoroutineScope()
    val view = LocalView.current
    val prefs = remember { view.context.getSharedPreferences("home_later", 0) }
    var later by remember {
        mutableStateOf(prefs.all.values.mapNotNull { raw ->
            runCatching {
                val row = org.json.JSONArray(raw.toString())
                CachedHomeVideo(row.getString(0), row.getString(1), row.getString(2), row.getString(3), row.getString(4), row.getString(5))
            }.getOrNull()
        })
    }
    var local by remember { mutableStateOf(owner.localQueueVisible) }
    fun showLocal(value: Boolean) { local = value; owner.localQueueVisible = value }
    val category = if (local) "local-queue" else chips.firstOrNull { it.selected }?.label ?: "全部"
    val gridState = remember(category) {
        val saved = owner.gridPositions[category]
        androidx.compose.foundation.lazy.grid.LazyGridState(saved?.first ?: 0, saved?.second ?: 0)
    }
    DisposableEffect(gridState) {
        onDispose { owner.gridPositions[category] = gridState.firstVisibleItemIndex to gridState.firstVisibleItemScrollOffset }
    }
    val visible = if (local) later else items
    val online = remember { view.context.getSystemService(android.net.ConnectivityManager::class.java) }
    var retry by remember { mutableStateOf(0) }
    val refresh by androidx.compose.runtime.rememberUpdatedState(onRefresh)
    DisposableEffect(online) {
        var lost = online.activeNetwork == null
        val callback = object : android.net.ConnectivityManager.NetworkCallback() {
            override fun onLost(network: android.net.Network) { lost = true }
            override fun onAvailable(network: android.net.Network) {
                if (lost) scope.launch { retry++; if (!local) refresh() }
                lost = false
            }
        }
        online.registerDefaultNetworkCallback(callback)
        onDispose { online.unregisterNetworkCallback(callback) }
    }
    val fade = remember(category) { androidx.compose.animation.core.Animatable(if (SubJumpMotion.isMinimal) 1f else 0f) }
    LaunchedEffect(fade) { fade.animateTo(1f, androidx.compose.animation.core.tween(160)) }

    // Trigger infinite scroll load-more when user scrolls near the bottom
    val shouldLoadMore by remember(items.size, cols, gridState) {
        derivedStateOf {
            val total = gridState.layoutInfo.totalItemsCount
            val lastVis = gridState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            total >= 6 && lastVis >= total - (cols * 2)
        }
    }
    LaunchedEffect(shouldLoadMore, items.size, footer, isRefreshing, local) {
        if (!local && shouldLoadMore && footer == FeedFooter.READY && !isRefreshing) onLoadMore()
    }
    var initialTimeout by remember { mutableStateOf(false) }
    LaunchedEffect(items.isEmpty(), isRefreshing) {
        initialTimeout = false
        if (items.isEmpty()) {
            delay(10_000)
            initialTimeout = true
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(SubJumpColors.Canvas),
    ) {
        // Category Chips bar (synced from real logged-in YouTube homepage)
        if (chips.isNotEmpty() || later.isNotEmpty() || local) {
            val bounds = remember { androidx.compose.runtime.mutableStateMapOf<String, Rect>() }
            val target = bounds[category] ?: Rect.Zero
            val pill = androidx.compose.animation.core.animateValueAsState(
                target, Rect.VectorConverter, androidx.compose.animation.core.tween(if (SubJumpMotion.isMinimal) 0 else 190))
            val accent = SubJumpColors.Accent
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = if (isLandscape) 20.dp else 14.dp, vertical = 8.dp)
                    .drawBehind {
                        val r = pill.value
                        if (target != Rect.Zero) drawRoundRect(accent, r.topLeft, r.size, androidx.compose.ui.geometry.CornerRadius(10.dp.toPx()))
                    },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (later.isNotEmpty() || local) {
                    BouncySurface(modifier = Modifier.onGloballyPositioned { bounds["local-queue"] = it.boundsInParent() }, onClick = { showLocal(!local) }, shape = RoundedCornerShape(10.dp),
                        color = if (local) androidx.compose.ui.graphics.Color.Transparent else SubJumpColors.SurfaceElevated.copy(alpha = 0.8f)) {
                        Text("本地稍后看 · " + later.size, color = if (local) SubJumpColors.AccentOn else SubJumpColors.TextPrimary,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp), fontSize = 13.sp)
                    }
                }
                chips.forEach { chip ->
                    BouncySurface(
                        modifier = Modifier.onGloballyPositioned { bounds[chip.label] = it.boundsInParent() },
                        onClick = {
                            SubJumpHaptics.tick(view)
                            showLocal(false)
                            if (chip.selected && !isRefreshing) scope.launch { gridState.animateScrollToItem(0) }
                            else onSelectChip(chip.index)
                        },
                        shape = RoundedCornerShape(10.dp),
                        color = if (chip.selected && !local) androidx.compose.ui.graphics.Color.Transparent else SubJumpColors.SurfaceElevated.copy(alpha = 0.8f),
                        borderColor = if (chip.selected && !local) SubJumpColors.Accent else SubJumpColors.Border,
                        animateColors = !SubJumpMotion.isMinimal,
                        pressedScale = 0.93f,
                    ) {
                        Text(
                            text = chip.label,
                            color = if (chip.selected && !local) SubJumpColors.AccentOn else SubJumpColors.TextSecondary,
                            fontSize = 12.5.sp,
                            fontWeight = if (chip.selected && !local) FontWeight.SemiBold else FontWeight.Medium,
                            maxLines = 1,
                            modifier = Modifier.padding(horizontal = 13.dp, vertical = 6.dp),
                        )
                    }
                }
            }
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            if (local && later.isEmpty()) {
                Text("长按视频封面加入本地稍后看", modifier = Modifier.align(Alignment.Center), color = SubJumpColors.TextSecondary)
            } else if (visible.isEmpty()) {
                if (!initialTimeout) {
                    StartupHomeSkeletonOverlay(isLandscape = isLandscape)
                } else {
                    Column(
                        modifier = Modifier.align(Alignment.Center),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("暂时没有加载到推荐", color = SubJumpColors.TextSecondary)
                        androidx.compose.material3.TextButton(onClick = onRefresh) {
                            Text("重新加载", color = SubJumpColors.Accent)
                        }
                    }
                }
            } else {
                PullToRefreshBox(
                    isRefreshing = isRefreshing,
                    onRefresh = {
                        if (local) return@PullToRefreshBox
                        SubJumpHaptics.tick(view)
                        onRefresh()
                    },
                    modifier = Modifier.fillMaxSize(),
                ) {
                    LazyVerticalGrid(
                        state = gridState,
                        columns = GridCells.Fixed(cols),
                        contentPadding = PaddingValues(
                            start = if (isLandscape) 20.dp else 14.dp,
                            end = if (isLandscape) 20.dp else 14.dp,
                            top = if (chips.isEmpty()) 14.dp else 6.dp,
                            bottom = 36.dp,
                        ),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                        modifier = Modifier.fillMaxSize().graphicsLayer { alpha = fade.value },
                    ) {
                        items(visible, key = { it.videoId }) { video ->
                            NativeHomeVideoCard(
                                video = video, retry = retry, onCover = onCover,
                                saved = later.any { it.videoId == video.videoId },
                                toggle = {
                                    val exists = later.any { it.videoId == video.videoId }
                                    if (exists) {
                                        later = later.filterNot { it.videoId == video.videoId }
                                        prefs.edit().remove(video.videoId).apply()
                                    } else {
                                        later = later + video
                                        prefs.edit().putString(video.videoId, org.json.JSONArray(listOf(video.videoId,
                                            video.title, video.channel, video.meta, video.duration, video.thumbUrl)).toString()).apply()
                                    }
                                },
                                getMemoryBitmap = getMemoryBitmap,
                                loadOrFetchBitmap = loadOrFetchBitmap,
                                onClick = {
                                    SubJumpHaptics.tick(view)
                                    onSelectVideo(video)
                                },
                            )
                        }

                        // Subtle bottom load-more footer
                        if (!local) item(span = { GridItemSpan(cols) }) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(vertical = 10.dp),
                            ) {
                                if (footer == FeedFooter.LOADING) {
                                    CircularProgressIndicator(Modifier.size(22.dp), color = SubJumpColors.Accent)
                                } else if (footer == FeedFooter.END) {
                                    Text("已看完本次推荐", color = SubJumpColors.TextMuted, fontSize = 13.sp)
                                } else BouncySurface(
                                    onClick = onLoadMore,
                                    shape = CircleShape,
                                    color = SubJumpColors.SurfaceElevated,
                                    borderColor = SubJumpColors.Border,
                                    pressedScale = 0.94f,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(
                                            imageVector = SubJumpIcons.Refresh,
                                            contentDescription = null,
                                            tint = SubJumpColors.TextSecondary,
                                            modifier = Modifier.size(14.dp),
                                        )
                                        Text(
                                            text = if (footer == FeedFooter.RETRY) "加载失败，点击重试" else "加载更多推荐",
                                            color = SubJumpColors.TextSecondary,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // X / Twitter-style floating "New recommendations ready" pill (ZERO rug-pull!)
            androidx.compose.animation.AnimatedVisibility(
                visible = !local && pendingFreshCount > 0 && !isRefreshing,
                enter = fadeIn() +
                    slideInVertically { -it } +
                    scaleIn(initialScale = 0.90f, animationSpec = SubJumpMotion.SnappyPop),
                exit = fadeOut() + slideOutVertically { -it } + scaleOut(targetScale = 0.92f),
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .padding(top = 10.dp),
            ) {
                BouncySurface(
                    onClick = {
                        SubJumpHaptics.playImpact(view)
                        onApplyPendingFresh()
                        scope.launch { gridState.animateScrollToItem(0) }
                    },
                    shape = CircleShape,
                    color = SubJumpColors.Accent,
                    shadowElevation = 10.dp,
                    pressedScale = 0.93f,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 15.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            imageVector = SubJumpIcons.Sparkles,
                            contentDescription = null,
                            tint = SubJumpColors.AccentOn,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = "发现新推荐 · 点击刷新",
                            color = SubJumpColors.AccentOn,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun NativeHomeVideoCard(
    retry: Int, saved: Boolean, toggle: () -> Unit, onCover: (Bitmap, Rect) -> Unit,
    video: CachedHomeVideo,
    getMemoryBitmap: (String) -> Bitmap?,
    loadOrFetchBitmap: suspend (String, String) -> Bitmap?,
    onClick: () -> Unit,
) {
    val context = LocalView.current.context
    var menu by remember { mutableStateOf(false) }
    var bounds by remember { mutableStateOf(Rect.Zero) }
    val watched = remember(video.videoId) { context.getSharedPreferences("home_progress", 0).getFloat(video.videoId, 0f) }
    val cachedMem = remember(video.videoId) { getMemoryBitmap(video.videoId) }
    val bmp by produceState<Bitmap?>(initialValue = cachedMem, key1 = video.videoId, key2 = retry) {
        if (value == null) {
            value = loadOrFetchBitmap(video.videoId, video.thumbUrl)
        }
    }
    Column(
        verticalArrangement = Arrangement.spacedBy(9.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .combinedClickable(onLongClick = { menu = true }, onClick = {
                bmp?.let { onCover(it, bounds) }
                onClick()
            }),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .onGloballyPositioned { bounds = it.boundsInRoot() }
                .clip(RoundedCornerShape(12.dp))
                .background(SubJumpColors.SurfaceElevated),
        ) {
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text(if (saved) "移出本地稍后看" else "加入本地稍后看") },
                    onClick = { menu = false; toggle() })
                DropdownMenuItem(text = { Text("复制视频链接") }, onClick = {
                    context.getSystemService(android.content.ClipboardManager::class.java)
                        .setPrimaryClip(android.content.ClipData.newPlainText("YouTube", "https://youtu.be/" + video.videoId))
                    menu = false
                })
            }
            val bitmap = bmp
            val imageAlpha = androidx.compose.animation.core.animateFloatAsState(
                if (bitmap == null) 0f else 1f, androidx.compose.animation.core.tween(if (SubJumpMotion.isMinimal) 0 else 150))
            if (bitmap != null) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    alpha = imageAlpha.value,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            if (watched > 0f) Box(Modifier.align(Alignment.BottomStart).fillMaxWidth(watched).height(3.dp).background(SubJumpColors.Accent))
            if (video.duration.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = Color(0xCC09090B),
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .padding(7.dp),
                ) {
                    Text(
                        text = video.duration,
                        color = Color(0xFFF8FAFC),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = TabularNumTextStyle,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                text = video.title,
                color = SubJumpColors.TextPrimary,
                fontSize = 14.sp,
                fontWeight = FontWeight.SemiBold,
                lineHeight = 19.sp,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val subline = listOf(video.channel, video.meta)
                .filter { it.isNotBlank() }
                .joinToString(" · ")
            if (subline.isNotBlank()) {
                Text(
                    text = subline,
                    color = SubJumpColors.TextMuted,
                    fontSize = 12.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
