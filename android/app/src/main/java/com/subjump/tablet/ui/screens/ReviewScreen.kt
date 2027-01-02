package com.subjump.tablet.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.data.GlideSrsScheduler
import com.subjump.tablet.model.ReviewAutoPlayMode
import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.VocabItem
import com.subjump.tablet.model.formatTimestamp
import com.subjump.tablet.ui.components.highlightTargetInSentence
import com.subjump.tablet.ui.theme.BouncySurface
import com.subjump.tablet.ui.theme.CelebrationBurstOverlay
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.SubJumpSegmentedControl
import com.subjump.tablet.ui.theme.SubJumpStyle
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import com.subjump.tablet.ui.theme.bouncyClickable
import kotlinx.coroutines.delay
import kotlin.math.roundToInt

private val LEGACY_POS_ONLY_NOTE_RE = Regex("^\\[[^\\]\\s]{1,12}\\]$")
private val MEANING_SENSE_SPLIT_RE = Regex("[；;]+")

private fun cleanLegacyPosOnlyNotes(raw: String): String {
    val trimmed = raw.trim()
    return if (LEGACY_POS_ONLY_NOTE_RE.matches(trimmed)) "" else trimmed
}

private fun cleanDisplayMeaning(raw: String): String {
    val trimmed = raw.trim()
    if (trimmed.isEmpty()) return ""
    return trimmed.lines().joinToString("\n") { line ->
        val trimmedLine = line.trim()
        val closeBracket = if (trimmedLine.startsWith("[")) trimmedLine.indexOf(']') else -1
        val prefix = if (closeBracket > 0) trimmedLine.substring(0, closeBracket + 1) + " " else ""
        val body = if (closeBracket > 0) trimmedLine.substring(closeBracket + 1).trim() else trimmedLine
        val parts = body.split(MEANING_SENSE_SPLIT_RE).map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        if (parts.isEmpty()) trimmedLine else prefix + parts.joinToString("；")
    }
}

private enum class ReviewTabMode {
    FLASHCARD,
    LIBRARY,
}

private enum class LibrarySortMode(val labelZh: String) {
    NEWEST("最新收藏"),
    DUE_SOON("最早到期"),
    HARDEST("易忘优先"),
    ALPHABETICAL("字母 A-Z"),
}

private enum class CardPhase {
    FRONT,
    REVEALED,
}

private enum class InitialChoice {
    KNOW,
    DONT_KNOW,
}

private data class ReviewUndoEntry(
    val snapshot: VocabItem,
    val passedToday: Boolean,
)

