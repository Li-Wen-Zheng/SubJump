package com.subjump.tablet.ui.components

import android.content.ClipboardManager
import android.net.Uri
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.LastWatchedVideo
import com.subjump.tablet.model.formatTimestamp
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import com.subjump.tablet.ui.theme.paletteForTheme

enum class HomeNavDestination(
    val path: String,
    val label: String,
    val icon: ImageVector,
) {
    DISCOVER("/", "发现", SubJumpIcons.Home),
    SUBSCRIPTIONS("/feed/subscriptions", "订阅", SubJumpIcons.Subscriptions),
    HISTORY("/feed/history", "历史", SubJumpIcons.History),
    WATCH_LATER("/playlist?list=WL", "稍后", SubJumpIcons.WatchLater);

    companion object {
        fun fromWebPath(path: String): HomeNavDestination? {
            val clean = path.trim().substringBefore('#')
            return when (clean.substringBefore('?').trimEnd('/')) {
                "" -> DISCOVER
                "/feed/subscriptions" -> SUBSCRIPTIONS
                "/feed/history" -> HISTORY
                "/playlist" -> WATCH_LATER.takeIf { "list=WL" in clean.substringAfter('?', "").split('&') }
                else -> null
            }
        }
    }
}

@Composable
private fun Wordmark() {
    Row(
        Modifier.padding(start = 12.dp).height(44.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        // Two staggered caption lines.
        Canvas(Modifier.size(26.dp)) {
            val w = size.width
            drawLine(SubJumpColors.Accent, Offset(.30f * w, .32f * w), Offset(.92f * w, .32f * w), .20f * w, StrokeCap.Round)
            drawLine(SubJumpColors.Accent, Offset(.08f * w, .68f * w), Offset(.70f * w, .68f * w), .20f * w, StrokeCap.Round)
        }
        Text("SubJump", color = SubJumpColors.TextPrimary, fontWeight = FontWeight.Bold,
            fontSize = 22.sp, letterSpacing = (-.8).sp, maxLines = 1)
    }
}

@Composable
fun HomeNavigationRail(
    currentWebPath: String,
    dueCount: Int,
    expanded: Boolean,
    resume: LastWatchedVideo?,
    watchHistory: List<LastWatchedVideo> = emptyList(),
    onResume: () -> Unit,
    onSelectHistory: (LastWatchedVideo) -> Unit = { onResume() },
    onDismiss: () -> Unit,
    onSelectDestination: (String) -> Unit,
    onOpenReview: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val current = remember(currentWebPath) { HomeNavDestination.fromWebPath(currentWebPath) }
    Column(
        modifier.width(if (expanded) 200.dp else 76.dp).fillMaxHeight()
            .background(SubJumpColors.Surface)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = if (expanded) 14.dp else 6.dp, vertical = 16.dp),
    ) {
        Spacer(Modifier.height(6.dp))
        if (expanded) {
            Wordmark()
            Spacer(Modifier.height(18.dp))
        }
        // Block 1: Browse Navigation Card
        Surface(
            shape = RoundedCornerShape(14.dp),
            color = SubJumpColors.SurfaceElevated.copy(alpha = 0.62f),
            border = BorderStroke(1.dp, SubJumpColors.Border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                Modifier.selectableGroup().padding(if (expanded) 5.dp else 3.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                if (expanded) {
                    Text(
                        text = "浏览",
                        color = SubJumpColors.TextMuted,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(start = 10.dp, top = 4.dp, bottom = 2.dp),
                    )
                }
                HomeNavDestination.entries.forEach { dest ->
                    val label = when {
                        !expanded -> dest.label
                        dest == HomeNavDestination.HISTORY -> "观看历史"
                        dest == HomeNavDestination.WATCH_LATER -> "稍后观看"
                        else -> dest.label
                    }
                    NavItem(dest.icon, label, expanded, selected = current == dest) { onSelectDestination(dest.path) }
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        // Block 2: Study & Review Card
        Surface(
            shape = RoundedCornerShape(14.dp),
            color = SubJumpColors.SurfaceElevated.copy(alpha = 0.62f),
            border = BorderStroke(1.dp, SubJumpColors.Border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(Modifier.padding(if (expanded) 5.dp else 3.dp)) {
                if (expanded) {
                    Text(
                        text = "精听学习",
                        color = SubJumpColors.TextMuted,
                        fontSize = 10.5.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(start = 10.dp, top = 4.dp, bottom = 2.dp),
                    )
                }
                NavItem(SubJumpIcons.BookOpen, if (expanded) "复习本" else "复习", expanded, count = dueCount, onClick = onOpenReview)
            }
        }
        Spacer(Modifier.weight(1f))
        if (expanded && resume != null) {
            ResumePanel(resume, watchHistory, onResume, onSelectHistory, onDismiss)
            Spacer(Modifier.height(10.dp))
        }
        // Block 3: System Settings Card
        Surface(
            shape = RoundedCornerShape(14.dp),
            color = SubJumpColors.SurfaceElevated.copy(alpha = 0.62f),
            border = BorderStroke(1.dp, SubJumpColors.Border),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Box(Modifier.padding(if (expanded) 5.dp else 3.dp)) {
                NavItem(SubJumpIcons.Settings, "设置", expanded, onClick = onOpenSettings)
            }
        }
    }
}

@Composable
private fun NavItem(
    icon: ImageVector,
    label: String,
    expanded: Boolean,
    modifier: Modifier = Modifier,
    selected: Boolean? = null,
    count: Int = 0,
    onClick: () -> Unit,
) {
    val active = selected == true
    val view = LocalView.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val pressScaleState = animateFloatAsState(
        targetValue = if (pressed) SubJumpMotion.DefaultPressedScale else 1f,
        animationSpec = SubJumpMotion.BouncyPress,
        label = "nav_press",
    )
    val iconScaleState = animateFloatAsState(
        targetValue = if (active && SubJumpMotion.isRich) 1.09f else 1f,
        animationSpec = SubJumpMotion.SnappyPop,
        label = "nav_icon_pop",
    )
    val indicatorHeight = if (active) 20.dp else 0.dp
    val ink = if (active) SubJumpColors.Accent else SubJumpColors.TextSecondary
    val fill = if (active && expanded) SubJumpColors.AccentSoft else Color.Transparent
    val wrappedClick = {
        SubJumpHaptics.tick(view)
        onClick()
    }
    val target = modifier
        .graphicsLayer {
            val s = pressScaleState.value
            scaleX = s
            scaleY = s
        }
        .clip(RoundedCornerShape(10.dp))
        .background(fill)
        .then(
            if (selected != null) Modifier.selectable(
                selected = selected,
                interactionSource = interaction,
                indication = null,
                role = Role.Tab,
                onClick = wrappedClick,
            ) else Modifier.clickable(
                interactionSource = interaction,
                indication = null,
                role = Role.Button,
                onClick = wrappedClick,
            )
        )
    val weight = if (active) FontWeight.Bold else FontWeight.Medium
    val badge = if (count > 99) "99+" else count.toString()
    if (expanded) {
        Row(target.fillMaxWidth().heightIn(min = 50.dp).padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(
                modifier = Modifier
                    .width(3.dp)
                    .height(indicatorHeight)
                    .clip(CircleShape)
                    .background(SubJumpColors.Accent),
            )
            Icon(
                icon,
                null,
                Modifier
                    .size(20.dp)
                    .graphicsLayer {
                        val s = iconScaleState.value
                        scaleX = s
                        scaleY = s
                    },
                tint = ink,
            )
            Text(label, Modifier.weight(1f), color = if (active) ink else SubJumpColors.TextPrimary,
                fontSize = 15.sp, fontWeight = weight)
            if (count > 0) Text(badge, color = SubJumpColors.Accent, style = TabularNumTextStyle, fontSize = 13.sp)
        }
    } else {
        Box(target.fillMaxWidth().heightIn(min = 62.dp), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Icon(
                    icon,
                    null,
                    Modifier
                        .size(21.dp)
                        .graphicsLayer {
                            val s = iconScaleState.value
                            scaleX = s
                            scaleY = s
                        },
                    tint = ink,
                )
                Text(label, color = ink, fontSize = 11.sp, fontWeight = weight, maxLines = 1)
            }
            if (count > 0) Text(badge, Modifier.align(Alignment.TopEnd).background(SubJumpColors.Accent, CircleShape)
                .padding(horizontal = 4.dp), color = SubJumpColors.AccentOn, fontSize = 10.sp)
        }
    }
}

@Composable
fun HomeBottomNavBar(
    currentWebPath: String,
    dueCount: Int,
    onSelectDestination: (String) -> Unit,
    onOpenReview: () -> Unit,
    onOpenSettings: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val current = remember(currentWebPath) { HomeNavDestination.fromWebPath(currentWebPath) }
    Row(modifier.fillMaxWidth().background(SubJumpColors.Surface).selectableGroup()) {
        HomeNavDestination.entries.forEach { dest ->
            NavItem(dest.icon, dest.label, false, Modifier.weight(1f), current == dest) { onSelectDestination(dest.path) }
        }
        NavItem(SubJumpIcons.BookOpen, "复习", false, Modifier.weight(1f), count = dueCount, onClick = onOpenReview)
        NavItem(SubJumpIcons.Settings, "设置", false, Modifier.weight(1f), onClick = onOpenSettings)
    }
}

@Composable
private fun ThemePicker(current: AppColorTheme, onSelect: (AppColorTheme) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        ToolButton(SubJumpIcons.Palette, "主题", active = open) { open = true }
        DropdownMenu(expanded = open, onDismissRequest = { open = false },
            shape = RoundedCornerShape(12.dp), containerColor = SubJumpColors.PopoverSurface) {
            AppColorTheme.entries.forEach { theme ->
                val p = remember(theme) { paletteForTheme(theme) }
                DropdownMenuItem(
                    leadingIcon = {
                        Box(Modifier.size(26.dp).background(p.canvas, CircleShape).border(1.dp, p.borderStrong, CircleShape),
                            contentAlignment = Alignment.Center) {
                            Box(Modifier.size(12.dp).background(p.accent, CircleShape))
                        }
                    },
                    text = { Text(theme.labelZh, color = SubJumpColors.TextPrimary, fontSize = 14.sp) },
                    trailingIcon = {
                        if (current == theme) Icon(SubJumpIcons.Check, "已选", Modifier.size(18.dp), tint = SubJumpColors.Accent)
                    },
                    onClick = { open = false; onSelect(theme) },
                )
            }
        }
    }
}

@Composable
private fun ToolButton(
    icon: ImageVector, label: String, enabled: Boolean = true, active: Boolean = false, onClick: () -> Unit,
) {
    val view = LocalView.current
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val scaleState = animateFloatAsState(
        targetValue = if (pressed && enabled) 0.88f else 1f,
        animationSpec = SubJumpMotion.BouncyPress,
        label = "tool_btn_scale",
    )
    IconButton(
        onClick = {
            SubJumpHaptics.tick(view)
            onClick()
        },
        enabled = enabled,
        interactionSource = interaction,
        modifier = Modifier
            .size(44.dp)
            .graphicsLayer {
                val s = scaleState.value
                scaleX = s
                scaleY = s
            },
    ) {
        Icon(icon, label, Modifier.size(20.dp), tint = when {
            !enabled -> SubJumpColors.TextDim
            active -> SubJumpColors.Accent
            else -> SubJumpColors.TextSecondary
        })
    }
}

@Composable
fun HomeTopBar(
    canGoBack: Boolean,
    currentWebPath: String,
    showWebHeader: Boolean,
    currentTheme: AppColorTheme,
    onBack: () -> Unit,
    onReload: () -> Unit,
    onSearch: (String) -> Unit,
    onSelectTheme: (AppColorTheme) -> Unit,
    onToggleWebHeader: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var query by rememberSaveable(currentWebPath) {
        mutableStateOf(if (currentWebPath.startsWith("/results?"))
            Uri.parse("https://www.youtube.com$currentWebPath").getQueryParameter("search_query").orEmpty() else "")
    }
    var focused by remember { mutableStateOf(false) }
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val searchFocus = remember { FocusRequester() }
    fun submit() {
        if (query.isBlank()) return
        focus.clearFocus()
        onSearch(query.trim())
    }
    BoxWithConstraints(modifier.fillMaxWidth().background(SubJumpColors.Canvas)) {
        val compact = maxWidth < 620.dp
        val portrait = maxHeight > maxWidth
        Row(
            Modifier
                .fillMaxWidth()
                .height(if (compact) 62.dp else 74.dp)
                .padding(horizontal = if (compact) 8.dp else 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(if (compact) 6.dp else 12.dp),
        ) {
            // Left Visual Block: Browser Navigation (Back | Refresh)
            Surface(
                shape = RoundedCornerShape(13.dp),
                color = SubJumpColors.SurfaceElevated,
                border = BorderStroke(1.dp, SubJumpColors.Border),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 2.dp, vertical = 1.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ToolButton(SubJumpIcons.ArrowBack, "后退", enabled = canGoBack, onClick = onBack)
                    Box(
                        modifier = Modifier
                            .width(1.dp)
                            .height(20.dp)
                            .background(SubJumpColors.BorderStrong.copy(alpha = 0.6f)),
                    )
                    ToolButton(SubJumpIcons.Refresh, "刷新", onClick = onReload)
                }
            }

            // Center Visual Block: Search & Paste Link Bar
            Box(Modifier.weight(1f).padding(horizontal = if (compact) 2.dp else 12.dp), contentAlignment = Alignment.Center) {
                val shape = RoundedCornerShape(13.dp)
                val outline by animateColorAsState(if (focused) SubJumpColors.Accent else SubJumpColors.Border,
                    tween(120), label = "search_outline")
                BasicTextField(
                    value = query,
                    onValueChange = { query = it },
                    modifier = Modifier.widthIn(max = 580.dp).fillMaxWidth().heightIn(min = 46.dp)
                        .clip(shape).background(SubJumpColors.SurfaceElevated).border(1.dp, outline, shape)
                        .focusRequester(searchFocus).onFocusChanged { focused = it.isFocused },
                    singleLine = true,
                    textStyle = TextStyle(color = SubJumpColors.TextPrimary, fontSize = 15.sp),
                    cursorBrush = SolidColor(SubJumpColors.Accent),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                    keyboardActions = KeyboardActions(onSearch = { submit() }),
                    decorationBox = { editor ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            ToolButton(SubJumpIcons.Search, "搜索", active = focused) {
                                if (query.isBlank()) searchFocus.requestFocus() else submit()
                            }
                            Box(Modifier.weight(1f)) {
                                if (query.isEmpty()) Text(if (compact) "搜索" else "搜索视频、频道或粘贴链接",
                                    color = SubJumpColors.TextMuted, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                editor()
                            }
                            if (query.isNotEmpty()) {
                                ToolButton(SubJumpIcons.Close, "清空搜索") {
                                    query = ""
                                    searchFocus.requestFocus()
                                }
                            } else {
                                ToolButton(SubJumpIcons.Link, "粘贴链接") {
                                    val clipboard = context.getSystemService(ClipboardManager::class.java)
                                    val text = clipboard.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()?.trim().orEmpty()
                                    if (text.isNotEmpty()) {
                                        query = text
                                        if (text.contains("youtube.com", true) || text.contains("youtu.be", true)) submit()
                                    }
                                }
                            }
                        }
                    },
                )
            }

            // Right Visual Block: Appearance & YouTube Account
            Surface(
                shape = RoundedCornerShape(13.dp),
                color = SubJumpColors.SurfaceElevated,
                border = BorderStroke(1.dp, SubJumpColors.Border),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 2.dp, vertical = 1.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    ThemePicker(currentTheme, onSelectTheme)
                    Box(
                        modifier = Modifier
                            .width(1.dp)
                            .height(20.dp)
                            .background(SubJumpColors.BorderStrong.copy(alpha = 0.6f)),
                    )
                    ToolButton(SubJumpIcons.User, if (showWebHeader) "隐藏 YouTube 顶栏" else "YouTube 账号",
                        active = showWebHeader, onClick = onToggleWebHeader)
                }
            }
        }
    }
}

@Composable
private fun ResumePanel(
    item: LastWatchedVideo,
    watchHistory: List<LastWatchedVideo>,
    onResume: () -> Unit,
    onSelectHistory: (LastWatchedVideo) -> Unit,
    onDismiss: () -> Unit,
) {
    var historyOpen by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(SubJumpColors.SurfaceElevated)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("继续精听", Modifier.weight(1f).padding(start = 14.dp), color = SubJumpColors.TextSecondary,
                fontSize = 12.sp, fontWeight = FontWeight.Medium)
            if (watchHistory.size > 1) {
                Box {
                    Text(
                        text = "最近${watchHistory.size}",
                        color = SubJumpColors.Accent,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(6.dp))
                            .clickable { historyOpen = true }
                            .padding(horizontal = 6.dp, vertical = 4.dp),
                    )
                    WatchHistoryDropdown(
                        expanded = historyOpen,
                        history = watchHistory,
                        onDismiss = { historyOpen = false },
                        onSelect = { selected ->
                            historyOpen = false
                            onSelectHistory(selected)
                        },
                    )
                }
            }
            ToolButton(SubJumpIcons.Close, "隐藏续播", onClick = onDismiss)
        }
        Column(Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onResume)
            .padding(start = 14.dp, end = 14.dp, bottom = 14.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(item.title.ifBlank { "上次观看的视频" }, color = SubJumpColors.TextPrimary, fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold, lineHeight = 21.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(34.dp).background(SubJumpColors.Accent, CircleShape), contentAlignment = Alignment.Center) {
                    Icon(SubJumpIcons.Play, "继续精听", Modifier.size(16.dp), tint = SubJumpColors.AccentOn)
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    val total = if (item.progress != null) " / " + formatTimestamp(item.durationSec) else ""
                    Text(formatTimestamp(item.timestampSec) + total, color = SubJumpColors.TextSecondary,
                        style = TabularNumTextStyle, fontSize = 11.sp)
                    item.progress?.let { progress ->
                        Box(Modifier.fillMaxWidth().height(3.dp).clip(CircleShape).background(SubJumpColors.BorderStrong)) {
                            Box(Modifier.fillMaxWidth(progress).fillMaxHeight().background(SubJumpColors.Accent))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WatchHistoryDropdown(
    expanded: Boolean,
    history: List<LastWatchedVideo>,
    onDismiss: () -> Unit,
    onSelect: (LastWatchedVideo) -> Unit,
) {
    DropdownMenu(
        expanded = expanded,
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(12.dp),
        containerColor = SubJumpColors.PopoverSurface,
        modifier = Modifier.widthIn(min = 240.dp, max = 340.dp),
    ) {
        history.forEach { entry ->
            DropdownMenuItem(
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = entry.title.ifBlank { entry.videoId },
                            color = SubJumpColors.TextPrimary,
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        val total = if (entry.progress != null) " / " + formatTimestamp(entry.durationSec) else ""
                        Text(
                            text = formatTimestamp(entry.timestampSec) + total,
                            color = SubJumpColors.TextMuted,
                            style = TabularNumTextStyle,
                            fontSize = 11.sp,
                        )
                    }
                },
                leadingIcon = {
                    Icon(SubJumpIcons.History, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(16.dp))
                },
                onClick = { onSelect(entry) },
            )
        }
    }
}

@Composable
fun ContinueWatchingStrip(
    lastWatched: LastWatchedVideo?,
    visible: Boolean,
    watchHistory: List<LastWatchedVideo> = emptyList(),
    onResume: () -> Unit,
    onSelectHistory: (LastWatchedVideo) -> Unit = { onResume() },
    onDismiss: () -> Unit,
) {
    var historyOpen by remember { mutableStateOf(false) }
    AnimatedVisibility(
        visible = visible && lastWatched != null,
        enter = expandVertically(tween(200)) + fadeIn(tween(180)),
        exit = shrinkVertically(tween(160)) + fadeOut(tween(130)),
    ) {
        val item = lastWatched ?: return@AnimatedVisibility
        Row(Modifier.fillMaxWidth().background(SubJumpColors.Surface), verticalAlignment = Alignment.CenterVertically) {
            Row(Modifier.weight(1f).clickable(role = Role.Button, onClick = onResume).heightIn(min = 52.dp)
                .padding(start = 20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(SubJumpIcons.Play, "继续精听", Modifier.size(18.dp), tint = SubJumpColors.Accent)
                Text(item.title.ifBlank { "继续精听" }, Modifier.weight(1f), color = SubJumpColors.TextPrimary,
                    fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(formatTimestamp(item.timestampSec), color = SubJumpColors.TextSecondary,
                    style = TabularNumTextStyle, fontSize = 12.sp)
            }
            if (watchHistory.size > 1) {
                Box {
                    ToolButton(SubJumpIcons.History, "最近观看历史") { historyOpen = true }
                    WatchHistoryDropdown(
                        expanded = historyOpen,
                        history = watchHistory,
                        onDismiss = { historyOpen = false },
                        onSelect = { selected ->
                            historyOpen = false
                            onSelectHistory(selected)
                        },
                    )
                }
            }
            ToolButton(SubJumpIcons.Close, "隐藏续播", onClick = onDismiss)
        }
    }
}
