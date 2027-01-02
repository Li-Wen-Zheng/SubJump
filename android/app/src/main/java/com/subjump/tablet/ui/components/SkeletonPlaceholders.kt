package com.subjump.tablet.ui.components

import android.graphics.Bitmap
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.data.CachedHomeVideo
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.TabularNumTextStyle

/**
 * Zero-recomposition 120Hz GPU shimmer phase state.
 * The animated float is NEVER read during Composition — only inside `Modifier.shimmerFill(phase)`,
 * so rendering 30+ skeleton tiles costs 0 recompositions/sec and 0% idle GPU once disposed.
 */
@Composable
fun rememberShimmerPhase(): State<Float> {
    val transition = rememberInfiniteTransition(label = "skeleton_shimmer")
    return transition.animateFloat(
        initialValue = -0.35f,
        targetValue = 1.35f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "shimmer_phase",
    )
}

/**
 * Draw-phase-only shimmer fill modifier. Reads `phase.value` strictly inside `drawBehind` so
 * Compose skips Composition & Layout completely on every frame.
 */
fun Modifier.shimmerFill(
    phase: State<Float>,
    baseColor: Color,
    highlightColor: Color,
): Modifier = this.drawBehind {
    val p = phase.value
    val span = size.width.coerceAtLeast(240f)
    val startX = p * (span + 320f) - 240f
    drawRect(
        brush = Brush.linearGradient(
            colors = listOf(baseColor, highlightColor, baseColor),
            start = Offset(startX, 0f),
            end = Offset(startX + 320f, size.height.coerceAtLeast(120f)),
        ),
    )
}

/**
 * Instant cold-start native video grid hydrated from the Stale-While-Revalidate disk cache
 * (~150ms first paint with real clickable YouTube cards while live GeckoView refreshes behind it).
 */
@Composable
fun CachedHomeFeedOverlay(
    items: List<CachedHomeVideo>,
    isLandscape: Boolean,
    loadBitmap: suspend (String) -> Bitmap?,
    onSelectVideo: (CachedHomeVideo) -> Unit,
    modifier: Modifier = Modifier,
) {
    val cols = if (isLandscape) 3 else 2
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(SubJumpColors.Canvas),
    ) {
        LazyVerticalGrid(
            columns = GridCells.Fixed(cols),
            contentPadding = PaddingValues(
                horizontal = if (isLandscape) 20.dp else 14.dp,
                vertical = 14.dp,
            ),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
            modifier = Modifier.fillMaxSize(),
        ) {
            items(items, key = { it.videoId }) { video ->
                CachedHomeVideoCard(
                    video = video,
                    loadBitmap = loadBitmap,
                    onClick = { onSelectVideo(video) },
                )
            }
        }

        // Subtle live-sync status pill in top-right corner
        Surface(
            shape = CircleShape,
            color = SubJumpColors.PopoverSurface.copy(alpha = 0.92f),
            border = BorderStroke(1.dp, SubJumpColors.Border),
            shadowElevation = 6.dp,
            modifier = Modifier
                .align(Alignment.TopEnd)
                .padding(top = 12.dp, end = 16.dp),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                CircularProgressIndicator(
                    color = SubJumpColors.Accent,
                    strokeWidth = 1.6.dp,
                    modifier = Modifier.size(11.dp),
                )
                Text(
                    text = "同步最新推荐…",
                    color = SubJumpColors.TextSecondary,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        }
    }
}

@Composable
private fun CachedHomeVideoCard(
    video: CachedHomeVideo,
    loadBitmap: suspend (String) -> Bitmap?,
    onClick: () -> Unit,
) {
    val bmp by produceState<Bitmap?>(initialValue = null, key1 = video.videoId) {
        value = loadBitmap(video.videoId)
    }
    Column(
        verticalArrangement = Arrangement.spacedBy(9.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .clip(RoundedCornerShape(12.dp))
                .background(SubJumpColors.SurfaceElevated),
        ) {
            val bitmap = bmp
            if (bitmap != null) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = video.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
            }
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

/**
 * Feed-only skeleton veil inside the native App Shell canvas: our real native HomeNavigationRail,
 * HomeTopBar, and ContinueWatchingStrip are already interactive on frame 0 while this covers only the
 * YouTube video grid until the first real cards commit.
 */
@Composable
fun StartupHomeSkeletonOverlay(
    isLandscape: Boolean,
    modifier: Modifier = Modifier,
) {
    val phase = rememberShimmerPhase()
    val base = SubJumpColors.ShimmerBase
    val highlight = SubJumpColors.ShimmerHighlight
    val cols = if (isLandscape) 3 else 2
    val rows = if (isLandscape) 2 else 3

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(SubJumpColors.Canvas),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(horizontal = 20.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // Category chip rail silhouette
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                val widths = remember { listOf(56.dp, 74.dp, 88.dp, 68.dp, 94.dp, 76.dp, 64.dp) }
                widths.take(if (isLandscape) 7 else 5).forEach { w ->
                    Box(
                        modifier = Modifier
                            .width(w)
                            .height(30.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .shimmerFill(phase, base, highlight),
                    )
                }
            }

            // Video card grid silhouette
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                repeat(rows) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        repeat(cols) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .aspectRatio(16f / 9f)
                                        .clip(RoundedCornerShape(10.dp))
                                        .shimmerFill(phase, base, highlight),
                                )
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(34.dp)
                                            .clip(CircleShape)
                                            .shimmerFill(phase, base, highlight),
                                    )
                                    Column(
                                        modifier = Modifier.weight(1f),
                                        verticalArrangement = Arrangement.spacedBy(7.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth(0.92f)
                                                .height(14.dp)
                                                .clip(RoundedCornerShape(5.dp))
                                                .shimmerFill(phase, base, highlight),
                                        )
                                        Box(
                                            modifier = Modifier
                                                .fillMaxWidth(0.58f)
                                                .height(11.dp)
                                                .clip(RoundedCornerShape(5.dp))
                                                .shimmerFill(phase, base, highlight),
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Subtle monochrome status pill at bottom-center
        Surface(
            shape = CircleShape,
            color = SubJumpColors.PopoverSurface,
            border = BorderStroke(1.dp, SubJumpColors.Border),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 22.dp),
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(7.dp)
                        .clip(CircleShape)
                        .background(SubJumpColors.Accent),
                )
                Text(
                    text = "正在同步推荐流…",
                    color = SubJumpColors.TextSecondary,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                )
            }
        }
    }
}

