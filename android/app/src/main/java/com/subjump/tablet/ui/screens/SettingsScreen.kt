package com.subjump.tablet.ui.screens

import android.content.res.Configuration
import android.view.HapticFeedbackConstants
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.foundation.clickable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.zIndex
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import com.subjump.tablet.ui.components.buildSubtitleFocusSpec
import com.subjump.tablet.ui.components.buildSubtitleMarkerSpec
import com.subjump.tablet.ui.components.buildSubtitleScrollSpec
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.subjump.tablet.data.RulesState
import com.subjump.tablet.data.SettingsStore
import com.subjump.tablet.model.ApiProvider
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.BUILTIN_API_PRESETS
import com.subjump.tablet.model.MotionProfile
import com.subjump.tablet.model.OverlayBackdropStyle
import com.subjump.tablet.model.ReviewAutoPlayMode
import com.subjump.tablet.model.ReviewQueueOrder
import com.subjump.tablet.model.ScrollEasingStyle
import com.subjump.tablet.model.ScrollMotionMode
import com.subjump.tablet.model.SentenceMergeMode
import com.subjump.tablet.model.SubtitleTranslateEngine
import com.subjump.tablet.ui.theme.BouncySurface
import com.subjump.tablet.ui.theme.SubJumpColors
import com.subjump.tablet.ui.theme.SubJumpHaptics
import com.subjump.tablet.ui.theme.SubJumpIcons
import com.subjump.tablet.ui.theme.SubJumpMotion
import com.subjump.tablet.ui.theme.SubJumpSegmentedControl
import com.subjump.tablet.ui.theme.SubJumpStyle
import com.subjump.tablet.ui.theme.TabularNumTextStyle
import com.subjump.tablet.ui.theme.paletteForTheme
import com.subjump.tablet.viewmodel.ApiTestState
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.abs
import kotlin.math.roundToInt

private val SETTINGS_PANE_EASING = CubicBezierEasing(0.16f, 1.0f, 0.30f, 1.0f)

private val TARGET_LANGS = listOf(
    "zh-CN" to "简体中文",
    "zh-TW" to "繁體中文",
    "en" to "English",
    "ja" to "日本語",
)

