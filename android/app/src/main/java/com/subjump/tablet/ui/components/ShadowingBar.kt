package com.subjump.tablet.ui.components

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.subjump.tablet.model.ShadowingPhase
import com.subjump.tablet.model.ShadowingState
import com.subjump.tablet.ui.theme.BouncySurface
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.TabularNumTextStyle

@Composable
fun LoopRangeBanner(
    visible: Boolean,
    startIndex: Int,
    endIndex: Int,
    totalCues: Int,
    onShrinkEnd: () -> Unit,
    onExtendEnd: () -> Unit,
    onOpenShadowing: () -> Unit,
    onClearLoop: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val view = LocalView.current
    AnimatedVisibility(
        visible = visible && startIndex >= 0 && totalCues > 0,
        enter = expandVertically(tween(170)) + fadeIn(tween(140)),
        exit = shrinkVertically(tween(140)) + fadeOut(tween(110)),
        modifier = modifier,
    ) {
        val safeEnd = endIndex.coerceIn(startIndex.coerceAtLeast(0), (totalCues - 1).coerceAtLeast(0))
        val spanCount = (safeEnd - startIndex + 1).coerceAtLeast(1)
        val canShrink = safeEnd > startIndex
        val canExtend = safeEnd < totalCues - 1

        Surface(
            color = SubJumpColors.AccentSoft,
            border = BorderStroke(0.5.dp, SubJumpColors.AccentBorder),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    imageVector = SubJumpIcons.Repeat,
                    contentDescription = null,
                    tint = SubJumpColors.Accent,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = if (spanCount == 1) {
                        "单句循环 · 第 ${startIndex + 1} 句"
                    } else {
                        "A-B 循环 · 第 ${startIndex + 1}–${safeEnd + 1} 句（$spanCount 句）"
                    },
                    color = SubJumpColors.TextPrimary,
                    fontSize = 11.5.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )

                BouncySurface(
                    onClick = {
                        SubJumpHaptics.tick(view)
                        onShrinkEnd()
                    },
                    enabled = canShrink,
                    shape = RoundedCornerShape(7.dp),
                    color = SubJumpColors.SurfaceElevated,
                    borderColor = SubJumpColors.Border,
                    animateColors = false,
                    pressedScale = 0.90f,
                ) {
                    Text(
                        text = "-1句",
                        color = if (canShrink) SubJumpColors.TextPrimary else SubJumpColors.TextDim,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                    )
                }

                BouncySurface(
                    onClick = {
                        SubJumpHaptics.tick(view)
                        onExtendEnd()
                    },
                    enabled = canExtend,
                    shape = RoundedCornerShape(7.dp),
                    color = SubJumpColors.SurfaceElevated,
                    borderColor = SubJumpColors.Border,
                    animateColors = false,
                    pressedScale = 0.90f,
                ) {
                    Text(
                        text = "+1句",
                        color = if (canExtend) SubJumpColors.Accent else SubJumpColors.TextDim,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                    )
                }

                BouncySurface(
                    onClick = {
                        SubJumpHaptics.tick(view)
                        onOpenShadowing()
                    },
                    shape = RoundedCornerShape(7.dp),
                    color = SubJumpColors.SurfaceElevated,
                    borderColor = SubJumpColors.Border,
                    animateColors = false,
                    pressedScale = 0.90f,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Icon(SubJumpIcons.Mic, contentDescription = "跟读", tint = SubJumpColors.Accent, modifier = Modifier.size(12.dp))
                        Text("跟读", color = SubJumpColors.TextPrimary, fontSize = 11.sp, fontWeight = FontWeight.Medium)
                    }
                }

                BouncySurface(
                    onClick = {
                        SubJumpHaptics.tick(view)
                        onClearLoop()
                    },
                    shape = CircleShape,
                    color = SubJumpColors.SurfaceElevated,
                    borderColor = SubJumpColors.Border,
                    animateColors = false,
                    pressedScale = 0.88f,
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Close,
                        contentDescription = "关闭循环",
                        tint = SubJumpColors.TextSecondary,
                        modifier = Modifier
                            .padding(4.dp)
                            .size(12.dp),
                    )
                }
            }
        }
    }
}