/**
 * Brief dark placeholder covering the player area during Home -> Watch SPA switch so raw YouTube
 * sidebar/comments never flash before study-mode CSS locks in.
 */
@Composable
fun WatchStageSkeletonOverlay(
    modifier: Modifier = Modifier,
) {
    val phase = rememberShimmerPhase()
    val base = SubJumpColors.ShimmerBase
    val highlight = SubJumpColors.ShimmerHighlight
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color.Black),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(0.76f),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(14.dp))
                    .shimmerFill(phase, base, highlight),
            )
            Box(
                modifier = Modifier
                    .width(180.dp)
                    .height(10.dp)
                    .clip(CircleShape)
                    .shimmerFill(phase, base, highlight),
            )
        }
    }
}

/**
 * Right subtitle panel loading placeholder: exact CueCard rhythm so arriving cues smoothly crossfade
 * into place with zero layout popping.
 */
@Composable
fun SubtitlePanelSkeleton(
    modifier: Modifier = Modifier,
) {
    val phase = rememberShimmerPhase()
    val base = SubJumpColors.ShimmerBase
    val highlight = SubJumpColors.ShimmerHighlight
    val lineRatios = remember { listOf(0.88f, 0.72f, 0.94f, 0.66f, 0.84f, 0.78f) }
    val secondLineRatios = remember { listOf(0.56f, 0.42f, 0.64f, 0.36f, 0.52f, 0.48f) }

    Column(
        modifier = modifier
            .fillMaxSize()
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        repeat(6) { idx ->
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = if (idx == 1) SubJumpColors.SurfaceElevated else Color.Transparent,
                border = if (idx == 1) BorderStroke(1.dp, SubJumpColors.Border) else null,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 11.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Box(
                            modifier = Modifier
                                .width(38.dp)
                                .height(10.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .shimmerFill(phase, base, highlight),
                        )
                        Box(
                            modifier = Modifier
                                .width(44.dp)
                                .height(10.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .shimmerFill(phase, base, highlight),
                        )
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(lineRatios[idx])
                            .height(15.dp)
                            .clip(RoundedCornerShape(5.dp))
                            .shimmerFill(phase, base, highlight),
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(secondLineRatios[idx])
                            .height(14.dp)
                            .clip(RoundedCornerShape(5.dp))
                            .shimmerFill(phase, base, highlight),
                    )
                    Spacer(modifier = Modifier.height(1.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(0.62f)
                            .height(11.dp)
                            .clip(RoundedCornerShape(4.dp))
                            .shimmerFill(phase, base, highlight),
                    )
                }
            }
        }
    }
}

/**
 * Compact AI thinking shimmer lines for the floating inspector panel.
 */
@Composable
fun AiThinkingShimmer(
    modifier: Modifier = Modifier,
) {
    val phase = rememberShimmerPhase()
    val base = SubJumpColors.ShimmerBase
    val highlight = SubJumpColors.ShimmerHighlight
    val widths = remember { listOf(0.45f, 0.94f, 0.82f, 0.68f, 0.88f) }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        widths.forEachIndexed { idx, w ->
            Box(
                modifier = Modifier
                    .fillMaxWidth(w)
                    .height(if (idx == 0) 11.dp else 13.dp)
                    .clip(RoundedCornerShape(5.dp))
                    .shimmerFill(phase, base, highlight),
            )
        }
    }
}

/**
 * Fixed-height subtle translation placeholder bar so streaming Chinese translations never shift CueCard heights.
 */
@Composable
fun TranslationLinePlaceholder(
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .padding(vertical = 3.dp)
            .fillMaxWidth(0.58f)
            .height(12.dp)
            .clip(RoundedCornerShape(4.dp))
            .background(SubJumpColors.ShimmerHighlight),
    )
}