private enum class SettingsCategory(
    val title: String,
    val subtitle: String,
    val icon: ImageVector,
) {
    APPEARANCE("外观与动效", "主题配色、弹簧动效与高刷", SubJumpIcons.Palette),
    LAYOUT("布局与浮窗", "分栏比例与查词小窗", SubJumpIcons.PanelRight),
    SUBTITLES("字幕与阅读", "字号、断句、跟随与译文遮罩", SubJumpIcons.Captions),
    TRANSLATION_AI("翻译与 AI", "免费机器翻译引擎与 AI 精读", SubJumpIcons.Translate),
    PLAYBACK("播放与精听", "快捷倍速三挡、自动续播与广告跳过", SubJumpIcons.PlayCircle),
    REVIEW_DATA("复习、缓存与快捷键", "复习偏好、缓存清理与手势速查", SubJumpIcons.BookOpen),
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SettingsScreen(
    settings: AppSettings,
    apiTestState: ApiTestState,
    translateTestState: ApiTestState,
    rulesState: RulesState,
    hasCurrentVideo: Boolean,
    onBack: () -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onTestApi: () -> Unit,
    onTestTranslateEngine: () -> Unit,
    onCheckRulesUpdate: () -> Unit,
    onResetRules: () -> Unit,
    onResetInspectorGeometry: () -> Unit,
    onClearCache: () -> Unit,
    onClearTranslationCache: () -> Unit,
    onRetranslateCurrent: () -> Unit,
) {
    val landscape = LocalConfiguration.current.orientation == Configuration.ORIENTATION_LANDSCAPE
    var selectedCategoryName by rememberSaveable { mutableStateOf(SettingsCategory.APPEARANCE.name) }
    val selectedCategory = remember(selectedCategoryName) {
        SettingsCategory.entries.firstOrNull { it.name == selectedCategoryName } ?: SettingsCategory.APPEARANCE
    }
    var editLandscape by remember(landscape) { mutableStateOf(landscape) }
    var showKey by remember { mutableStateOf(false) }
    var baseUrlDraft by remember { mutableStateOf(settings.apiBaseUrl) }
    var apiKeyDraft by remember { mutableStateOf(settings.apiKey) }
    var apiModelDraft by remember { mutableStateOf(settings.apiModel) }

    LaunchedEffect(settings.apiBaseUrl) {
        if (settings.apiBaseUrl != baseUrlDraft.trim()) baseUrlDraft = settings.apiBaseUrl
    }
    LaunchedEffect(settings.apiKey) {
        if (settings.apiKey != apiKeyDraft.trim()) apiKeyDraft = settings.apiKey
    }
    LaunchedEffect(settings.apiModel) {
        if (settings.apiModel != apiModelDraft.trim()) apiModelDraft = settings.apiModel
    }

    LaunchedEffect(baseUrlDraft, apiKeyDraft, apiModelDraft) {
        delay(260L)
        val cleanUrl = baseUrlDraft.trim()
        val cleanKey = apiKeyDraft.trim()
        val cleanModel = apiModelDraft.trim()
        if (cleanUrl != settings.apiBaseUrl || cleanKey != settings.apiKey || cleanModel != settings.apiModel) {
            onUpdateSettings {
                it.copy(
                    apiBaseUrl = cleanUrl,
                    apiKey = cleanKey,
                    apiModel = cleanModel,
                )
            }
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SubJumpColors.Canvas),
    ) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Top App Bar (no FPS inset; aligned cleanly at 18dp)
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SubJumpColors.Surface)
                    .padding(horizontal = 18.dp, vertical = 11.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                BouncySurface(
                    onClick = onBack,
                    shape = RoundedCornerShape(11.dp),
                    color = SubJumpColors.SurfaceElevated,
                    borderColor = SubJumpColors.Border,
                    pressedScale = 0.90f,
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(SubJumpIcons.ArrowBack, contentDescription = "返回", tint = SubJumpColors.TextPrimary, modifier = Modifier.size(16.dp))
                        Text("返回", color = SubJumpColors.TextPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                    }
                }

                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "设置",
                        color = SubJumpColors.TextPrimary,
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.3).sp,
                    )
                }

                Surface(
                    shape = CircleShape,
                    color = SubJumpColors.AccentSoft,
                    border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                ) {
                    AnimatedContent(
                        targetState = selectedCategory,
                        transitionSpec = {
                            val down = targetState.ordinal >= initialState.ordinal
                            if (SubJumpMotion.isMinimal) {
                                fadeIn(tween(80)) togetherWith fadeOut(tween(60))
                            } else {
                                (fadeIn(tween(200, easing = SETTINGS_PANE_EASING)) +
                                    slideInVertically(tween(220, easing = SETTINGS_PANE_EASING)) { if (down) it / 2 else -it / 2 })
                                    .togetherWith(
                                        fadeOut(tween(120, easing = SETTINGS_PANE_EASING)) +
                                            slideOutVertically(tween(160, easing = SETTINGS_PANE_EASING)) { if (down) -it / 2 else it / 2 }
                                    )
                            }
                        },
                        label = "settings_topbar_category_pill",
                    ) { badgeCat ->
                        Row(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(badgeCat.icon, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(12.5.dp))
                            Text(
                                text = badgeCat.title,
                                color = SubJumpColors.Accent,
                                fontSize = 11.5.sp,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                }
            }

            HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

            BoxWithConstraints(modifier = Modifier.weight(1f).fillMaxWidth()) {
                val splitPane = maxWidth >= 760.dp

                if (splitPane) {
                    // Tablet Split-Pane Categorized Settings Workspace
                    val density = LocalDensity.current
                    val slideOffsetPx = remember(density) { with(density) { 26.dp.roundToPx() } }

                    Row(modifier = Modifier.fillMaxSize()) {
                        // Left Category Rail (isolated composable; sliding capsule drawn purely in Draw phase)
                        SettingsCategoryRail(
                            selectedCategory = selectedCategory,
                            onSelectCategory = { selectedCategoryName = it.name },
                        )

                        Box(
                            modifier = Modifier
                                .width(1.dp)
                                .fillMaxHeight()
                                .background(SubJumpColors.Border),
                        )

                        // Right Focused Detail Canvas: isolated pre-warmed pane host (0 recompositions on switch)
                        val paneProps = SettingsPaneProps(
                            settings = settings,
                            editLandscape = editLandscape,
                            apiTestState = apiTestState,
                            translateTestState = translateTestState,
                            rulesState = rulesState,
                            hasCurrentVideo = hasCurrentVideo,
                            showKey = showKey,
                            baseUrlDraft = baseUrlDraft,
                            apiKeyDraft = apiKeyDraft,
                            apiModelDraft = apiModelDraft,
                        )
                        val paneCallbacks = remember(
                            onUpdateSettings,
                            onTestApi,
                            onTestTranslateEngine,
                            onCheckRulesUpdate,
                            onResetRules,
                            onResetInspectorGeometry,
                            onClearCache,
                            onClearTranslationCache,
                            onRetranslateCurrent,
                        ) {
                            SettingsPaneCallbacks(
                                onEditLandscapeChange = { editLandscape = it },
                                onToggleShowKey = { showKey = !showKey },
                                onBaseUrlChange = { baseUrlDraft = it },
                                onApiKeyChange = { apiKeyDraft = it },
                                onApiModelChange = { apiModelDraft = it },
                                onUpdateSettings = onUpdateSettings,
                                onTestApi = onTestApi,
                                onTestTranslateEngine = onTestTranslateEngine,
                                onCheckRulesUpdate = onCheckRulesUpdate,
                                onResetRules = onResetRules,
                                onResetInspectorGeometry = onResetInspectorGeometry,
                                onClearCache = onClearCache,
                                onClearTranslationCache = onClearTranslationCache,
                                onRetranslateCurrent = onRetranslateCurrent,
                            )
                        }
                        SettingsCategoryPaneHost(
                            selectedCategory = selectedCategory,
                            slideOffsetPx = slideOffsetPx,
                            props = paneProps,
                            callbacks = paneCallbacks,
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .background(SubJumpColors.Canvas),
                        )
                    }
                } else {
                    // Portrait / Compact: Pinned horizontal category tabs + detail pane
                    Column(modifier = Modifier.fillMaxSize()) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .background(SubJumpColors.Surface)
                                .horizontalScroll(rememberScrollState())
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            horizontalArrangement = Arrangement.spacedBy(7.dp),
                        ) {
                            SettingsCategory.entries.forEach { cat ->
                                val active = cat == selectedCategory
                                BouncySurface(
                                    onClick = { selectedCategoryName = cat.name },
                                    shape = CircleShape,
                                    color = if (active) SubJumpColors.Accent else SubJumpColors.SurfaceElevated,
                                    borderColor = if (active) SubJumpColors.Accent else SubJumpColors.Border,
                                    animateColors = false,
                                    pressedScale = 0.92f,
                                ) {
                                    Row(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Icon(
                                            imageVector = cat.icon,
                                            contentDescription = null,
                                            tint = if (active) SubJumpColors.AccentOn else SubJumpColors.TextSecondary,
                                            modifier = Modifier.size(13.5.dp),
                                        )
                                        Text(
                                            text = cat.title,
                                            color = if (active) SubJumpColors.AccentOn else SubJumpColors.TextPrimary,
                                            fontSize = 12.5.sp,
                                            fontWeight = if (active) FontWeight.SemiBold else FontWeight.Medium,
                                        )
                                    }
                                }
                            }
                        }
                        HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                        AnimatedContent(
                            targetState = selectedCategory,
                            transitionSpec = {
                                val right = targetState.ordinal >= initialState.ordinal
                                if (SubJumpMotion.isMinimal) {
                                    fadeIn(tween(100)) togetherWith fadeOut(tween(80))
                                } else {
                                    (fadeIn(tween(240, easing = SETTINGS_PANE_EASING)) +
                                        slideInHorizontally(tween(280, easing = SETTINGS_PANE_EASING)) { if (right) it / 9 else -it / 9 })
                                        .togetherWith(
                                            fadeOut(tween(140, easing = SETTINGS_PANE_EASING)) +
                                                slideOutHorizontally(tween(200, easing = SETTINGS_PANE_EASING)) { if (right) -it / 12 else it / 12 }
                                        )
                                }
                            },
                            label = "settings_category_portrait",
                            modifier = Modifier.weight(1f).fillMaxWidth(),
                        ) { cat ->
                            Column(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .verticalScroll(rememberScrollState())
                                    .padding(16.dp),
                                verticalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                SettingsCategoryContent(
                                    category = cat,
                                    settings = settings,
                                    editLandscape = editLandscape,
                                    onEditLandscapeChange = { editLandscape = it },
                                    apiTestState = apiTestState,
                                    translateTestState = translateTestState,
                                    rulesState = rulesState,
                                    hasCurrentVideo = hasCurrentVideo,
                                    showKey = showKey,
                                    onToggleShowKey = { showKey = !showKey },
                                    baseUrlDraft = baseUrlDraft,
                                    onBaseUrlChange = { baseUrlDraft = it },
                                    apiKeyDraft = apiKeyDraft,
                                    onApiKeyChange = { apiKeyDraft = it },
                                    apiModelDraft = apiModelDraft,
                                    onApiModelChange = { apiModelDraft = it },
                                    onUpdateSettings = onUpdateSettings,
                                    onTestApi = onTestApi,
                                    onTestTranslateEngine = onTestTranslateEngine,
                                    onCheckRulesUpdate = onCheckRulesUpdate,
                                    onResetRules = onResetRules,
                                    onResetInspectorGeometry = onResetInspectorGeometry,
                                    onClearCache = onClearCache,
                                    onClearTranslationCache = onClearTranslationCache,
                                    onRetranslateCurrent = onRetranslateCurrent,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Stable
private data class SettingsPaneProps(
    val settings: AppSettings,
    val editLandscape: Boolean,
    val apiTestState: ApiTestState,
    val translateTestState: ApiTestState,
    val rulesState: RulesState,
    val hasCurrentVideo: Boolean,
    val showKey: Boolean,
    val baseUrlDraft: String,
    val apiKeyDraft: String,
    val apiModelDraft: String,
)

@Stable
private class SettingsPaneCallbacks(
    val onEditLandscapeChange: (Boolean) -> Unit,
    val onToggleShowKey: () -> Unit,
    val onBaseUrlChange: (String) -> Unit,
    val onApiKeyChange: (String) -> Unit,
    val onApiModelChange: (String) -> Unit,
    val onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    val onTestApi: () -> Unit,
    val onTestTranslateEngine: () -> Unit,
    val onCheckRulesUpdate: () -> Unit,
    val onResetRules: () -> Unit,
    val onResetInspectorGeometry: () -> Unit,
    val onClearCache: () -> Unit,
    val onClearTranslationCache: () -> Unit,
    val onRetranslateCurrent: () -> Unit,
)

@Composable
private fun IsolatedSettingsCategoryPane(
    category: SettingsCategory,
    props: SettingsPaneProps,
    callbacks: SettingsPaneCallbacks,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 24.dp, vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Column(
            modifier = Modifier.widthIn(max = 760.dp).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            SettingsCategoryContent(
                category = category,
                settings = props.settings,
                editLandscape = props.editLandscape,
                onEditLandscapeChange = callbacks.onEditLandscapeChange,
                apiTestState = props.apiTestState,
                translateTestState = props.translateTestState,
                rulesState = props.rulesState,
                hasCurrentVideo = props.hasCurrentVideo,
                showKey = props.showKey,
                onToggleShowKey = callbacks.onToggleShowKey,
                baseUrlDraft = props.baseUrlDraft,
                onBaseUrlChange = callbacks.onBaseUrlChange,
                apiKeyDraft = props.apiKeyDraft,
                onApiKeyChange = callbacks.onApiKeyChange,
                apiModelDraft = props.apiModelDraft,
                onApiModelChange = callbacks.onApiModelChange,
                onUpdateSettings = callbacks.onUpdateSettings,
                onTestApi = callbacks.onTestApi,
                onTestTranslateEngine = callbacks.onTestTranslateEngine,
                onCheckRulesUpdate = callbacks.onCheckRulesUpdate,
                onResetRules = callbacks.onResetRules,
                onResetInspectorGeometry = callbacks.onResetInspectorGeometry,
                onClearCache = callbacks.onClearCache,
                onClearTranslationCache = callbacks.onClearTranslationCache,
                onRetranslateCurrent = callbacks.onRetranslateCurrent,
            )
        }
    }
}

@Composable
private fun SettingsCategoryPaneHost(
    selectedCategory: SettingsCategory,
    slideOffsetPx: Int,
    props: SettingsPaneProps,
    callbacks: SettingsPaneCallbacks,
    modifier: Modifier = Modifier,
) {
    // Keep visited/pre-warmed panes mounted & snapshot-gated so switching categories performs
    // ZERO recompositions and ZERO node inflation on the UI thread!
    var mountedCategories by remember { mutableStateOf(setOf(selectedCategory)) }
    var previousCategory by remember { mutableStateOf<SettingsCategory?>(null) }
    var activeCategory by remember { mutableStateOf(selectedCategory) }
    var slideDirection by remember { mutableStateOf(1f) }
    val transitionProgress = remember { Animatable(1f) }

    // Gentle staggered background pre-warming of remaining categories after Settings settles
    LaunchedEffect(Unit) {
        delay(320L)
        for (cat in SettingsCategory.entries) {
            if (cat !in mountedCategories) {
                mountedCategories = mountedCategories + cat
                delay(140L)
            }
        }
    }

    LaunchedEffect(selectedCategory) {
        if (selectedCategory !in mountedCategories) {
            mountedCategories = mountedCategories + selectedCategory
        }
        if (selectedCategory == activeCategory) return@LaunchedEffect
        val from = activeCategory
        previousCategory = from
        activeCategory = selectedCategory
        slideDirection = if (selectedCategory.ordinal >= from.ordinal) 1f else -1f
        if (SubJumpMotion.isMinimal) {
            transitionProgress.snapTo(1f)
            previousCategory = null
        } else {
            transitionProgress.snapTo(0f)
            transitionProgress.animateTo(
                targetValue = 1f,
                animationSpec = tween(durationMillis = 230, easing = SETTINGS_PANE_EASING),
            )
            previousCategory = null
        }
    }

    Box(modifier = modifier, contentAlignment = Alignment.TopCenter) {
        SettingsCategory.entries.forEach { cat ->
            if (cat in mountedCategories) {
                val isCurrent = cat == activeCategory
                val isExiting = cat == previousCategory && !isCurrent
                androidx.compose.runtime.key(cat) {
                    val gatedProps = remember { mutableStateOf(props) }
                    if (isCurrent && gatedProps.value != props) {
                        gatedProps.value = props
                    }
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .zIndex(if (isCurrent) 2f else if (isExiting) 1f else 0f)
                            .graphicsLayer {
                                val p = transitionProgress.value
                                when {
                                    isCurrent -> {
                                        alpha = p
                                        translationY = (1f - p) * slideDirection * slideOffsetPx
                                    }
                                    isExiting -> {
                                        alpha = (1f - p * 1.45f).coerceIn(0f, 1f)
                                        translationY = -p * slideDirection * (slideOffsetPx * 0.45f)
                                    }
                                    else -> {
                                        alpha = 0f
                                        translationY = 0f
                                    }
                                }
                            }
                            .drawWithContent {
                                if (isCurrent || (isExiting && transitionProgress.value < 0.72f)) {
                                    drawContent()
                                }
                            }
                            .then(
                                if (!isCurrent) {
                                    Modifier.pointerInput(Unit) {
                                        awaitPointerEventScope {
                                            while (true) {
                                                val event = awaitPointerEvent(PointerEventPass.Initial)
                                                event.changes.forEach { it.consume() }
                                            }
                                        }
                                    }
                                } else Modifier
                            ),
                    ) {
                        IsolatedSettingsCategoryPane(
                            category = cat,
                            props = gatedProps.value,
                            callbacks = callbacks,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SettingsCategoryRail(
    selectedCategory: SettingsCategory,
    onSelectCategory: (SettingsCategory) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val bounds = remember { FloatArray(SettingsCategory.entries.size * 2) { -1f } }
    val indicatorTop = remember { Animatable(-1f) }
    val indicatorHeight = remember { Animatable(0f) }

    LaunchedEffect(selectedCategory) {
        val idx = selectedCategory.ordinal
        val targetTop = bounds[idx * 2]
        val targetHeight = bounds[idx * 2 + 1]
        if (targetTop < 0f || targetHeight <= 0f) return@LaunchedEffect
        if (indicatorTop.value < 0f || SubJumpMotion.isMinimal) {
            indicatorTop.snapTo(targetTop)
            indicatorHeight.snapTo(targetHeight)
        } else {
            launch { indicatorTop.animateTo(targetTop, SubJumpMotion.SlidePillFloat) }
            if (abs(indicatorHeight.value - targetHeight) > 1f) {
                launch { indicatorHeight.animateTo(targetHeight, SubJumpMotion.SlidePillFloat) }
            }
        }
    }

    val capsuleBg = SubJumpColors.AccentSoft
    val capsuleBorder = SubJumpColors.AccentBorder
    val accentColor = SubJumpColors.Accent

    Column(
        modifier = Modifier
            .width(232.dp)
            .fillMaxHeight()
            .background(SubJumpColors.Surface)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 14.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .drawBehind {
                    val top = indicatorTop.value
                    val h = indicatorHeight.value
                    if (top < 0f || h <= 0f) return@drawBehind
                    val radiusPx = 12.dp.toPx()
                    val corner = CornerRadius(radiusPx, radiusPx)
                    drawRoundRect(
                        color = capsuleBg,
                        topLeft = Offset(0f, top),
                        size = Size(size.width, h),
                        cornerRadius = corner,
                    )
                    val strokePx = 1.dp.toPx()
                    val half = strokePx * 0.5f
                    drawRoundRect(
                        color = capsuleBorder,
                        topLeft = Offset(half, top + half),
                        size = Size(size.width - strokePx, h - strokePx),
                        cornerRadius = corner,
                        style = Stroke(width = strokePx),
                    )
                    val barW = 3.dp.toPx()
                    val barH = 22.dp.toPx().coerceAtMost(h)
                    val barX = 12.dp.toPx()
                    val barY = top + (h - barH) * 0.5f
                    drawRoundRect(
                        color = accentColor,
                        topLeft = Offset(barX, barY),
                        size = Size(barW, barH),
                        cornerRadius = CornerRadius(barW * 0.5f, barW * 0.5f),
                    )
                },
            verticalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            SettingsCategory.entries.forEach { cat ->
                CategorySidebarItem(
                    category = cat,
                    selected = cat == selectedCategory,
                    onClick = { onSelectCategory(cat) },
                    modifier = Modifier.onGloballyPositioned { coords ->
                        val idx = cat.ordinal
                        val y = coords.positionInParent().y
                        val h = coords.size.height.toFloat()
                        if (h > 0f) {
                            bounds[idx * 2] = y
                            bounds[idx * 2 + 1] = h
                            if (cat == selectedCategory && indicatorTop.value < 0f) {
                                scope.launch {
                                    indicatorTop.snapTo(y)
                                    indicatorHeight.snapTo(h)
                                }
                            }
                        }
                    },
                )
            }
        }
    }
}

@Composable
private fun CategorySidebarItem(
    category: SettingsCategory,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val iconTint = if (selected) SubJumpColors.Accent else SubJumpColors.TextSecondary
    val titleColor = if (selected) SubJumpColors.TextPrimary else SubJumpColors.TextSecondary
    val iconScaleState = animateFloatAsState(
        targetValue = if (selected && !SubJumpMotion.isMinimal) 1.08f else 1f,
        animationSpec = SubJumpMotion.SnappyPop,
        label = "cat_icon_scale",
    )

    BouncySurface(
        onClick = onClick,
        shape = RoundedCornerShape(12.dp),
        color = Color.Transparent,
        borderColor = Color.Transparent,
        animateColors = false,
        pressedScale = 0.96f,
        modifier = modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Spacer(modifier = Modifier.width(3.dp))
            Icon(
                imageVector = category.icon,
                contentDescription = null,
                tint = iconTint,
                modifier = Modifier
                    .size(17.dp)
                    .graphicsLayer {
                        val s = iconScaleState.value
                        scaleX = s
                        scaleY = s
                    },
            )
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    text = category.title,
                    color = titleColor,
                    fontSize = 13.5.sp,
                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                    maxLines = 1,
                )
                Text(
                    text = category.subtitle,
                    color = SubJumpColors.TextMuted,
                    fontSize = 10.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SettingsCategoryContent(
    category: SettingsCategory,
    settings: AppSettings,
    editLandscape: Boolean,
    onEditLandscapeChange: (Boolean) -> Unit,
    apiTestState: ApiTestState,
    translateTestState: ApiTestState,
    rulesState: RulesState,
    hasCurrentVideo: Boolean,
    showKey: Boolean,
    onToggleShowKey: () -> Unit,
    baseUrlDraft: String,
    onBaseUrlChange: (String) -> Unit,
    apiKeyDraft: String,
    onApiKeyChange: (String) -> Unit,
    apiModelDraft: String,
    onApiModelChange: (String) -> Unit,
    onUpdateSettings: ((AppSettings) -> AppSettings) -> Unit,
    onTestApi: () -> Unit,
    onTestTranslateEngine: () -> Unit,
    onCheckRulesUpdate: () -> Unit,
    onResetRules: () -> Unit,
    onResetInspectorGeometry: () -> Unit,
    onClearCache: () -> Unit,
    onClearTranslationCache: () -> Unit,
    onRetranslateCurrent: () -> Unit,
) {
    val view = LocalView.current
    val context = LocalContext.current
    val hasMotor = remember(context) { SubJumpHaptics.hasHardwareVibrator(context) }

    when (category) {
        SettingsCategory.APPEARANCE -> {
            SettingsSectionCard(
                icon = SubJumpIcons.Palette,
                title = "全局主题配色",
                subtitle = "精选 3 套高对比度护眼配色，同步作用于首页、视频浮层与字幕栏。",
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    AppColorTheme.entries.forEach { theme ->
                        ThemePreviewCard(
                            theme = theme,
                            selected = settings.colorTheme == theme,
                            onClick = { onUpdateSettings { it.copy(colorTheme = theme) } },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Zap,
                title = "动效与刷新率",
                subtitle = "物理弹簧动效全部基于 GPU 合成层绘制，在 120Hz 平板上零卡顿。",
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("动效丰富度", color = SubJumpColors.TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = MotionProfile.entries,
                        selectedOption = settings.motionProfile,
                        onSelect = { profile -> onUpdateSettings { it.copy(motionProfile = profile) } },
                        label = { it.labelZh },
                        height = 38.dp,
                        fontSize = 12.5.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(
                        text = settings.motionProfile.descZh,
                        color = SubJumpColors.TextMuted,
                        fontSize = 11.5.sp,
                    )
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                SettingSwitchItem(
                    title = "优先使用 120 Hz 高刷新率",
                    subtitle = "在应用与视频渲染层请求最高屏幕刷新率（省电模式下系统可能自动降频）",
                    checked = settings.preferHighRefreshRate,
                    onCheckedChange = { enabled -> onUpdateSettings { it.copy(preferHighRefreshRate = enabled) } },
                )

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                SettingSwitchItem(
                    title = "播放与交互触感震动",
                    subtitle = if (hasMotor) {
                        "在播放暂停、倍速滚轮、切句、收藏等操作时触发清脆震动反馈"
                    } else {
                        "在支持马达的设备上触发物理震动（当前平板无硬件马达，已自动搭配微震动效）"
                    },
                    checked = settings.hapticsEnabled,
                    onCheckedChange = { enabled -> onUpdateSettings { it.copy(hapticsEnabled = enabled) } },
                )

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                SettingSwitchItem(
                    title = "滚轮与按键轻脆微音效",
                    subtitle = "为无震动马达的平板补充苹果闹钟拨盘/按键轻脆触感声（不打断视频声音）",
                    checked = settings.tactileSoundEnabled,
                    onCheckedChange = { enabled -> onUpdateSettings { it.copy(tactileSoundEnabled = enabled) } },
                )
            }
        }

        SettingsCategory.LAYOUT -> {
            SettingsSectionCard(
                icon = SubJumpIcons.PanelRight,
                title = "视频与字幕分栏",
                subtitle = "支持横屏左右互换与分栏比例预设，也可直接拖动视频边缘分隔线。",
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("横屏字幕栏位置", color = SubJumpColors.TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = listOf(false, true),
                        selectedOption = settings.subtitlePanelOnLeft,
                        onSelect = { left -> onUpdateSettings { it.copy(subtitlePanelOnLeft = left) } },
                        label = { left -> if (left) "左字幕 · 右视频" else "左视频 · 右字幕" },
                        height = 38.dp,
                        fontSize = 12.5.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("横屏分栏比例（视频 : 字幕）", color = SubJumpColors.TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    val landscapePresets = listOf(
                        "对半 50:50" to 0.50f,
                        "均衡 58:42" to 0.58f,
                        "标准 62:38" to 0.62f,
                        "宽屏 70:30" to 0.70f,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        landscapePresets.forEach { (label, ratio) ->
                            SelectableChip(
                                label = label,
                                selected = abs(settings.landscapeSplitRatio - ratio) < 0.02f,
                                onClick = { onUpdateSettings { it.copy(landscapeSplitRatio = ratio) } },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    Text("竖屏分栏比例（视频占比）", color = SubJumpColors.TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    val portraitPresets = listOf(
                        "大字幕 34%" to 0.34f,
                        "标准 42%" to 0.42f,
                        "大画面 54%" to 0.54f,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        portraitPresets.forEach { (label, ratio) ->
                            SelectableChip(
                                label = label,
                                selected = abs(settings.portraitSplitRatio - ratio) < 0.025f,
                                onClick = { onUpdateSettings { it.copy(portraitSplitRatio = ratio) } },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                    val topPct = (settings.videoVerticalBias * 100f).roundToInt().coerceIn(0, 100)
                    val biasLabel = when {
                        abs(settings.videoVerticalBias - (1f / 3f)) < 0.02f -> "上 1/3 · 下 2/3（默认）"
                        abs(settings.videoVerticalBias - 0.5f) < 0.02f -> "上下等分（1:1 居中）"
                        else -> "上方 ${topPct}% · 下方 ${100 - topPct}%"
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("视频上下留白分配（横竖屏通用）", color = SubJumpColors.TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                        Text(
                            text = biasLabel,
                            color = SubJumpColors.Accent,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            style = TabularNumTextStyle,
                        )
                    }
                    val verticalPresets = listOf(
                        "靠顶 15%" to 0.15f,
                        "上 1/3" to (1f / 3f),
                        "居中 1:1" to 0.50f,
                        "偏下 2/3" to (2f / 3f),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        verticalPresets.forEach { (label, bias) ->
                            SelectableChip(
                                label = label,
                                selected = abs(settings.videoVerticalBias - bias) < 0.025f,
                                onClick = { onUpdateSettings { it.copy(videoVerticalBias = bias) } },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                    Slider(
                        value = settings.videoVerticalBias.coerceIn(0f, 1f),
                        onValueChange = { v ->
                            val snapped = when {
                                abs(v - (1f / 3f)) < 0.02f -> 1f / 3f
                                abs(v - 0.5f) < 0.02f -> 0.5f
                                abs(v - (2f / 3f)) < 0.02f -> 2f / 3f
                                else -> (v * 20f).roundToInt() / 20f
                            }
                            onUpdateSettings { it.copy(videoVerticalBias = snapped) }
                        },
                        valueRange = 0f..1f,
                        colors = SliderDefaults.colors(
                            thumbColor = SubJumpColors.Accent,
                            activeTrackColor = SubJumpColors.Accent,
                            inactiveTrackColor = SubJumpColors.Border,
                        ),
                    )
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Move,
                title = "查词与 AI 精读浮窗",
                subtitle = "浮窗支持按住顶栏自由拖动、拖拽左下/右下角缩放大小，以及实时调节字号。",
            ) {
                val pct = (settings.inspectorFontScale * 100f).roundToInt()
                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("查词浮窗文字缩放", color = SubJumpColors.TextPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                        Text(
                            text = "$pct%",
                            color = SubJumpColors.Accent,
                            fontWeight = FontWeight.Bold,
                            style = TabularNumTextStyle,
                        )
                    }
                    Slider(
                        value = settings.inspectorFontScale,
                        onValueChange = { v ->
                            val snapped = (v * 20f).roundToInt() / 20f
                            onUpdateSettings { it.copy(inspectorFontScale = snapped) }
                        },
                        valueRange = SettingsStore.INSPECTOR_FONT_SCALE_MIN..SettingsStore.INSPECTOR_FONT_SCALE_MAX,
                        colors = SliderDefaults.colors(
                            thumbColor = SubJumpColors.Accent,
                            activeTrackColor = SubJumpColors.Accent,
                            inactiveTrackColor = SubJumpColors.Border,
                        ),
                    )
                }

                val hasCustomWindow = settings.inspectorWidthDp > 0f ||
                    settings.inspectorHeightDp > 0f ||
                    settings.inspectorPosXFrac >= 0f ||
                    settings.inspectorPosYFrac >= 0f

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text("浮窗位置与尺寸", color = SubJumpColors.TextPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                        Text(
                            text = if (hasCustomWindow) {
                                val sizeStr = if (settings.inspectorWidthDp > 0f) {
                                    "${settings.inspectorWidthDp.roundToInt()} × ${settings.inspectorHeightDp.roundToInt()} dp"
                                } else "默认尺寸"
                                "已自定义（$sizeStr），双击浮窗顶部横条也可快速复位"
                            } else "当前使用默认侧边贴靠位置与自适应尺寸",
                            color = SubJumpColors.TextMuted,
                            fontSize = 11.5.sp,
                        )
                    }
                    Spacer(modifier = Modifier.width(12.dp))
                    OutlinedButton(
                        onClick = {
                            view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK)
                            onResetInspectorGeometry()
                            onUpdateSettings { it.copy(inspectorFontScale = 1.0f) }
                        },
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                    ) {
                        Icon(SubJumpIcons.Replay, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(5.dp))
                        Text("重置浮窗", color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                    }
                }
            }
        }

        SettingsCategory.SUBTITLES -> {
            val sizes = settings.sizes(editLandscape)
            SettingsSectionCard(
                icon = SubJumpIcons.Captions,
                title = "字号与排版预览",
                subtitle = "横屏与竖屏各自独立保存字号，切换屏幕方向自动生效。",
            ) {
                SubJumpSegmentedControl(
                    options = listOf(true, false),
                    selectedOption = editLandscape,
                    onSelect = onEditLandscapeChange,
                    label = { if (it) "横屏字号" else "竖屏字号" },
                    height = 38.dp,
                    fontSize = 12.5.sp,
                    modifier = Modifier.fillMaxWidth(),
                )
                LiveSubtitlePreviewBox(settings, sizes.sidebarSp)
                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("字幕栏字号", color = SubJumpColors.TextPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                        Text(
                            text = "${sizes.sidebarSp.roundToInt()} sp",
                            color = SubJumpColors.Accent,
                            fontWeight = FontWeight.Bold,
                            style = TabularNumTextStyle,
                        )
                    }
                    Slider(
                        value = sizes.sidebarSp,
                        onValueChange = { v -> onUpdateSettings { it.withSizes(editLandscape) { size -> size.copy(sidebarSp = v.roundToInt().toFloat()) } } },
                        valueRange = 13f..22f,
                        colors = SliderDefaults.colors(
                            thumbColor = SubJumpColors.Accent,
                            activeTrackColor = SubJumpColors.Accent,
                            inactiveTrackColor = SubJumpColors.Border,
                        ),
                    )
                }

                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("视频内字幕字号", color = SubJumpColors.TextPrimary, fontSize = 13.5.sp, fontWeight = FontWeight.Medium)
                        Text(
                            text = "${sizes.overlayPx.roundToInt()} px",
                            color = SubJumpColors.Accent,
                            fontWeight = FontWeight.Bold,
                            style = TabularNumTextStyle,
                        )
                    }
                    Slider(
                        value = sizes.overlayPx,
                        onValueChange = { v -> onUpdateSettings { it.withSizes(editLandscape) { size -> size.copy(overlayPx = v.roundToInt().toFloat()) } } },
                        valueRange = 14f..34f,
                        colors = SliderDefaults.colors(
                            thumbColor = SubJumpColors.Accent,
                            activeTrackColor = SubJumpColors.Accent,
                            inactiveTrackColor = SubJumpColors.Border,
                        ),
                    )
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Sliders,
                title = "断句、滚动与译文显示",
                subtitle = "控制字幕拼接策略、自动跟随手感和译文盲听遮罩。",
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("字幕跟随方式", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = ScrollMotionMode.entries,
                        selectedOption = settings.scrollMotionMode,
                        onSelect = { mode -> onUpdateSettings { it.copy(scrollMotionMode = mode) } },
                        label = { it.labelZh },
                        height = 36.dp,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(settings.scrollMotionMode.descriptionZh, color = SubJumpColors.TextMuted, fontSize = 11.5.sp)
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("字幕切换动效", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = ScrollEasingStyle.entries,
                        selectedOption = settings.scrollEasingStyle,
                        onSelect = { style -> onUpdateSettings { it.copy(scrollEasingStyle = style) } },
                        label = { it.labelZh },
                        height = 36.dp,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(settings.scrollEasingStyle.descriptionZh, color = SubJumpColors.TextMuted, fontSize = 11.5.sp)
                    SubtitleMotionLivePreview(style = settings.scrollEasingStyle)
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("智能断句", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = SentenceMergeMode.entries,
                        selectedOption = settings.sentenceMergeMode,
                        onSelect = { tier -> onUpdateSettings { it.copy(sentenceMergeMode = tier) } },
                        label = { it.labelZh },
                        height = 36.dp,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Text(settings.sentenceMergeMode.descriptionZh, color = SubJumpColors.TextMuted, fontSize = 11.5.sp)
                }

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("视频字幕底板样式", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = OverlayBackdropStyle.entries,
                        selectedOption = settings.overlayBackdrop,
                        onSelect = { style -> onUpdateSettings { it.copy(overlayBackdrop = style) } },
                        label = { it.labelZh },
                        height = 36.dp,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                SettingSwitchItem(
                    title = "非当前字幕暗淡聚焦",
                    subtitle = "字幕栏其余句子柔和变暗，仅轮到当前播放句时完全点亮（默认开启）",
                    checked = settings.dimInactiveCues,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(dimInactiveCues = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "隐藏侧栏译文（盲听模式）",
                    subtitle = "隐藏右侧译文，轻触任意一句可临时偷看",
                    checked = settings.maskSidebarTranslation,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(maskSidebarTranslation = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "模糊视频内译文",
                    subtitle = "视频浮层译文高斯模糊，轻触可临时清晰查看",
                    checked = settings.blurOverlayTranslation,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(blurOverlayTranslation = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "标记词组下划线（SubDict）",
                    subtitle = "为常见短语与固定搭配添加虚线下划线，轻触即可整体查词",
                    checked = settings.phraseUnderlineEnabled,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(phraseUnderlineEnabled = v) } },
                )
            }
        }

        SettingsCategory.TRANSLATION_AI -> {
            SettingsSectionCard(
                icon = SubJumpIcons.Translate,
                title = "整片字幕翻译引擎",
                subtitle = "内置 5 款免配置免费机器翻译引擎，无需 Key 即可随时切换；也可选用自配 AI 模型。",
            ) {
                // 2-column rich engine cards
                val engines = SubtitleTranslateEngine.entries
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    engines.chunked(2).forEach { pair ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            pair.forEach { engine ->
                                val selected = settings.subtitleTranslateEngine == engine
                                BouncySurface(
                                    onClick = { onUpdateSettings { it.copy(subtitleTranslateEngine = engine) } },
                                    shape = RoundedCornerShape(12.dp),
                                    color = if (selected) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                                    borderColor = if (selected) SubJumpColors.Accent else SubJumpColors.Border,
                                    borderWidth = if (selected) 1.6.dp else 1.dp,
                                    pressedScale = 0.94f,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = engine.labelZh,
                                                color = if (selected) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                                                fontSize = 13.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f),
                                            )
                                            Surface(
                                                shape = CircleShape,
                                                color = if (engine.isFreeMachine) SubJumpColors.SuccessSoft else SubJumpColors.SurfaceHighlight,
                                            ) {
                                                Text(
                                                    text = if (engine.isFreeMachine) "免费" else "AI",
                                                    color = if (engine.isFreeMachine) SubJumpColors.Success else SubJumpColors.TextSecondary,
                                                    fontSize = 9.5.sp,
                                                    fontWeight = FontWeight.Bold,
                                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.5.dp),
                                                )
                                            }
                                            if (selected) {
                                                Icon(
                                                    imageVector = SubJumpIcons.CheckCircle,
                                                    contentDescription = "已选中",
                                                    tint = SubJumpColors.Accent,
                                                    modifier = Modifier.size(14.dp),
                                                )
                                            }
                                        }
                                        Text(
                                            text = engine.descZh,
                                            color = SubJumpColors.TextMuted,
                                            fontSize = 11.sp,
                                            lineHeight = 15.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                            if (pair.size == 1) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("翻译目标语言", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        TARGET_LANGS.forEach { (code, label) ->
                            SelectableChip(
                                label = label,
                                selected = settings.targetLanguage == code,
                                onClick = { onUpdateSettings { it.copy(targetLanguage = code) } },
                            )
                        }
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    OutlinedButton(
                        onClick = onTestTranslateEngine,
                        enabled = !translateTestState.testing,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    ) {
                        if (translateTestState.testing) {
                            CircularProgressIndicator(
                                color = SubJumpColors.Accent,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(14.dp),
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                        }
                        Text("测试当前翻译引擎", color = SubJumpColors.TextPrimary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                    }

                    AnimatedVisibility(
                        visible = !translateTestState.message.isNullOrBlank(),
                        modifier = Modifier.weight(1f),
                    ) {
                        val ok = translateTestState.success == true
                        val color = when (translateTestState.success) {
                            true -> SubJumpColors.Success
                            false -> SubJumpColors.Danger
                            null -> SubJumpColors.TextSecondary
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            if (translateTestState.success != null) {
                                Icon(
                                    imageVector = if (ok) SubJumpIcons.CheckCircle else SubJumpIcons.ErrorCircle,
                                    contentDescription = null,
                                    tint = color,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                            Text(translateTestState.message.orEmpty(), color = color, fontSize = 11.5.sp, lineHeight = 16.sp)
                        }
                    }
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Sparkles,
                title = "AI 精读与逐词拆解 API",
                subtitle = "用于查词浮窗「问 AI」、句子「逐词拆解 / 拆分主干」以及 AI 大模型翻译。",
            ) {
                Text("服务商快捷预设（点击自动填入地址与推荐模型）", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    BUILTIN_API_PRESETS.forEach { preset ->
                        val isPresetActive = baseUrlDraft.trim() == preset.baseUrl
                        BouncySurface(
                            onClick = {
                                onBaseUrlChange(preset.baseUrl)
                                onApiModelChange(preset.defaultModel)
                                onUpdateSettings {
                                    it.copy(
                                        apiProvider = preset.provider,
                                        apiBaseUrl = preset.baseUrl,
                                        apiModel = preset.defaultModel,
                                    )
                                }
                            },
                            shape = RoundedCornerShape(9.dp),
                            color = if (isPresetActive) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
                            borderColor = if (isPresetActive) SubJumpColors.AccentBorder else SubJumpColors.Border,
                            pressedScale = 0.90f,
                        ) {
                            Text(
                                text = preset.name,
                                color = if (isPresetActive) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                                fontSize = 12.sp,
                                fontWeight = if (isPresetActive) FontWeight.SemiBold else FontWeight.Normal,
                                modifier = Modifier.padding(horizontal = 11.dp, vertical = 6.dp),
                            )
                        }
                    }
                }

                SubJumpSegmentedControl(
                    options = ApiProvider.entries,
                    selectedOption = settings.apiProvider,
                    onSelect = { provider -> onUpdateSettings { it.copy(apiProvider = provider) } },
                    label = { it.labelZh },
                    height = 35.dp,
                    fontSize = 12.sp,
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = baseUrlDraft,
                    onValueChange = onBaseUrlChange,
                    label = { Text("API Base URL") },
                    singleLine = true,
                    shape = RoundedCornerShape(11.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = apiKeyDraft,
                    onValueChange = onApiKeyChange,
                    label = { Text("API Key") },
                    singleLine = true,
                    shape = RoundedCornerShape(11.dp),
                    visualTransformation = if (showKey) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        IconButton(onClick = onToggleShowKey) {
                            Icon(
                                imageVector = if (showKey) SubJumpIcons.EyeOff else SubJumpIcons.Eye,
                                contentDescription = "显示/隐藏 Key",
                                tint = SubJumpColors.TextSecondary,
                                modifier = Modifier.size(18.dp),
                            )
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = apiModelDraft,
                    onValueChange = onApiModelChange,
                    label = { Text("模型名称（如 deepseek-chat / gpt-4o-mini / gemini-2.5-flash）") },
                    singleLine = true,
                    shape = RoundedCornerShape(11.dp),
                    modifier = Modifier.fillMaxWidth(),
                )

                SettingSwitchItem(
                    title = "启用模型深度思考（默认关闭以秒出）",
                    subtitle = "关闭时自动跳过 Gemini 2.5 / DeepSeek / Qwen3 / GLM 等模型的隐藏思考阶段，并配合流式输出秒出释义",
                    checked = settings.aiThinkingEnabled,
                    onCheckedChange = { enabled -> onUpdateSettings { it.copy(aiThinkingEnabled = enabled) } },
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Button(
                        onClick = {
                            onUpdateSettings {
                                it.copy(
                                    apiBaseUrl = baseUrlDraft.trim(),
                                    apiKey = apiKeyDraft.trim(),
                                    apiModel = apiModelDraft.trim(),
                                )
                            }
                            onTestApi()
                        },
                        enabled = !apiTestState.testing,
                        colors = ButtonDefaults.buttonColors(
                            containerColor = SubJumpColors.Accent,
                            contentColor = SubJumpColors.AccentOn,
                        ),
                        shape = RoundedCornerShape(11.dp),
                    ) {
                        if (apiTestState.testing) {
                            CircularProgressIndicator(
                                color = SubJumpColors.AccentOn,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(15.dp),
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                        }
                        Text("测试 AI 连接", fontWeight = FontWeight.SemiBold)
                    }

                    if (!apiTestState.message.isNullOrBlank()) {
                        val ok = apiTestState.success == true
                        val color = when (apiTestState.success) {
                            true -> SubJumpColors.Success
                            false -> SubJumpColors.Danger
                            null -> SubJumpColors.TextSecondary
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            if (apiTestState.success != null) {
                                Icon(
                                    imageVector = if (ok) SubJumpIcons.CheckCircle else SubJumpIcons.ErrorCircle,
                                    contentDescription = null,
                                    tint = color,
                                    modifier = Modifier.size(15.dp),
                                )
                            }
                            Text(apiTestState.message, color = color, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        SettingsCategory.PLAYBACK -> {
            SettingsSectionCard(
                icon = SubJumpIcons.Speed,
                title = "视频倍速快捷三挡",
                subtitle = "显示在播放器底部，点按一键切换倍速；默认为 0.5x / 1.0x / 1.5x，支持 0.25x–2.0x 自由定制。",
            ) {
                val isDefaultSpeeds = abs(settings.speedPreset1 - SettingsStore.DEFAULT_SPEED_PRESET_1) < 0.01f &&
                    abs(settings.speedPreset2 - SettingsStore.DEFAULT_SPEED_PRESET_2) < 0.01f &&
                    abs(settings.speedPreset3 - SettingsStore.DEFAULT_SPEED_PRESET_3) < 0.01f

                SpeedPresetEditorRow(
                    slotLabel = "一挡",
                    rate = settings.speedPreset1,
                    onChange = { next ->
                        onUpdateSettings { it.copy(speedPreset1 = SettingsStore.normalizeSpeedPreset(next)) }
                    },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SpeedPresetEditorRow(
                    slotLabel = "二挡",
                    rate = settings.speedPreset2,
                    onChange = { next ->
                        onUpdateSettings { it.copy(speedPreset2 = SettingsStore.normalizeSpeedPreset(next)) }
                    },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SpeedPresetEditorRow(
                    slotLabel = "三挡",
                    rate = settings.speedPreset3,
                    onChange = { next ->
                        onUpdateSettings { it.copy(speedPreset3 = SettingsStore.normalizeSpeedPreset(next)) }
                    },
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "精调步进 0.05x，底部也可直接上下滑动倍速轮微调",
                        color = SubJumpColors.TextMuted,
                        fontSize = 11.5.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    OutlinedButton(
                        onClick = {
                            SubJumpHaptics.tick(view)
                            onUpdateSettings {
                                it.copy(
                                    speedPreset1 = SettingsStore.DEFAULT_SPEED_PRESET_1,
                                    speedPreset2 = SettingsStore.DEFAULT_SPEED_PRESET_2,
                                    speedPreset3 = SettingsStore.DEFAULT_SPEED_PRESET_3,
                                )
                            }
                        },
                        enabled = !isDefaultSpeeds,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                    ) {
                        Icon(SubJumpIcons.Replay, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(5.dp))
                        Text("恢复默认", color = SubJumpColors.TextPrimary, fontSize = 12.sp)
                    }
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.PlayCircle,
                title = "精听与自动行为",
                subtitle = "细粒度控制查词联动、进片默认模式与视频播放器净化。",
            ) {
                SettingSwitchItem(
                    title = "关闭查词浮窗后自动恢复播放",
                    subtitle = "仅对点击字幕查词触发的自动暂停生效，尊重手动暂停状态",
                    checked = settings.autoResumeAfterLookup,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(autoResumeAfterLookup = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "进入视频自动开启精听分栏",
                    subtitle = "打开视频页面时默认展示右侧/左侧字幕栏",
                    checked = settings.defaultStudyMode,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(defaultStudyMode = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "进入视频自动开启双语翻译",
                    subtitle = "加载字幕后立即按选定翻译引擎后台翻译整片字幕",
                    checked = settings.autoTranslate,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(autoTranslate = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "在视频画面中叠加双语字幕",
                    subtitle = "播放时逐词高亮，轻触画面中的单词即可查词",
                    checked = settings.showVideoOverlay,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(showVideoOverlay = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "隐藏 YouTube 原生字幕",
                    subtitle = "避免原生字幕与 SubJump 双语字幕重影",
                    checked = settings.hideNativeCaptions,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(hideNativeCaptions = v) } },
                )
                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))
                SettingSwitchItem(
                    title = "自动跳过贴片广告",
                    subtitle = "检测到可跳过广告时自动点击跳过",
                    checked = settings.autoSkipAds,
                    onCheckedChange = { v -> onUpdateSettings { it.copy(autoSkipAds = v) } },
                )
            }
        }

        SettingsCategory.REVIEW_DATA -> {
            SettingsSectionCard(
                icon = SubJumpIcons.BookOpen,
                title = "复习偏好",
                subtitle = "与「复习本」顶栏设置实时同步，采用 Glide 两步确认与当日 5 分过关调度。",
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("默认出题顺序", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ReviewQueueOrder.entries.forEach { order ->
                            SelectableChip(
                                label = order.labelZh,
                                selected = settings.reviewQueueOrder == order,
                                onClick = { onUpdateSettings { it.copy(reviewQueueOrder = order) } },
                            )
                        }
                    }
                    Text(settings.reviewQueueOrder.descZh, color = SubJumpColors.TextMuted, fontSize = 11.5.sp)
                }

                HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border)

                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("翻开卡片自动朗读", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                    SubJumpSegmentedControl(
                        options = ReviewAutoPlayMode.entries,
                        selectedOption = settings.reviewAutoPlayMode,
                        onSelect = { m -> onUpdateSettings { it.copy(reviewAutoPlayMode = m) } },
                        label = { it.labelZh },
                        height = 36.dp,
                        fontSize = 12.sp,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Refresh,
                title = "YouTube 适配规则热更新",
                subtitle = "从仓库自动同步最新页面与字幕规则（无需重装 App）；若新规则异常会自动回滚内置规则。",
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = "当前规则：v${rulesState.version}（${if (rulesState.isRemote) "远程热更" else "内置默认"}）",
                            color = SubJumpColors.TextPrimary,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Medium,
                        )
                        if (rulesState.updatedAt.isNotBlank()) {
                            Text(
                                text = "更新日期：${rulesState.updatedAt}",
                                color = SubJumpColors.TextMuted,
                                fontSize = 11.5.sp,
                            )
                        }
                    }
                }
                if (!rulesState.message.isNullOrBlank()) {
                    Text(
                        text = rulesState.message,
                        color = SubJumpColors.Accent,
                        fontSize = 12.sp,
                    )
                }
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = onCheckRulesUpdate,
                        enabled = !rulesState.checking,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    ) {
                        if (rulesState.checking) {
                            CircularProgressIndicator(
                                color = SubJumpColors.Accent,
                                strokeWidth = 2.dp,
                                modifier = Modifier.size(14.dp),
                            )
                            Spacer(modifier = Modifier.width(6.dp))
                        } else {
                            Icon(SubJumpIcons.Refresh, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                        }
                        Text("检查规则更新", color = SubJumpColors.TextPrimary, fontSize = 12.5.sp)
                    }
                    if (rulesState.isRemote) {
                        OutlinedButton(
                            onClick = onResetRules,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                        ) {
                            Icon(SubJumpIcons.Replay, contentDescription = null, tint = SubJumpColors.TextSecondary, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("恢复内置规则", color = SubJumpColors.TextPrimary, fontSize = 12.5.sp)
                        }
                    }
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Trash,
                title = "缓存与字幕维护",
                subtitle = "切换翻译引擎后若希望重新翻译已缓存视频，可在此一键清理。",
            ) {
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (hasCurrentVideo) {
                        OutlinedButton(
                            onClick = onRetranslateCurrent,
                            shape = RoundedCornerShape(10.dp),
                            border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                        ) {
                            Icon(SubJumpIcons.Refresh, contentDescription = null, tint = SubJumpColors.Accent, modifier = Modifier.size(15.dp))
                            Spacer(modifier = Modifier.width(6.dp))
                            Text("重翻当前视频", color = SubJumpColors.TextPrimary, fontSize = 12.5.sp)
                        }
                    }
                    OutlinedButton(
                        onClick = onClearTranslationCache,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                    ) {
                        Icon(SubJumpIcons.Translate, contentDescription = null, tint = SubJumpColors.TextSecondary, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("清理翻译与 AI 缓存", color = SubJumpColors.TextPrimary, fontSize = 12.5.sp)
                    }
                    OutlinedButton(
                        onClick = onClearCache,
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, SubJumpColors.BorderStrong),
                    ) {
                        Icon(SubJumpIcons.Trash, contentDescription = null, tint = SubJumpColors.TextSecondary, modifier = Modifier.size(15.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("清理网页、封面与音频缓存", color = SubJumpColors.TextPrimary, fontSize = 12.5.sp)
                    }
                }
            }

            SettingsSectionCard(
                icon = SubJumpIcons.Keyboard,
                title = "触控手势与外接键盘速查",
                subtitle = "平板触控、手写笔与蓝牙键盘全兼容。",
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("触控与浮窗手势", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ShortcutBadge("双击视频", "暂停 / 播放")
                        ShortcutBadge("长按视频", "临时 2.0x 倍速")
                        ShortcutBadge("长按字幕卡", "单句循环")
                        ShortcutBadge("拖动分栏线", "调分栏比例")
                        ShortcutBadge("拖拽浮窗顶栏", "移动查词窗")
                        ShortcutBadge("拖拽浮窗底角", "缩放窗口大小")
                        ShortcutBadge("双击浮窗顶栏", "复位大小位置")
                    }

                    HorizontalDivider(thickness = 1.dp, color = SubJumpColors.Border.copy(alpha = 0.6f))

                    Text("外接键盘快捷键", color = SubJumpColors.TextSecondary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        ShortcutBadge("Space", "播放 / 暂停")
                        ShortcutBadge("← / → / A / D", "上下句")
                        ShortcutBadge("R", "重播本句")
                        ShortcutBadge("L", "单句循环")
                        ShortcutBadge("P", "句末停顿")
                        ShortcutBadge("B", "双语开关")
                        ShortcutBadge("H", "遮盖译文")
                        ShortcutBadge("V", "视频字幕层")
                        ShortcutBadge("Esc", "关闭 / 返回")
                    }
                }
            }
        }
    }
}

@Composable
private fun ShortcutBadge(
    key: String,
    action: String,
) {
    Surface(
        shape = RoundedCornerShape(9.dp),
        color = SubJumpColors.Canvas,
        border = BorderStroke(1.dp, SubJumpColors.Border),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Surface(
                shape = RoundedCornerShape(5.dp),
                color = SubJumpColors.SurfaceHighlight,
            ) {
                Text(
                    text = key,
                    color = SubJumpColors.Accent,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
            Text(
                text = action,
                color = SubJumpColors.TextSecondary,
                fontSize = 11.5.sp,
            )
        }
    }
}

@Composable
private fun SettingsSectionCard(
    icon: ImageVector,
    title: String,
    subtitle: String,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(SubJumpStyle.CardCorner),
        color = SubJumpColors.Surface,
        border = BorderStroke(1.dp, SubJumpColors.Border),
        shadowElevation = SubJumpStyle.CardElevation,
    ) {
        Column(
            modifier = Modifier.padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(11.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = SubJumpColors.AccentSoft,
                    border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                    modifier = Modifier.size(36.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            imageVector = icon,
                            contentDescription = null,
                            tint = SubJumpColors.Accent,
                            modifier = Modifier.size(17.dp),
                        )
                    }
                }
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = title,
                        color = SubJumpColors.TextPrimary,
                        fontSize = 15.5.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = subtitle,
                        color = SubJumpColors.TextMuted,
                        fontSize = 11.5.sp,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            content()
        }
    }
}

@Composable
private fun ThemePreviewCard(
    theme: AppColorTheme,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val p = remember(theme) { paletteForTheme(theme) }

    BouncySurface(
        onClick = onClick,
        shape = RoundedCornerShape(p.shape.cardCornerDp),
        color = p.canvas,
        borderColor = if (selected) p.accent else p.borderStrong,
        borderWidth = if (selected) 2.dp else 1.dp,
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(11.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Box(
                        modifier = Modifier
                            .size(12.dp)
                            .clip(CircleShape)
                            .background(p.accent),
                    )
                    Box(
                        modifier = Modifier
                            .size(12.dp)
                            .clip(CircleShape)
                            .background(p.accentSecondary),
                    )
                }
                AnimatedVisibility(
                    visible = selected,
                    enter = scaleIn(initialScale = 0.5f, animationSpec = SubJumpMotion.SnappyPop) + fadeIn(tween(120)),
                ) {
                    Icon(
                        imageVector = SubJumpIcons.CheckCircle,
                        contentDescription = "当前主题",
                        tint = p.accent,
                        modifier = Modifier.size(15.dp),
                    )
                }
            }

            // Mini UI preview bar
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(26.dp)
                    .clip(RoundedCornerShape(7.dp))
                    .background(p.surface)
                    .border(1.dp, p.border, RoundedCornerShape(7.dp))
                    .padding(horizontal = 6.dp, vertical = 5.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .width(3.dp)
                            .fillMaxHeight()
                            .clip(CircleShape)
                            .background(p.accent),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.74f)
                                .height(4.dp)
                                .clip(CircleShape)
                                .background(p.textPrimary.copy(alpha = 0.85f)),
                        )
                        Box(
                            modifier = Modifier
                                .fillMaxWidth(0.46f)
                                .height(3.dp)
                                .clip(CircleShape)
                                .background(p.textMuted.copy(alpha = 0.65f)),
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(
                    text = theme.labelZh,
                    color = p.textPrimary,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                )
                Text(
                    text = theme.subtitleZh,
                    color = p.textMuted,
                    fontSize = 10.5.sp,
                    maxLines = 1,
                )
            }
        }
    }
}

private val PREVIEW_SAMPLE_CUES = listOf(
    "Let's break down how native speakers connect words." to "来看看母语者是如何自然连读的。",
    "Notice the rhythm slows gently at the end." to "注意句尾的节奏会柔和地慢下来。",
    "Tap any mode above to feel the glide live." to "点击上方不同动效，实时感受切句手感。",
    "Every transition stays silky at 120 frames per second." to "每一次字幕切换都保持 120 帧丝滑跟手。",
)

@Composable
private fun SubtitleMotionLivePreview(style: ScrollEasingStyle) {
    val density = LocalDensity.current
    val rowHeightDp = 58.dp
    val rowGapDp = 6.dp
    val rowStepPx = remember(density) { with(density) { (rowHeightDp + rowGapDp).toPx() } }

    var activeIdx by remember { mutableIntStateOf(1) }
    var replayNonce by remember { mutableIntStateOf(0) }
    val scrollOffsetPx = remember { Animatable(rowStepPx) }
    val markerIdx = remember { Animatable(1f) }

    // Immediately demonstrate the newly selected curve when user switches modes or taps preview
    LaunchedEffect(style, replayNonce) {
        val next = if (activeIdx >= PREVIEW_SAMPLE_CUES.lastIndex) 0 else activeIdx + 1
        activeIdx = next
    }

    LaunchedEffect(activeIdx, style) {
        val targetOffset = activeIdx * rowStepPx
        val delta = targetOffset - scrollOffsetPx.value
        launch {
            scrollOffsetPx.animateTo(
                targetValue = targetOffset,
                animationSpec = buildSubtitleScrollSpec(delta = delta, rate = 1f, style = style),
            )
        }
        launch {
            markerIdx.animateTo(
                targetValue = activeIdx.toFloat(),
                animationSpec = buildSubtitleMarkerSpec(style),
            )
        }
    }

    val accentColor = SubJumpColors.Accent
    val accentHalo = SubJumpColors.Accent.copy(alpha = 0.24f)
    val focusSpec = remember(style, SubJumpMotion.profile) { buildSubtitleFocusSpec(style) }

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = SubJumpColors.Canvas,
        border = BorderStroke(1.dp, SubJumpColors.Border),
        modifier = Modifier
            .fillMaxWidth()
            .clickable { replayNonce += 1 },
    ) {
        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = "实时手感预览（轻触模拟下一句）",
                    color = SubJumpColors.TextMuted,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Medium,
                )
                Text(
                    text = style.labelZh,
                    color = SubJumpColors.Accent,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.SemiBold,
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(126.dp)
                    .clip(RoundedCornerShape(9.dp))
                    .clipToBounds()
                    .drawBehind {
                        // Draw liquid-stretch left accent pill synced with scrollOffsetPx & markerIdx
                        val anchorY = size.height * 0.5f
                        val barCenterY = anchorY + markerIdx.value * rowStepPx - scrollOffsetPx.value
                        val inFlight = if (style == ScrollEasingStyle.CRISP_SNAP) {
                            0f
                        } else {
                            abs(activeIdx.toFloat() - markerIdx.value).coerceIn(0f, 1f)
                        }
                        val barH = 32.dp.toPx() + inFlight * 20.dp.toPx()
                        val barW = 3.5.dp.toPx()
                        val barX = 4.dp.toPx()
                        drawRoundRect(
                            color = accentHalo,
                            topLeft = Offset(barX - 2.dp.toPx(), barCenterY - barH * 0.5f - 3.dp.toPx()),
                            size = Size(barW + 4.dp.toPx(), barH + 6.dp.toPx()),
                            cornerRadius = CornerRadius(barW, barW),
                        )
                        drawRoundRect(
                            color = accentColor,
                            topLeft = Offset(barX, barCenterY - barH * 0.5f),
                            size = Size(barW, barH),
                            cornerRadius = CornerRadius(barW * 0.5f, barW * 0.5f),
                        )
                    },
            ) {
                PREVIEW_SAMPLE_CUES.forEachIndexed { idx, (en, zh) ->
                    val isActive = idx == activeIdx
                    val pState = animateFloatAsState(
                        targetValue = if (isActive) 1f else 0f,
                        animationSpec = focusSpec,
                        label = "preview_focus_$idx",
                    )
                    val targetScale = when {
                        style == ScrollEasingStyle.SPRING_ELASTIC -> if (isActive) 1.022f else 0.982f
                        style == ScrollEasingStyle.CRISP_SNAP -> 1f
                        else -> if (isActive) 1.012f else 0.988f
                    }
                    val scaleState = animateFloatAsState(
                        targetValue = targetScale,
                        animationSpec = focusSpec,
                        label = "preview_scale_$idx",
                    )

                    Box(
                        modifier = Modifier
                            .align(Alignment.CenterStart)
                            .fillMaxWidth()
                            .height(rowHeightDp)
                            .padding(start = 13.dp, end = 4.dp)
                            .graphicsLayer {
                                translationY = idx * rowStepPx - scrollOffsetPx.value
                                val s = scaleState.value
                                scaleX = s
                                scaleY = s
                                transformOrigin = TransformOrigin(0.06f, 0.5f)
                                alpha = 0.38f + 0.62f * pState.value.coerceIn(0f, 1f)
                            }
                            .clip(RoundedCornerShape(10.dp))
                            .drawBehind {
                                val p = pState.value.coerceIn(0f, 1f)
                                if (p > 0.01f) {
                                    val r = CornerRadius(10.dp.toPx(), 10.dp.toPx())
                                    drawRoundRect(SubJumpColors.SurfaceElevated.copy(alpha = p), cornerRadius = r)
                                }
                            }
                            .padding(horizontal = 11.dp, vertical = 7.dp),
                        contentAlignment = Alignment.CenterStart,
                    ) {
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = en,
                                color = if (isActive) SubJumpColors.TextPrimary else SubJumpColors.TextSecondary,
                                fontSize = 12.sp,
                                fontWeight = if (isActive) FontWeight.SemiBold else FontWeight.Medium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = zh,
                                color = if (isActive) SubJumpColors.CueTranslationActive else SubJumpColors.TextMuted,
                                fontSize = 11.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LiveSubtitlePreviewBox(
    settings: AppSettings,
    sidebarSp: Float,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = SubJumpColors.Canvas,
        border = BorderStroke(1.dp, SubJumpColors.Border),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(13.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                modifier = Modifier
                    .width(SubJumpStyle.AccentBarWidth)
                    .height(42.dp)
                    .clip(CircleShape)
                    .background(SubJumpColors.Accent),
            )
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    text = "Mastering a language takes deliberate practice.",
                    color = SubJumpColors.TextPrimary,
                    fontSize = sidebarSp.sp,
                    fontWeight = FontWeight.SemiBold,
                    lineHeight = (sidebarSp * 1.42f).sp,
                )
                Text(
                    text = if (settings.maskSidebarTranslation) "（译文已隐藏 · 轻触字幕可临时查看）"
                    else "掌握一门语言需要刻意练习。",
                    color = SubJumpColors.CueTranslationActive,
                    fontSize = (sidebarSp - 2.2f).coerceAtLeast(12f).sp,
                )
            }
        }
    }
}

@Composable
private fun SelectableChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    BouncySurface(
        onClick = onClick,
        shape = RoundedCornerShape(10.dp),
        color = if (selected) SubJumpColors.AccentSoft else SubJumpColors.SurfaceElevated,
        borderColor = if (selected) SubJumpColors.AccentBorder else SubJumpColors.Border,
        pressedScale = 0.92f,
        modifier = modifier,
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
        ) {
            Text(
                text = label,
                color = if (selected) SubJumpColors.Accent else SubJumpColors.TextPrimary,
                fontSize = 12.sp,
                fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun SpeedPresetEditorRow(
    slotLabel: String,
    rate: Float,
    onChange: (Float) -> Unit,
) {
    val view = LocalView.current
    val formatted = remember(rate) {
        val rounded = (rate * 100f).roundToInt()
        when {
            rounded % 100 == 0 -> "${rounded / 100}.0x"
            rounded % 10 == 0 -> String.format("%.1fx", rate)
            else -> String.format("%.2fx", rate)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = slotLabel,
                color = SubJumpColors.TextPrimary,
                fontSize = 13.5.sp,
                fontWeight = FontWeight.Medium,
            )
            Spacer(modifier = Modifier.weight(1f))
            BouncySurface(
                onClick = {
                    SubJumpHaptics.tick(view)
                    onChange(rate - 0.05f)
                },
                enabled = rate > SettingsStore.SPEED_PRESET_MIN + 0.001f,
                shape = RoundedCornerShape(8.dp),
                color = SubJumpColors.SurfaceElevated,
                borderColor = SubJumpColors.Border,
                animateColors = false,
                pressedScale = 0.90f,
                modifier = Modifier.size(30.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text(
                        text = "−",
                        color = if (rate > SettingsStore.SPEED_PRESET_MIN + 0.001f) SubJumpColors.TextPrimary else SubJumpColors.TextDim,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Surface(
                shape = RoundedCornerShape(8.dp),
                color = SubJumpColors.AccentSoft,
                border = BorderStroke(1.dp, SubJumpColors.AccentBorder),
                modifier = Modifier.width(62.dp),
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.padding(vertical = 4.dp),
                ) {
                    Text(
                        text = formatted,
                        color = SubJumpColors.Accent,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        style = TabularNumTextStyle,
                        maxLines = 1,
                    )
                }
            }

            BouncySurface(
                onClick = {
                    SubJumpHaptics.tick(view)
                    onChange(rate + 0.05f)
                },
                enabled = rate < SettingsStore.SPEED_PRESET_MAX - 0.001f,
                shape = RoundedCornerShape(8.dp),
                color = SubJumpColors.SurfaceElevated,
                borderColor = SubJumpColors.Border,
                animateColors = false,
                pressedScale = 0.90f,
                modifier = Modifier.size(30.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Text(
                        text = "+",
                        color = if (rate < SettingsStore.SPEED_PRESET_MAX - 0.001f) SubJumpColors.TextPrimary else SubJumpColors.TextDim,
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }

        Slider(
            value = rate.coerceIn(SettingsStore.SPEED_PRESET_MIN, SettingsStore.SPEED_PRESET_MAX),
            onValueChange = { v -> onChange(SettingsStore.normalizeSpeedPreset(v)) },
            valueRange = SettingsStore.SPEED_PRESET_MIN..SettingsStore.SPEED_PRESET_MAX,
            colors = SliderDefaults.colors(
                thumbColor = SubJumpColors.Accent,
                activeTrackColor = SubJumpColors.Accent,
                inactiveTrackColor = SubJumpColors.Border,
            ),
        )
    }
}

@Composable
private fun SettingSwitchItem(
    title: String,
    subtitle: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 14.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = title,
                color = SubJumpColors.TextPrimary,
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
            )
            Text(
                text = subtitle,
                color = SubJumpColors.TextMuted,
                fontSize = 11.5.sp,
                lineHeight = 16.sp,
            )
        }
        Switch(
            checked = checked,
            onCheckedChange = onCheckedChange,
            colors = SwitchDefaults.colors(
                checkedThumbColor = SubJumpColors.AccentOn,
                checkedTrackColor = SubJumpColors.Accent,
                uncheckedThumbColor = SubJumpColors.TextSecondary,
                uncheckedTrackColor = SubJumpColors.SurfaceElevated,
                uncheckedBorderColor = SubJumpColors.BorderStrong,
            ),
        )
    }
}