@Composable
fun ShadowingStudioBar(
    state: ShadowingState,
    onStartRecording: () -> Unit,
    onStopRecording: () -> Unit,
    onPlayOriginal: () -> Unit,
    onPlayRecording: () -> Unit,
    onPlayCompare: () -> Unit,
    onStopPlayback: () -> Unit,
    onClose: () -> Unit,
    onPermissionDenied: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val view = LocalView.current

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        if (granted) onStartRecording() else onPermissionDenied()
    }

    fun requestOrRecord() {
        if (state.phase == ShadowingPhase.RECORDING) {
            SubJumpHaptics.tick(view)
            onStopRecording()
            return
        }
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED
        SubJumpHaptics.tick(view)
        if (granted) {
            onStartRecording()
        } else {
            permissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    AnimatedVisibility(
        visible = state.panelOpen,
        enter = expandVertically(tween(180)) + fadeIn(tween(150)),
        exit = shrinkVertically(tween(150)) + fadeOut(tween(120)),
        modifier = modifier,
    ) {
        val levelAnim by animateFloatAsState(
            targetValue = if (state.phase == ShadowingPhase.RECORDING) state.amplitude.coerceIn(0.08f, 1f) else 0f,
            animationSpec = tween(75),
            label = "shadow_level",
        )
        val rangeLabel = when {
            state.startCueIndex < 0 -> "跟读对比"
            state.endCueIndex > state.startCueIndex -> "跟读 · 第 ${state.startCueIndex + 1}–${state.endCueIndex + 1} 句"
            else -> "跟读 · 第 ${state.startCueIndex + 1} 句"
        }
        val statusText = when (state.phase) {
            ShadowingPhase.RECORDING -> String.format("录音中 %.1fs", state.recordingDurationMs / 1000f)
            ShadowingPhase.PLAYING_ORIGINAL -> "正在播原声…"
            ShadowingPhase.PLAYING_RECORDING -> "正在播录音…"
            ShadowingPhase.IDLE -> when {
                !state.error.isNullOrBlank() -> state.error
                state.hasRecording -> String.format("已录 %.1fs · 可回放或原声对比", state.recordingDurationMs / 1000f)
                else -> "点击开始跟读，自动暂停视频"
            }
        }

        Surface(
            color = SubJumpColors.SurfaceElevated,
            border = BorderStroke(0.8.dp, if (state.phase == ShadowingPhase.RECORDING) SubJumpColors.Danger else SubJumpColors.BorderStrong),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 9.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Icon(
                        imageVector = SubJumpIcons.Mic,
                        contentDescription = null,
                        tint = if (state.phase == ShadowingPhase.RECORDING) SubJumpColors.Danger else SubJumpColors.Accent,
                        modifier = Modifier.size(15.dp),
                    )
                    Text(
                        text = rangeLabel,
                        color = SubJumpColors.TextPrimary,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = statusText,
                        color = if (state.phase == ShadowingPhase.RECORDING) SubJumpColors.Danger else SubJumpColors.TextSecondary,
                        fontSize = 11.5.sp,
                        style = TabularNumTextStyle,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    BouncySurface(
                        onClick = {
                            SubJumpHaptics.tick(view)
                            onClose()
                        },
                        shape = CircleShape,
                        color = SubJumpColors.Canvas,
                        borderColor = SubJumpColors.Border,
                        animateColors = false,
                        pressedScale = 0.88f,
                    ) {
                        Icon(
                            imageVector = SubJumpIcons.Close,
                            contentDescription = "关闭跟读",
                            tint = SubJumpColors.TextSecondary,
                            modifier = Modifier
                                .padding(4.dp)
                                .size(13.dp),
                        )
                    }
                }

                // Live mic amplitude bar while recording
                if (state.phase == ShadowingPhase.RECORDING) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(5.dp)
                            .clip(CircleShape)
                            .background(SubJumpColors.Border),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(levelAnim)
                                .fillMaxHeight()
                                .clip(CircleShape)
                                .background(SubJumpColors.Danger),
                        )
                    }
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(7.dp),
                ) {
                    // 1. Record / Stop
                    val isRec = state.phase == ShadowingPhase.RECORDING
                    BouncySurface(
                        onClick = { requestOrRecord() },
                        shape = RoundedCornerShape(9.dp),
                        color = if (isRec) SubJumpColors.Danger else SubJumpColors.Accent,
                        borderColor = if (isRec) SubJumpColors.Danger else SubJumpColors.Accent,
                        pressedScale = 0.92f,
                        modifier = Modifier.weight(1.1f),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = if (isRec) SubJumpIcons.Stop else SubJumpIcons.Mic,
                                contentDescription = null,
                                tint = SubJumpColors.AccentOn,
                                modifier = Modifier.size(13.dp),
                            )
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(
                                text = if (isRec) "停止" else if (state.hasRecording) "重录" else "录音",
                                color = SubJumpColors.AccentOn,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                        }
                    }

                    // 2. Original audio
                    val playingOrig = state.phase == ShadowingPhase.PLAYING_ORIGINAL
                    BouncySurface(
                        onClick = {
                            SubJumpHaptics.tick(view)
                            if (playingOrig) onStopPlayback() else onPlayOriginal()
                        },
                        enabled = !isRec,
                        shape = RoundedCornerShape(9.dp),
                        color = if (playingOrig) SubJumpColors.AccentSoft else SubJumpColors.Canvas,
                        borderColor = if (playingOrig) SubJumpColors.AccentBorder else SubJumpColors.Border,
                        pressedScale = 0.92f,
                        modifier = Modifier.weight(0.95f),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = if (playingOrig) SubJumpIcons.Stop else SubJumpIcons.Volume,
                                contentDescription = null,
                                tint = if (playingOrig) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                                modifier = Modifier.size(13.dp),
                            )
                            Spacer(modifier = Modifier.width(3.dp))
                            Text(
                                text = "原声",
                                color = if (isRec) SubJumpColors.TextDim else SubJumpColors.TextPrimary,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                            )
                        }
                    }

                    // 3. Play user recording
                    val playingRec = state.phase == ShadowingPhase.PLAYING_RECORDING
                    val canPlayRec = state.hasRecording && !isRec
                    BouncySurface(
                        onClick = {
                            SubJumpHaptics.tick(view)
                            if (playingRec) onStopPlayback() else onPlayRecording()
                        },
                        enabled = canPlayRec,
                        shape = RoundedCornerShape(9.dp),
                        color = if (playingRec) SubJumpColors.AccentSoft else SubJumpColors.Canvas,
                        borderColor = if (playingRec) SubJumpColors.AccentBorder else SubJumpColors.Border,
                        pressedScale = 0.92f,
                        modifier = Modifier.weight(0.95f),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = if (playingRec) SubJumpIcons.Stop else SubJumpIcons.Play,
                                contentDescription = null,
                                tint = if (canPlayRec) SubJumpColors.Accent else SubJumpColors.TextDim,
                                modifier = Modifier.size(12.dp),
                            )
                            Spacer(modifier = Modifier.width(3.dp))
                            Text(
                                text = "听录音",
                                color = if (canPlayRec) SubJumpColors.TextPrimary else SubJumpColors.TextDim,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.Medium,
                                maxLines = 1,
                            )
                        }
                    }

                    // 4. Auto A/B Compare (Original -> Recording)
                    val canCompare = state.hasRecording && !isRec
                    BouncySurface(
                        onClick = {
                            SubJumpHaptics.tick(view)
                            if (playingOrig || playingRec) onStopPlayback() else onPlayCompare()
                        },
                        enabled = canCompare,
                        shape = RoundedCornerShape(9.dp),
                        color = if (canCompare) SubJumpColors.AccentSoft else SubJumpColors.Canvas,
                        borderColor = if (canCompare) SubJumpColors.AccentBorder else SubJumpColors.Border,
                        pressedScale = 0.92f,
                        modifier = Modifier.weight(1.1f),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 7.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = SubJumpIcons.Headphones,
                                contentDescription = null,
                                tint = if (canCompare) SubJumpColors.Accent else SubJumpColors.TextDim,
                                modifier = Modifier.size(13.dp),
                            )
                            Spacer(modifier = Modifier.width(3.dp))
                            Text(
                                text = "原声对比",
                                color = if (canCompare) SubJumpColors.Accent else SubJumpColors.TextDim,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
    }
}