@Composable
fun ReviewScreen(
    items: List<VocabItem>,
    isFromWatchPage: Boolean,
    queueOrder: ReviewQueueOrder,
    autoPlayMode: ReviewAutoPlayMode,
    onBack: () -> Unit,
    onSpeak: (String) -> Unit,
    onSelectOrder: (ReviewQueueOrder) -> Unit,
    onSelectAutoPlay: (ReviewAutoPlayMode) -> Unit,
    onGlideGrade: (item: VocabItem, rawGrade: Int, revealStage: Int, elapsedMs: Long) -> GlideSrsScheduler.MainScheduleResult,
    onUndoSnapshot: (VocabItem) -> Unit,
    onSetMastered: (VocabItem, Boolean) -> Unit,
    onEditItem: (VocabItem) -> Unit,
    onDeleteItem: (Long) -> Unit,
    onJumpToVideo: (VocabItem) -> Unit,
    onAddManual: (term: String, category: VocabCategory, meaning: String, notes: String, example: String) -> Unit,
    onExportJson: () -> String,
    onImportJson: (String) -> Unit,
    onCopiedJson: () -> Unit,
) {
    var mode by remember { mutableStateOf(ReviewTabMode.FLASHCARD) }
    var selectedCategory by remember { mutableStateOf<VocabCategory?>(null) }
    var sortMode by remember { mutableStateOf(LibrarySortMode.NEWEST) }
    var searchQuery by remember { mutableStateOf("") }
    var practiceAllMode by remember { mutableStateOf(false) }
    var showAddDialog by remember { mutableStateOf(false) }
    var showBackupDialog by remember { mutableStateOf(false) }
    var editingItem by remember { mutableStateOf<VocabItem?>(null) }
    var orderMenuOpen by remember { mutableStateOf(false) }
    var autoPlayMenuOpen by remember { mutableStateOf(false) }

    // Active Glide session queue state (supports re-insertion until dailyScore >= 5, undo stack, and manual master)
    var sessionQueue by remember { mutableStateOf<List<VocabItem>>(emptyList()) }
    var sessionTotal by remember { mutableIntStateOf(0) }
    var sessionDone by remember { mutableIntStateOf(0) }
    var sessionSpilled by remember { mutableIntStateOf(0) }
    var undoStack by remember { mutableStateOf<List<ReviewUndoEntry>>(emptyList()) }
    var cardTurn by remember { mutableIntStateOf(0) }
    var queueReloadNonce by remember { mutableIntStateOf(0) }
    var celebrationNonce by remember { mutableIntStateOf(0) }

    val filteredByCategory = remember(items, selectedCategory) {
        if (selectedCategory == null) items else items.filter { it.category == selectedCategory }
    }

    val now = remember(items, selectedCategory, mode, sessionDone, queueReloadNonce) { System.currentTimeMillis() }
    val dueItemsCount = remember(filteredByCategory, now) {
        filteredByCategory.count { !it.mastered && it.nextReviewAt <= now }
    }
    val masteredCount = remember(filteredByCategory) {
        filteredByCategory.count { it.mastered }
    }
    val learningCount = remember(filteredByCategory, dueItemsCount, masteredCount) {
        (filteredByCategory.size - dueItemsCount - masteredCount).coerceAtLeast(0)
    }

    // Rebuild session queue cleanly when category, order, practice mode, or explicit reload changes
    LaunchedEffect(selectedCategory, queueOrder, practiceAllMode, queueReloadNonce, items.isEmpty()) {
        val ts = System.currentTimeMillis()
        if (practiceAllMode) {
            val base = filteredByCategory.filter { !it.mastered }.ifEmpty { filteredByCategory }
            sessionQueue = base
            sessionTotal = base.size
            sessionDone = 0
            sessionSpilled = 0
            undoStack = emptyList()
            cardTurn += 1
        } else {
            val assembled = GlideSrsScheduler.assembleMainQueue(
                items = filteredByCategory,
                order = queueOrder,
                nowMillis = ts,
            )
            sessionQueue = assembled.items
            sessionTotal = assembled.items.size
            sessionDone = 0
            sessionSpilled = assembled.spilled
            undoStack = emptyList()
            cardTurn += 1
        }
    }

    // Keep edited/deleted items in sync inside the active session queue without disturbing order
    LaunchedEffect(items) {
        if (sessionQueue.isNotEmpty()) {
            val byId = items.associateBy { it.id }
            val synced = sessionQueue.mapNotNull { queued ->
                val latest = byId[queued.id] ?: return@mapNotNull null
                if (!practiceAllMode && latest.mastered) return@mapNotNull null
                latest.copy(
                    dailyScore = queued.dailyScore,
                    dailyDate = queued.dailyDate,
                )
            }
            if (synced.size != sessionQueue.size || synced != sessionQueue) {
                sessionQueue = synced
            }
        }
    }

    val currentItem = sessionQueue.firstOrNull()
    val view = LocalView.current
    val backLabel = if (isFromWatchPage) "返回视频" else "返回首页"
    val progressFraction = if (sessionTotal > 0) {
        (sessionDone.toFloat() / sessionTotal.toFloat()).coerceIn(0f, 1f)
    } else 0f
    val animatedProgressState = animateFloatAsState(
        targetValue = progressFraction,
        animationSpec = spring(dampingRatio = 0.86f, stiffness = 240f),
        label = "glide_review_progress",
    )

    fun handleCardSubmit(item: VocabItem, rawGrade: Int, revealStage: Int, elapsedMs: Long) {
        if (practiceAllMode) {
            val rest = sessionQueue.drop(1)
            sessionQueue = if (rawGrade <= 1) {
                SubJumpHaptics.reject(view)
                val gap = GlideSrsScheduler.reinsertIndex(0, rawGrade, rest.size)
                rest.take(gap) + item + rest.drop(gap)
            } else {
                SubJumpHaptics.confirm(view)
                sessionDone += 1
                celebrationNonce += 1
                rest
            }
            cardTurn += 1
            return
        }

        val outcome = onGlideGrade(item, rawGrade, revealStage, elapsedMs)
        if (outcome.passedToday) {
            SubJumpHaptics.confirm(view)
            sessionQueue = sessionQueue.drop(1)
            sessionDone += 1
            celebrationNonce += 1
            undoStack = undoStack + ReviewUndoEntry(snapshot = item, passedToday = true)
        } else {
            if (rawGrade <= 1) SubJumpHaptics.reject(view) else SubJumpHaptics.playImpact(view)
            val rest = sessionQueue.drop(1)
            val gap = GlideSrsScheduler.reinsertIndex(
                dailyScore = outcome.updatedItem.dailyScore,
                rawGrade = rawGrade,
                remainingSize = rest.size,
            )
            sessionQueue = rest.take(gap) + outcome.updatedItem + rest.drop(gap)
            undoStack = undoStack + ReviewUndoEntry(snapshot = item, passedToday = false)
        }
        cardTurn += 1
    }

    fun handleUndo() {
        val last = undoStack.lastOrNull() ?: return
        undoStack = undoStack.dropLast(1)
        onUndoSnapshot(last.snapshot)
        val rest = if (last.passedToday) {
            sessionQueue
        } else {
            sessionQueue.filter { it.id != last.snapshot.id }
        }
        sessionQueue = listOf(last.snapshot) + rest
        if (last.passedToday) {
            sessionDone = (sessionDone - 1).coerceAtLeast(0)
        }
        cardTurn += 1
    }

    fun handleMasterCurrent() {
        val target = currentItem ?: return
        SubJumpHaptics.confirm(view)
        onSetMastered(target, true)
        sessionQueue = sessionQueue.drop(1)
        sessionDone += 1
        cardTurn += 1
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SubJumpColors.Canvas),
    ) {
        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val compactHeader = maxWidth < 960.dp

            Column(modifier = Modifier.fillMaxSize()) {
                // GPU-only Top Progress Hairline (zero Measure/Layout passes on progress change)
                if (mode == ReviewTabMode.FLASHCARD) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(2.5.dp)
                            .background(SubJumpColors.Border),
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxSize()
                                .graphicsLayer {
                                    scaleX = animatedProgressState.value
                                    transformOrigin = TransformOrigin(0f, 0.5f)
                                }
                                .background(SubJumpStyle.AccentGradient),
                        )
                    }
                }

                // Top Header Bar (recessed canvas + grouped elevated surface islands)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SubJumpColors.Canvas)
                        .padding(horizontal = 16.dp, vertical = 10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        // Left Visual Block: Back & Title
                        Surface(
                            shape = RoundedCornerShape(13.dp),
                            color = SubJumpColors.SurfaceElevated,
                            border = BorderStroke(1.dp, SubJumpColors.Border),
                        ) {
                            Row(
                                modifier = Modifier.padding(start = 5.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                BouncySurface(
                                    onClick = onBack,
                                    shape = RoundedCornerShape(9.dp),
                                    color = SubJumpColors.Canvas,
                                    borderColor = SubJumpColors.Border,
                                    pressedScale = 0.90f,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(SubJumpIcons.ArrowBack, contentDescription = backLabel, tint = SubJumpColors.TextPrimary, modifier = Modifier.size(15.dp))
                                        Text(backLabel, color = SubJumpColors.TextPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                                    }
                                }

                                Text(
                                    text = "复习本",
                                    color = SubJumpColors.TextPrimary,
                                    fontSize = 16.5.sp,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = (-0.3).sp,
                                )
                            }
                        }

                        if (!compactHeader) {
                            SubJumpSegmentedControl(
                                options = ReviewTabMode.entries,
                                selectedOption = mode,
                                onSelect = { mode = it },
                                label = { tab ->
                                    when (tab) {
                                        ReviewTabMode.FLASHCARD -> "今日复习 ($dueItemsCount)"
                                        ReviewTabMode.LIBRARY -> "全部词库 (${filteredByCategory.size})"
                                    }
                                },
                                icon = { tab ->
                                    when (tab) {
                                        ReviewTabMode.FLASHCARD -> SubJumpIcons.Cards
                                        ReviewTabMode.LIBRARY -> SubJumpIcons.ListView
                                    }
                                },
                                height = 36.dp,
                                fontSize = 12.sp,
                                modifier = Modifier.width(268.dp),
                            )
                        }

                        Spacer(modifier = Modifier.weight(1f))

                        if (mode == ReviewTabMode.FLASHCARD) {
                            // Right Visual Block: Session Preferences & Quick Actions
                            Surface(
                                shape = RoundedCornerShape(13.dp),
                                color = SubJumpColors.SurfaceElevated,
                                border = BorderStroke(1.dp, SubJumpColors.Border),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 5.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    // Auto-play mode selector (Glide review__autoplay)
                                    Box {
                                        BouncySurface(
                                            onClick = { autoPlayMenuOpen = true },
                                            shape = RoundedCornerShape(9.dp),
                                            color = SubJumpColors.Canvas,
                                            borderColor = SubJumpColors.Border,
                                            pressedScale = 0.92f,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                            ) {
                                                Icon(SubJumpIcons.Volume, contentDescription = null, tint = SubJumpColors.TextSecondary, modifier = Modifier.size(14.dp))
                                                Text(autoPlayMode.shortLabelZh, color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                                            }
                                        }
                                        DropdownMenu(
                                            expanded = autoPlayMenuOpen,
                                            onDismissRequest = { autoPlayMenuOpen = false },
                                            containerColor = SubJumpColors.PopoverSurface,
                                            shape = RoundedCornerShape(12.dp),
                                        ) {
                                            ReviewAutoPlayMode.entries.forEach { opt ->
                                                DropdownMenuItem(
                                                    text = {
                                                        Text(
                                                            text = opt.labelZh,
                                                            color = if (opt == autoPlayMode) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                                                            fontWeight = if (opt == autoPlayMode) FontWeight.SemiBold else FontWeight.Normal,
                                                            fontSize = 13.sp,
                                                        )
                                                    },
                                                    trailingIcon = if (opt == autoPlayMode) {
                                                        { Icon(SubJumpIcons.Check, null, tint = SubJumpColors.Accent, modifier = Modifier.size(15.dp)) }
                                                    } else null,
                                                    onClick = {
                                                        autoPlayMenuOpen = false
                                                        onSelectAutoPlay(opt)
                                                    },
                                                )
                                            }
                                        }
                                    }

                                    // Queue order selector (Glide review__order)
                                    Box {
                                        BouncySurface(
                                            onClick = { orderMenuOpen = true },
                                            shape = RoundedCornerShape(9.dp),
                                            color = SubJumpColors.Canvas,
                                            borderColor = SubJumpColors.Border,
                                            pressedScale = 0.92f,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                            ) {
                                                Icon(SubJumpIcons.Sliders, contentDescription = null, tint = SubJumpColors.TextSecondary, modifier = Modifier.size(14.dp))
                                                Text(queueOrder.labelZh, color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                                            }
                                        }
                                        DropdownMenu(
                                            expanded = orderMenuOpen,
                                            onDismissRequest = { orderMenuOpen = false },
                                            containerColor = SubJumpColors.PopoverSurface,
                                            shape = RoundedCornerShape(12.dp),
                                        ) {
                                            ReviewQueueOrder.entries.forEach { opt ->
                                                DropdownMenuItem(
                                                    text = {
                                                        Column {
                                                            Text(
                                                                text = opt.labelZh,
                                                                color = if (opt == queueOrder) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                                                                fontWeight = if (opt == queueOrder) FontWeight.SemiBold else FontWeight.Normal,
                                                                fontSize = 13.sp,
                                                            )
                                                            Text(opt.descZh, color = SubJumpColors.TextMuted, fontSize = 11.sp)
                                                        }
                                                    },
                                                    trailingIcon = if (opt == queueOrder) {
                                                        { Icon(SubJumpIcons.Check, null, tint = SubJumpColors.Accent, modifier = Modifier.size(15.dp)) }
                                                    } else null,
                                                    onClick = {
                                                        orderMenuOpen = false
                                                        onSelectOrder(opt)
                                                        if (opt == ReviewQueueOrder.RANDOM) {
                                                            queueReloadNonce += 1
                                                        }
                                                    },
                                                )
                                            }
                                        }
                                    }

                                    // Undo button (Glide ← 撤销)
                                    if (undoStack.isNotEmpty() && !practiceAllMode) {
                                        BouncySurface(
                                            onClick = { handleUndo() },
                                            shape = RoundedCornerShape(9.dp),
                                            color = SubJumpColors.Canvas,
                                            borderColor = SubJumpColors.BorderStrong,
                                            pressedScale = 0.90f,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Icon(SubJumpIcons.Replay, contentDescription = "撤销", tint = SubJumpColors.TextPrimary, modifier = Modifier.size(14.dp))
                                                Text("撤销", color = SubJumpColors.TextPrimary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                                            }
                                        }
                                    }

                                    // Manual Master button (Glide 已掌握)
                                    if (currentItem != null) {
                                        BouncySurface(
                                            onClick = { handleMasterCurrent() },
                                            shape = RoundedCornerShape(9.dp),
                                            color = SubJumpColors.AccentSoft,
                                            borderColor = SubJumpColors.AccentBorder,
                                            pressedScale = 0.90f,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Icon(SubJumpIcons.Check, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(14.dp))
                                                Text("已掌握", color = SubJumpColors.Accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            if (!compactHeader && items.isNotEmpty()) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    MasteryStatPill(label = "待复习", count = dueItemsCount, color = SubJumpColors.Accent, bg = SubJumpColors.AccentSoft)
                                    MasteryStatPill(label = "巩固中", count = learningCount, color = SubJumpColors.Warning, bg = SubJumpColors.WarningSoft)
                                    MasteryStatPill(label = "已掌握", count = masteredCount, color = SubJumpColors.Success, bg = SubJumpColors.SuccessSoft)
                                }
                            }

                            OutlinedButton(
                                onClick = { showBackupDialog = true },
                                shape = RoundedCornerShape(10.dp),
                                border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                                contentPadding = PaddingValues(horizontal = 11.dp, vertical = 6.dp),
                            ) {
                                Icon(SubJumpIcons.ImportExport, contentDescription = null, tint = SubJumpColors.TextSecondary, modifier = Modifier.size(14.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("备份", color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                            }

                            Button(
                                onClick = { showAddDialog = true },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = SubJumpColors.Accent,
                                    contentColor = SubJumpColors.AccentOn,
                                ),
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            ) {
                                Icon(SubJumpIcons.Add, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(modifier = Modifier.width(4.dp))
                                Text("添加词条", fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                            }
                        }
                    }

                    if (compactHeader) {
                        SubJumpSegmentedControl(
                            options = ReviewTabMode.entries,
                            selectedOption = mode,
                            onSelect = { mode = it },
                            label = { tab ->
                                when (tab) {
                                    ReviewTabMode.FLASHCARD -> "今日复习 ($dueItemsCount)"
                                    ReviewTabMode.LIBRARY -> "全部词库 (${filteredByCategory.size})"
                                }
                            },
                            icon = { tab ->
                                when (tab) {
                                    ReviewTabMode.FLASHCARD -> SubJumpIcons.Cards
                                    ReviewTabMode.LIBRARY -> SubJumpIcons.ListView
                                }
                            },
                            height = 35.dp,
                            fontSize = 12.sp,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                // Category Filter + Library Sort & Search Strip
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(SubJumpColors.Surface)
                        .padding(horizontal = 18.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .horizontalScroll(rememberScrollState()),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            CategoryFilterChip(
                                label = "全部 (${items.size})",
                                selected = selectedCategory == null,
                                onClick = { selectedCategory = null },
                            )
                            VocabCategory.entries.forEach { cat ->
                                val count = items.count { it.category == cat }
                                CategoryFilterChip(
                                    label = "${cat.labelZh} ($count)",
                                    selected = selectedCategory == cat,
                                    onClick = { selectedCategory = cat },
                                )
                            }

                            if (mode == ReviewTabMode.LIBRARY) {
                                Box(
                                    modifier = Modifier
                                        .padding(horizontal = 4.dp)
                                        .width(1.dp)
                                        .height(16.dp)
                                        .background(SubJumpColors.Border),
                                )
                                LibrarySortMode.entries.forEach { sMode ->
                                    val active = sortMode == sMode
                                    BouncySurface(
                                        onClick = { sortMode = sMode },
                                        shape = RoundedCornerShape(8.dp),
                                        color = if (active) SubJumpColors.AccentSoft else Color.Transparent,
                                        borderColor = if (active) SubJumpColors.AccentBorder else SubJumpColors.Border,
                                        pressedScale = 0.90f,
                                    ) {
                                        Text(
                                            text = sMode.labelZh,
                                            color = if (active) SubJumpColors.Accent else SubJumpColors.TextMuted,
                                            fontSize = 11.5.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal,
                                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp),
                                        )
                                    }
                                }
                            }
                        }

                        if (mode == ReviewTabMode.LIBRARY && !compactHeader) {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = { Text("搜索单词、词组、释义…", fontSize = 12.5.sp) },
                                leadingIcon = { Icon(SubJumpIcons.Search, contentDescription = null, tint = SubJumpColors.TextMuted, modifier = Modifier.size(16.dp)) },
                                singleLine = true,
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.width(240.dp),
                            )
                        }
                    }

                    if (mode == ReviewTabMode.LIBRARY && compactHeader) {
                        OutlinedTextField(
                            value = searchQuery,
                            onValueChange = { searchQuery = it },
                            placeholder = { Text("搜索单词、词组、释义…", fontSize = 12.5.sp) },
                            leadingIcon = { Icon(SubJumpIcons.Search, contentDescription = null, tint = SubJumpColors.TextMuted, modifier = Modifier.size(16.dp)) },
                            singleLine = true,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                // Body Stage
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .padding(18.dp),
                ) {
                    if (mode == ReviewTabMode.FLASHCARD) {
                        if (currentItem == null) {
                            EmptyReviewState(
                                hasAnyItems = filteredByCategory.isNotEmpty(),
                                totalCount = filteredByCategory.size,
                                masteredCount = masteredCount,
                                sessionCompleted = sessionDone,
                                canUndo = undoStack.isNotEmpty() && !practiceAllMode,
                                backButtonLabel = if (isFromWatchPage) "返回继续精听视频" else "返回发现页选片",
                                onUndo = { handleUndo() },
                                onPracticeAll = {
                                    practiceAllMode = true
                                    queueReloadNonce += 1
                                },
                                onBackToWatch = onBack,
                            )
                        } else {
                            GlideReviewCardStage(
                                item = currentItem,
                                cardTurn = cardTurn,
                                position = (sessionDone + 1).coerceAtMost(sessionTotal.coerceAtLeast(1)),
                                totalInSession = sessionTotal.coerceAtLeast(1),
                                remainingInQueue = sessionQueue.size,
                                spilledCount = sessionSpilled,
                                isFreePractice = practiceAllMode,
                                autoPlayMode = autoPlayMode,
                                onSpeak = onSpeak,
                                onJumpToVideo = onJumpToVideo,
                                onEdit = { editingItem = currentItem },
                                onSubmit = { rawGrade, revealStage, elapsedMs ->
                                    handleCardSubmit(currentItem, rawGrade, revealStage, elapsedMs)
                                },
                                onExitFreePractice = {
                                    practiceAllMode = false
                                    queueReloadNonce += 1
                                },
                            )
                        }
                    } else {
                        val searchedAndSorted = remember(filteredByCategory, searchQuery, sortMode) {
                            val q = searchQuery.trim().lowercase()
                            val base = if (q.isEmpty()) filteredByCategory
                            else filteredByCategory.filter {
                                it.term.lowercase().contains(q) ||
                                    it.meaning.lowercase().contains(q) ||
                                    it.usageNotes.lowercase().contains(q) ||
                                    it.exampleSentence.lowercase().contains(q)
                            }
                            when (sortMode) {
                                LibrarySortMode.NEWEST -> base.sortedByDescending { it.createdAt }
                                LibrarySortMode.DUE_SOON -> base.sortedWith(
                                    compareBy<VocabItem> { it.mastered }.thenBy { it.nextReviewAt }
                                )
                                LibrarySortMode.HARDEST -> base.sortedWith(
                                    compareByDescending<VocabItem> { it.lapses }.thenByDescending { it.difficulty }
                                )
                                LibrarySortMode.ALPHABETICAL -> base.sortedBy { it.term.lowercase() }
                            }
                        }

                        if (searchedAndSorted.isEmpty()) {
                            Column(
                                modifier = Modifier.align(Alignment.Center),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = if (searchQuery.isNotBlank()) "没有匹配「${searchQuery.trim()}」的词条" else "还没有收藏的词条",
                                    color = SubJumpColors.TextSecondary,
                                    fontSize = 15.5.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    text = "看视频时轻触任意字幕单词或短语，或点「逐词拆」即可一键加入复习",
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 13.sp,
                                )
                            }
                        } else {
                            LazyVerticalGrid(
                                columns = GridCells.Adaptive(minSize = 320.dp),
                                contentPadding = PaddingValues(bottom = 28.dp),
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                items(
                                    items = searchedAndSorted,
                                    key = { it.id },
                                    contentType = { "vocab_card" },
                                ) { item ->
                                    VocabLibraryCard(
                                        item = item,
                                        nowMs = now,
                                        onClick = { editingItem = item },
                                        onSpeak = { onSpeak(item.term) },
                                        onJump = { onJumpToVideo(item) },
                                        onToggleMastered = { onSetMastered(item, !item.mastered) },
                                        onDelete = { onDeleteItem(item.id) },
                                    )
                                }
                            }
                        }
                    }
                    // Tasteful 120Hz celebration sparkle burst when a card passes today (5/5) or graduates
                    CelebrationBurstOverlay(
                        triggerNonce = celebrationNonce,
                        maxRadiusDp = 112.dp,
                        modifier = Modifier
                            .align(Alignment.Center)
                            .size(220.dp),
                    )
                }
            }
        }
    }

    if (showAddDialog) {
        AddVocabDialog(
            onDismiss = { showAddDialog = false },
            onConfirm = { term, cat, meaning, notes, example ->
                onAddManual(term, cat, meaning, notes, example)
                showAddDialog = false
            },
        )
    }

    editingItem?.let { target ->
        EditVocabDialog(
            item = target,
            onDismiss = { editingItem = null },
            onConfirm = { updated ->
                onEditItem(updated)
                editingItem = null
            },
        )
    }

    if (showBackupDialog) {
        BackupVocabDialog(
            exportedJson = onExportJson(),
            onDismiss = { showBackupDialog = false },
            onCopied = onCopiedJson,
            onImport = { raw ->
                onImportJson(raw)
                showBackupDialog = false
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GlideReviewCardStage(
    item: VocabItem,
    cardTurn: Int,
    position: Int,
    totalInSession: Int,
    remainingInQueue: Int,
    spilledCount: Int,
    isFreePractice: Boolean,
    autoPlayMode: ReviewAutoPlayMode,
    onSpeak: (String) -> Unit,
    onJumpToVideo: (VocabItem) -> Unit,
    onEdit: () -> Unit,
    onSubmit: (rawGrade: Int, revealStage: Int, elapsedMs: Long) -> Unit,
    onExitFreePractice: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState()),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        // Subtle session status strip
        Row(
            modifier = Modifier
                .widthIn(max = 660.dp)
                .fillMaxWidth()
                .padding(bottom = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (isFreePractice) {
                    "自由练习 · 第 $position / $totalInSession 张 · 队列余 $remainingInQueue"
                } else {
                    "今日进度 $position / $totalInSession · 队列余 $remainingInQueue 张"
                },
                color = SubJumpColors.TextSecondary,
                fontSize = 12.5.sp,
                fontWeight = FontWeight.Medium,
                style = TabularNumTextStyle,
            )
            if (isFreePractice) {
                TextButton(onClick = onExitFreePractice) {
                    Text("返回今日到期队列", color = SubJumpColors.Accent, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            } else if (spilledCount > 0) {
                Text(
                    text = "另有 $spilledCount 张顺延明天（永不加班）",
                    color = SubJumpColors.TextMuted,
                    fontSize = 11.5.sp,
                )
            }
        }

        AnimatedContent(
            targetState = Pair(item, cardTurn),
            transitionSpec = {
                if (SubJumpMotion.isMinimal) {
                    fadeIn(tween(90)) togetherWith fadeOut(tween(80))
                } else {
                    (slideInHorizontally(spring(dampingRatio = 0.78f, stiffness = 360f)) { it / 4 } +
                        scaleIn(initialScale = 0.95f, animationSpec = SubJumpMotion.ModalEnter) +
                        fadeIn(tween(160)))
                        .togetherWith(
                            slideOutHorizontally(tween(130)) { -it / 4 } +
                                scaleOut(targetScale = 0.96f, animationSpec = tween(120)) +
                                fadeOut(tween(110))
                        )
                }
            },
            label = "glide_card_switch",
        ) { (cardItem, turn) ->
            var phase by remember(cardItem.id, turn) { mutableStateOf(CardPhase.FRONT) }
            var initialChoice by remember(cardItem.id, turn) { mutableStateOf<InitialChoice?>(null) }
            var revealGuard by remember(cardItem.id, turn) { mutableStateOf(false) }
            val appearedAt = remember(cardItem.id, turn) { System.currentTimeMillis() }
            var choiceElapsedMs by remember(cardItem.id, turn) { mutableLongStateOf(0L) }

            val hasContext = cardItem.exampleSentence.isNotBlank()
            val dailyScore = remember(cardItem.dailyScore, cardItem.dailyDate, turn) {
                GlideSrsScheduler.effectiveDailyScore(cardItem, System.currentTimeMillis())
            }
            val stageLabel = when {
                cardItem.repetitions == 0 -> "新卡"
                cardItem.srsState == GlideSrsScheduler.STATE_LEARNING ||
                    cardItem.srsState == GlideSrsScheduler.STATE_RELEARNING -> "学习中"
                else -> "复习 ${cardItem.repetitions} 次"
            }

            // Auto-play on entering a new card (Glide ReviewAutoPlayMode)
            LaunchedEffect(cardItem.id, turn, autoPlayMode) {
                if (autoPlayMode == ReviewAutoPlayMode.OFF) return@LaunchedEffect
                delay(90L)
                when (autoPlayMode) {
                    ReviewAutoPlayMode.SENTENCE -> {
                        val text = cardItem.exampleSentence.ifBlank { cardItem.term }
                        if (text.isNotBlank()) onSpeak(text)
                    }
                    ReviewAutoPlayMode.WORD -> {
                        if (cardItem.term.isNotBlank()) onSpeak(cardItem.term)
                    }
                    ReviewAutoPlayMode.OFF -> Unit
                }
            }

            // 280ms anti-double-tap guard when transitioning FRONT -> REVEALED
            LaunchedEffect(phase) {
                if (phase == CardPhase.REVEALED) {
                    revealGuard = true
                    delay(GlideSrsScheduler.REVEAL_GUARD_MS)
                    revealGuard = false
                }
            }

            fun chooseOnFront(choice: InitialChoice) {
                if (phase != CardPhase.FRONT) return
                choiceElapsedMs = (System.currentTimeMillis() - appearedAt).coerceAtLeast(0L)
                initialChoice = choice
                phase = CardPhase.REVEALED
            }

            fun confirmVerdict(isWrong: Boolean) {
                if (phase != CardPhase.REVEALED || revealGuard) return
                val chosen = initialChoice ?: return
                val nowElapsed = (System.currentTimeMillis() - appearedAt).coerceAtLeast(0L)
                when (chosen) {
                    InitialChoice.KNOW -> {
                        if (!isWrong) {
                            // Cold recall before seeing meaning -> raw=3, revealStage=1, elapsed=choiceElapsedMs
                            onSubmit(3, 1, choiceElapsedMs)
                        } else {
                            // Thought I knew, actually wrong -> Again (1), daily score resets to 0
                            onSubmit(1, if (hasContext) 2 else 1, nowElapsed)
                        }
                    }
                    InitialChoice.DONT_KNOW -> {
                        if (!isWrong) {
                            // Confirmed didn't know -> Again (1), daily score resets to 0
                            onSubmit(1, if (hasContext) 2 else 1, nowElapsed)
                        } else {
                            // Mis-clicked "不认识", actually knew -> conservatively Hard (2)
                            onSubmit(2, if (hasContext) 2 else 1, nowElapsed)
                        }
                    }
                }
            }

            Surface(
                shape = RoundedCornerShape(20.dp),
                color = SubJumpColors.Surface,
                border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                shadowElevation = 10.dp,
                modifier = Modifier
                    .widthIn(max = 660.dp)
                    .fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 24.dp, vertical = 20.dp),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    // 1. Card Meta Strip (Category · Stage · 今日 X/5 · Edit)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            MetaBadge(
                                text = cardItem.category.labelZh,
                                color = SubJumpColors.Accent,
                                bg = SubJumpColors.AccentSoft,
                                border = SubJumpColors.AccentBorder,
                            )
                            MetaBadge(
                                text = stageLabel,
                                color = SubJumpColors.TextSecondary,
                                bg = SubJumpColors.SurfaceElevated,
                                border = SubJumpColors.Border,
                            )
                            if (!isFreePractice) {
                                DailyScorePipsBadge(
                                    score = dailyScore,
                                    target = GlideSrsScheduler.DAILY_PASS_SCORE,
                                )
                            }
                        }

                        BouncySurface(
                            onClick = onEdit,
                            shape = RoundedCornerShape(8.dp),
                            color = SubJumpColors.SurfaceElevated,
                            borderColor = SubJumpColors.Border,
                            pressedScale = 0.90f,
                        ) {
                            Text(
                                text = "修改",
                                color = SubJumpColors.TextSecondary,
                                fontSize = 11.5.sp,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }

                    // 2. Context Sentence (or Bare Headword) + Word/Sentence Pronunciation
                    if (hasContext) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                text = highlightTargetInSentence(
                                    sentence = cardItem.exampleSentence,
                                    rawTarget = cardItem.term,
                                ),
                                color = SubJumpColors.TextPrimary,
                                fontSize = 19.sp,
                                lineHeight = 30.sp,
                                fontWeight = FontWeight.Normal,
                            )

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    text = cardItem.term,
                                    color = SubJumpColors.TextPrimary,
                                    fontSize = 18.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                                if (cardItem.phonetic.isNotBlank()) {
                                    Text(
                                        text = "/${cardItem.phonetic.trim('/')}/",
                                        color = SubJumpColors.TextMuted,
                                        fontSize = 13.sp,
                                    )
                                }
                                Spacer(modifier = Modifier.weight(1f))
                                SoundPillButton(
                                    label = "单词读音",
                                    onClick = { onSpeak(cardItem.term) },
                                )
                                SoundPillButton(
                                    label = "句子读音",
                                    onClick = { onSpeak(cardItem.exampleSentence) },
                                )
                            }
                        }
                    } else {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    text = cardItem.term,
                                    color = SubJumpColors.TextPrimary,
                                    fontSize = 28.sp,
                                    fontWeight = FontWeight.Bold,
                                    letterSpacing = (-0.4).sp,
                                )
                                if (cardItem.phonetic.isNotBlank()) {
                                    Text(
                                        text = "/${cardItem.phonetic.trim('/')}/",
                                        color = SubJumpColors.TextMuted,
                                        fontSize = 13.5.sp,
                                    )
                                }
                            }
                            SoundPillButton(
                                label = "朗读单词",
                                onClick = { onSpeak(cardItem.term) },
                            )
                        }
                    }

                    // 3. Step 2 Revealed Content (句中释义 + 整句翻译 + 原视频出处)
                    AnimatedVisibility(
                        visible = phase == CardPhase.REVEALED,
                        enter = expandVertically(tween(180)) + fadeIn(tween(160)),
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                            // Line 1: 句中释义
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    text = "句中释义",
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Medium,
                                )
                                val cleanMeaning = cleanDisplayMeaning(cardItem.meaning)
                                Text(
                                    text = if (cleanMeaning.isNotBlank()) {
                                        if (cleanMeaning.startsWith(cardItem.term, ignoreCase = true)) {
                                            cleanMeaning
                                        } else {
                                            "${cardItem.term}：$cleanMeaning"
                                        }
                                    } else {
                                        "暂无释义（可点右上角「修改」补充）"
                                    },
                                    color = if (cleanMeaning.isNotBlank()) SubJumpColors.TextPrimary else SubJumpColors.TextMuted,
                                    fontSize = 16.5.sp,
                                    fontWeight = FontWeight.Medium,
                                    lineHeight = 24.sp,
                                )
                                val cleanNotes = cleanLegacyPosOnlyNotes(cardItem.usageNotes)
                                if (cleanNotes.isNotBlank()) {
                                    Text(
                                        text = cleanNotes,
                                        color = SubJumpColors.TextSecondary,
                                        fontSize = 13.sp,
                                        lineHeight = 19.sp,
                                    )
                                }
                            }

                            // Line 3: 整句翻译
                            if (cardItem.exampleTranslation.isNotBlank()) {
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(
                                        text = "整句翻译",
                                        color = SubJumpColors.TextMuted,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                    )
                                    Text(
                                        text = cardItem.exampleTranslation,
                                        color = SubJumpColors.TextSecondary,
                                        fontSize = 14.5.sp,
                                        lineHeight = 21.sp,
                                    )
                                }
                            }

                            // Video source provenance chip + Jump back to video
                            if (cardItem.videoId.isNotBlank() || cardItem.videoTitle.isNotBlank()) {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp),
                                    itemVerticalAlignment = Alignment.CenterVertically,
                                ) {
                                    if (cardItem.videoTitle.isNotBlank()) {
                                        Surface(
                                            shape = CircleShape,
                                            color = SubJumpColors.SurfaceElevated,
                                            border = BorderStroke(1.dp, SubJumpColors.Border),
                                        ) {
                                            Text(
                                                text = "《${cardItem.videoTitle.take(36)}》",
                                                color = SubJumpColors.TextMuted,
                                                fontSize = 11.5.sp,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                            )
                                        }
                                    }
                                    if (cardItem.videoId.isNotBlank()) {
                                        BouncySurface(
                                            onClick = { onJumpToVideo(cardItem) },
                                            shape = CircleShape,
                                            color = SubJumpColors.AccentSoft,
                                            borderColor = SubJumpColors.AccentBorder,
                                            pressedScale = 0.90f,
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Icon(SubJumpIcons.PlayCircle, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(14.dp))
                                                Text(
                                                    text = "回原视频 ${formatTimestamp(cardItem.timestampSec)}",
                                                    color = SubJumpColors.Accent,
                                                    fontSize = 11.5.sp,
                                                    fontWeight = FontWeight.Medium,
                                                    style = TabularNumTextStyle,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.7f))

                    // 4. Two-Step Glide Decision Area
                    if (phase == CardPhase.FRONT) {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(
                                text = "先判断你是否认识这个表达，再核对释义",
                                color = SubJumpColors.TextMuted,
                                fontSize = 12.sp,
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                DecisionButton(
                                    title = "不认识",
                                    subtitle = "显示意思",
                                    bg = SubJumpColors.DangerSoft,
                                    border = SubJumpColors.Danger.copy(alpha = 0.50f),
                                    titleColor = SubJumpColors.Danger,
                                    subtitleColor = SubJumpColors.TextSecondary,
                                    onClick = { chooseOnFront(InitialChoice.DONT_KNOW) },
                                    modifier = Modifier.weight(1f),
                                )
                                DecisionButton(
                                    title = "认识",
                                    subtitle = "显示意思核对",
                                    bg = SubJumpColors.Accent,
                                    border = SubJumpColors.Accent,
                                    titleColor = SubJumpColors.AccentOn,
                                    subtitleColor = SubJumpColors.AccentOn.copy(alpha = 0.82f),
                                    onClick = { chooseOnFront(InitialChoice.KNOW) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    } else {
                        val choseKnow = initialChoice == InitialChoice.KNOW
                        val previewKnowGrade = GlideSrsScheduler.resolveGrade(3, 1, choiceElapsedMs)
                        val previewKnowResult = remember(cardItem.id, turn, previewKnowGrade) {
                            GlideSrsScheduler.scheduleMainReview(cardItem, previewKnowGrade)
                        }
                        val previewHardResult = remember(cardItem.id, turn) {
                            GlideSrsScheduler.scheduleMainReview(cardItem, GlideSrsScheduler.GRADE_HARD)
                        }
                        val knowDelta = GlideSrsScheduler.dailyScoreDelta(previewKnowGrade)

                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Surface(
                                    shape = CircleShape,
                                    color = if (choseKnow) SubJumpColors.SuccessSoft else SubJumpColors.DangerSoft,
                                ) {
                                    Text(
                                        text = if (choseKnow) "已选「认识」" else "已选「不认识」",
                                        color = if (choseKnow) SubJumpColors.Success else SubJumpColors.Danger,
                                        fontSize = 11.5.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                                    )
                                }
                                Text(
                                    text = if (choseKnow) "核对意思后确认，或点「选错了」纠正" else "记住释义后点「下一个词」，误点可纠正",
                                    color = SubJumpColors.TextMuted,
                                    fontSize = 12.sp,
                                )
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                DecisionButton(
                                    title = "选错了",
                                    subtitle = when {
                                        isFreePractice -> if (choseKnow) "记为不认识 · 稍后再练" else "其实认识 · 跳过"
                                        choseKnow -> "记为不认识 · 分数清零"
                                        previewHardResult.passedToday -> "其实认识 · 今日通关 (${GlideSrsScheduler.formatIntervalDays(previewHardResult.intervalDays)})"
                                        else -> "其实认识 · 今日继续 (+1分)"
                                    },
                                    enabled = !revealGuard,
                                    bg = if (choseKnow) SubJumpColors.DangerSoft else SubJumpColors.WarningSoft,
                                    border = if (choseKnow) SubJumpColors.Danger.copy(alpha = 0.50f) else SubJumpColors.Warning.copy(alpha = 0.55f),
                                    titleColor = if (choseKnow) SubJumpColors.Danger else SubJumpColors.Warning,
                                    subtitleColor = SubJumpColors.TextSecondary,
                                    onClick = { confirmVerdict(isWrong = true) },
                                    modifier = Modifier.weight(1f),
                                )
                                DecisionButton(
                                    title = "下一个词",
                                    subtitle = when {
                                        isFreePractice -> if (choseKnow) "确认认识" else "稍后再练"
                                        choseKnow && previewKnowResult.passedToday ->
                                            "确认认识 · 今日通关 (${GlideSrsScheduler.formatIntervalDays(previewKnowResult.intervalDays)})"
                                        choseKnow -> "确认认识 · 今日继续 (+${knowDelta}分)"
                                        else -> "记为不认识 · 分数清零"
                                    },
                                    enabled = !revealGuard,
                                    bg = if (choseKnow) SubJumpColors.Accent else SubJumpColors.SurfaceElevated,
                                    border = if (choseKnow) SubJumpColors.Accent else SubJumpColors.BorderStrong,
                                    titleColor = if (choseKnow) SubJumpColors.AccentOn else SubJumpColors.TextPrimary,
                                    subtitleColor = if (choseKnow) SubJumpColors.AccentOn.copy(alpha = 0.82f) else SubJumpColors.TextSecondary,
                                    onClick = { confirmVerdict(isWrong = false) },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MetaBadge(
    text: String,
    color: Color,
    bg: Color,
    border: Color,
) {
    Surface(
        shape = RoundedCornerShape(7.dp),
        color = bg,
        border = BorderStroke(1.dp, border),
    ) {
        Text(
            text = text,
            color = color,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            style = TabularNumTextStyle,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
        )
    }
}

@Composable
private fun SoundPillButton(
    label: String,
    onClick: () -> Unit,
) {
    BouncySurface(
        onClick = onClick,
        shape = CircleShape,
        color = SubJumpColors.SurfaceElevated,
        borderColor = SubJumpColors.Border,
        pressedScale = 0.90f,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Icon(
                imageVector = SubJumpIcons.Volume,
                contentDescription = label,
                tint = SubJumpColors.Accent,
                modifier = Modifier.size(13.5.dp),
            )
            Text(
                text = label,
                color = SubJumpColors.TextSecondary,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
            )
        }
    }
}

@Composable
private fun DecisionButton(
    title: String,
    subtitle: String,
    bg: Color,
    border: Color,
    titleColor: Color,
    subtitleColor: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    BouncySurface(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(13.dp),
        color = bg,
        borderColor = border,
        pressedScale = 0.93f,
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = title,
                color = titleColor,
                fontSize = 15.sp,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = subtitle,
                color = subtitleColor,
                fontSize = 11.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                style = TabularNumTextStyle,
            )
        }
    }
}

@Composable
private fun MasteryStatPill(
    label: String,
    count: Int,
    color: Color,
    bg: Color,
) {
    Surface(
        shape = CircleShape,
        color = bg,
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(6.dp)
                    .clip(CircleShape)
                    .background(color),
            )
            Text(
                text = "$label $count",
                color = SubJumpColors.TextPrimary,
                fontSize = 11.5.sp,
                fontWeight = FontWeight.Medium,
                style = TabularNumTextStyle,
            )
        }
    }
}

@Composable
private fun EmptyReviewState(
    hasAnyItems: Boolean,
    totalCount: Int,
    masteredCount: Int,
    sessionCompleted: Int,
    canUndo: Boolean,
    backButtonLabel: String,
    onUndo: () -> Unit,
    onPracticeAll: () -> Unit,
    onBackToWatch: () -> Unit,
) {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = SubJumpColors.Surface,
            border = BorderStroke(1.dp, SubJumpColors.Border),
            modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(30.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Surface(
                    shape = CircleShape,
                    color = SubJumpColors.AccentSoft,
                    border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    modifier = Modifier.size(52.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = SubJumpIcons.CheckCircle,
                            contentDescription = null,
                            tint = SubJumpColors.Accent,
                            modifier = Modifier.size(26.dp),
                        )
                    }
                }
                Text(
                    text = when {
                        !hasAnyItems -> "复习本还是空的"
                        sessionCompleted > 0 -> "今天的复习做完了"
                        else -> "今天没有到期的卡片"
                    },
                    color = SubJumpColors.TextPrimary,
                    fontSize = 19.sp,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = if (hasAnyItems) {
                        "共收藏 $totalCount 条（已掌握 $masteredCount 条）。每天最多 15 分钟，超出的自动顺延到明天——复习不加班。"
                    } else {
                        "看视频时轻触任意字幕单词或短语，或点「逐词拆」中的词条，即可一键加入复习。"
                    },
                    color = SubJumpColors.TextSecondary,
                    fontSize = 13.5.sp,
                    lineHeight = 20.sp,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (canUndo) {
                        OutlinedButton(
                            onClick = onUndo,
                            shape = RoundedCornerShape(11.dp),
                            border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                        ) {
                            Text("撤销上一张", color = SubJumpColors.TextPrimary)
                        }
                    }
                    if (hasAnyItems) {
                        OutlinedButton(
                            onClick = onPracticeAll,
                            shape = RoundedCornerShape(11.dp),
                            border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                        ) {
                            Text("自由刷全部卡片", color = SubJumpColors.TextPrimary)
                        }
                    }
                    Button(
                        onClick = onBackToWatch,
                        colors = ButtonDefaults.buttonColors(containerColor = SubJumpColors.Accent, contentColor = SubJumpColors.AccentOn),
                        shape = RoundedCornerShape(11.dp),
                    ) {
                        Text(backButtonLabel, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        }
    }
}

@Composable
private fun VocabLibraryCard(
    item: VocabItem,
    nowMs: Long,
    onClick: () -> Unit,
    onSpeak: () -> Unit,
    onJump: () -> Unit,
    onToggleMastered: () -> Unit,
    onDelete: () -> Unit,
) {
    val isDue = !item.mastered && item.nextReviewAt <= nowMs
    val statusLabel = when {
        item.mastered -> "已掌握"
        item.repetitions == 0 -> "新词"
        isDue -> "待复习"
        else -> "巩固 · ${item.intervalDays.coerceAtLeast(1.0).roundToInt()}天"
    }
    val statusColor = when {
        item.mastered -> SubJumpColors.Success
        isDue -> SubJumpColors.Accent
        else -> SubJumpColors.TextSecondary
    }
    val statusBg = when {
        item.mastered -> SubJumpColors.SuccessSoft
        isDue -> SubJumpColors.AccentSoft
        else -> SubJumpColors.SurfaceHighlight
    }

    Surface(
        shape = RoundedCornerShape(15.dp),
        color = SubJumpColors.SurfaceElevated,
        border = BorderStroke(1.dp, SubJumpColors.Border),
        modifier = Modifier
            .fillMaxWidth()
            .bouncyClickable(pressedScale = 0.982f, onClick = onClick),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = SubJumpColors.SurfaceHighlight,
                ) {
                    Text(
                        text = item.category.labelZh,
                        color = SubJumpColors.TextSecondary,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                    )
                }
                Spacer(modifier = Modifier.width(6.dp))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = statusBg,
                ) {
                    Text(
                        text = statusLabel,
                        color = statusColor,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        style = TabularNumTextStyle,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                    )
                }
                Spacer(modifier = Modifier.weight(1f))
                BouncySurface(
                    onClick = onToggleMastered,
                    shape = RoundedCornerShape(6.dp),
                    color = SubJumpColors.Surface,
                    borderColor = SubJumpColors.Border,
                    pressedScale = 0.90f,
                ) {
                    Text(
                        text = if (item.mastered) "恢复复习" else "已掌握",
                        color = SubJumpColors.TextSecondary,
                        fontSize = 10.5.sp,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 3.dp),
                    )
                }
                IconButton(onClick = onSpeak, modifier = Modifier.size(28.dp)) {
                    Icon(SubJumpIcons.Volume, contentDescription = "朗读", tint = SubJumpColors.TextSecondary, modifier = Modifier.size(15.dp))
                }
                if (item.videoId.isNotBlank()) {
                    IconButton(onClick = onJump, modifier = Modifier.size(28.dp)) {
                        Icon(SubJumpIcons.PlayCircle, contentDescription = "跳回原视频", tint = SubJumpColors.Accent, modifier = Modifier.size(15.dp))
                    }
                }
                IconButton(onClick = onDelete, modifier = Modifier.size(28.dp)) {
                    Icon(SubJumpIcons.Trash, contentDescription = "删除", tint = SubJumpColors.TextMuted, modifier = Modifier.size(14.5.dp))
                }
            }

            Row(
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    text = item.term,
                    color = SubJumpColors.TextPrimary,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (item.phonetic.isNotBlank()) {
                    Text(
                        text = "/${item.phonetic.trim('/')}/",
                        color = SubJumpColors.TextMuted,
                        fontSize = 12.sp,
                        maxLines = 1,
                    )
                }
            }

            if (item.meaning.isNotBlank()) {
                Text(
                    text = cleanDisplayMeaning(item.meaning),
                    color = SubJumpColors.TextPrimary,
                    fontSize = 13.5.sp,
                    lineHeight = 19.sp,
                    maxLines = 3,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            val cleanCardNotes = cleanLegacyPosOnlyNotes(item.usageNotes)
            if (cleanCardNotes.isNotBlank()) {
                Text(
                    text = cleanCardNotes,
                    color = SubJumpColors.TextSecondary,
                    fontSize = 12.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (item.exampleSentence.isNotBlank()) {
                Text(
                    text = "“${item.exampleSentence}”",
                    color = SubJumpColors.TextMuted,
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun CategoryFilterChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    BouncySurface(
        onClick = onClick,
        shape = RoundedCornerShape(9.dp),
        color = if (selected) SubJumpColors.Accent else SubJumpColors.SurfaceElevated,
        borderColor = if (selected) SubJumpColors.Accent else SubJumpColors.Border,
        pressedScale = 0.90f,
    ) {
        Text(
            text = label,
            color = if (selected) SubJumpColors.AccentOn else SubJumpColors.TextSecondary,
            fontSize = 12.sp,
            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
            style = TabularNumTextStyle,
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
        )
    }
}

@Composable
private fun AddVocabDialog(
    onDismiss: () -> Unit,
    onConfirm: (String, VocabCategory, String, String, String) -> Unit,
) {
    var term by remember { mutableStateOf("") }
    var category by remember { mutableStateOf(VocabCategory.COLLOCATION) }
    var meaning by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var example by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SubJumpColors.SurfaceElevated,
        title = { Text("手动添加词条", color = SubJumpColors.TextPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                SubJumpSegmentedControl(
                    options = VocabCategory.entries,
                    selectedOption = category,
                    onSelect = { category = it },
                    label = { it.labelZh },
                    height = 34.dp,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = term,
                    onValueChange = { term = it },
                    label = { Text("单词 / 词组 / 固定搭配") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = meaning,
                    onValueChange = { meaning = it },
                    label = { Text("中文释义") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("用法 / 搭配结构说明（可选）") },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = example,
                    onValueChange = { example = it },
                    label = { Text("例句（可选）") },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { if (term.isNotBlank()) onConfirm(term, category, meaning, notes, example) },
                enabled = term.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = SubJumpColors.Accent, contentColor = SubJumpColors.AccentOn),
            ) {
                Text("保存", fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消", color = SubJumpColors.TextSecondary) }
        },
    )
}

@Composable
private fun EditVocabDialog(
    item: VocabItem,
    onDismiss: () -> Unit,
    onConfirm: (VocabItem) -> Unit,
) {
    var term by remember(item.id) { mutableStateOf(item.term) }
    var category by remember(item.id) { mutableStateOf(item.category) }
    var phonetic by remember(item.id) { mutableStateOf(item.phonetic) }
    var meaning by remember(item.id) { mutableStateOf(item.meaning) }
    var notes by remember(item.id) { mutableStateOf(item.usageNotes) }
    var example by remember(item.id) { mutableStateOf(item.exampleSentence) }
    var exampleZh by remember(item.id) { mutableStateOf(item.exampleTranslation) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SubJumpColors.SurfaceElevated,
        title = { Text("编辑词条", color = SubJumpColors.TextPrimary) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                SubJumpSegmentedControl(
                    options = VocabCategory.entries,
                    selectedOption = category,
                    onSelect = { category = it },
                    label = { it.labelZh },
                    height = 34.dp,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = term,
                    onValueChange = { term = it },
                    label = { Text("单词 / 词组 / 固定搭配") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = phonetic,
                    onValueChange = { phonetic = it },
                    label = { Text("音标（可选）") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = meaning,
                    onValueChange = { meaning = it },
                    label = { Text("中文释义") },
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("语境与用法笔记（可选）") },
                    maxLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = example,
                    onValueChange = { example = it },
                    label = { Text("英文例句（可选）") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = exampleZh,
                    onValueChange = { exampleZh = it },
                    label = { Text("例句中文（可选）") },
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    if (term.isNotBlank()) {
                        onConfirm(
                            item.copy(
                                term = term.trim(),
                                category = category,
                                phonetic = phonetic.trim(),
                                meaning = meaning.trim(),
                                usageNotes = notes.trim(),
                                exampleSentence = example.trim(),
                                exampleTranslation = exampleZh.trim(),
                            )
                        )
                    }
                },
                enabled = term.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = SubJumpColors.Accent, contentColor = SubJumpColors.AccentOn),
            ) {
                Text("保存修改", fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("取消", color = SubJumpColors.TextSecondary) }
        },
    )
}

@Composable
private fun BackupVocabDialog(
    exportedJson: String,
    onDismiss: () -> Unit,
    onCopied: () -> Unit,
    onImport: (String) -> Unit,
) {
    val context = LocalContext.current
    var importText by remember { mutableStateOf("") }
    var copied by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SubJumpColors.SurfaceElevated,
        title = { Text("导入 / 导出复习本 JSON", color = SubJumpColors.TextPrimary) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "导出内容包含全部词汇与记忆曲线进度（含每日分数与已掌握状态），跨设备恢复不丢进度。",
                    color = SubJumpColors.TextSecondary,
                    fontSize = 12.sp,
                )
                OutlinedButton(
                    onClick = {
                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                        cm.setPrimaryClip(ClipData.newPlainText("SubJump Vocab", exportedJson))
                        copied = true
                        onCopied()
                    },
                    border = BorderStroke(1.dp, if (copied) SubJumpColors.Accent else SubJumpColors.BorderStrong),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = if (copied) "已复制全部词库 JSON ✓" else "复制当前全部词库 JSON 到剪贴板",
                        color = SubJumpColors.TextPrimary,
                    )
                }
                OutlinedTextField(
                    value = importText,
                    onValueChange = { importText = it },
                    label = { Text("或粘贴 JSON 数组导入") },
                    minLines = 4,
                    maxLines = 6,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { onImport(importText) },
                enabled = importText.isNotBlank(),
                colors = ButtonDefaults.buttonColors(containerColor = SubJumpColors.Accent, contentColor = SubJumpColors.AccentOn),
            ) {
                Text("导入", fontWeight = FontWeight.SemiBold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("关闭", color = SubJumpColors.TextSecondary) }
        },
    )
}

@Composable
private fun DailyScorePipsBadge(
    score: Int,
    target: Int,
) {
    val active = score > 0
    Surface(
        shape = CircleShape,
        color = if (active) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
        border = BorderStroke(1.dp, if (active) SubJumpColors.AccentBorder else SubJumpColors.Border),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Text(
                text = "今日 $score/$target",
                color = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                style = TabularNumTextStyle,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
                for (i in 1..target) {
                    val filled = i <= score
                    val pipScaleState = animateFloatAsState(
                        targetValue = if (filled) 1.15f else 0.85f,
                        animationSpec = SubJumpMotion.SnappyPop,
                        label = "daily_pip_s_$i",
                    )
                    val pipColor by animateColorAsState(
                        targetValue = if (filled) SubJumpColors.Accent else SubJumpColors.BorderStrong,
                        animationSpec = SubJumpMotion.ColorSpring,
                        label = "daily_pip_c_$i",
                    )
                    Box(
                        modifier = Modifier
                            .size(5.dp)
                            .graphicsLayer {
                                val s = pipScaleState.value
                                scaleX = s
                                scaleY = s
                            }
                            .clip(CircleShape)
                            .background(pipColor),
                    )
                }
            }
        }
    }
}
