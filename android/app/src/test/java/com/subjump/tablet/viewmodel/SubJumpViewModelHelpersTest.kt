package com.subjump.tablet.viewmodel

import com.subjump.tablet.audio.TtsSpeaker
import com.subjump.tablet.model.AppColorTheme
import com.subjump.tablet.model.MotionProfile
import com.subjump.tablet.model.SubtitleTranslateEngine
import com.subjump.tablet.network.AiApiClient
import com.subjump.tablet.ui.theme.paletteForTheme
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SubJumpViewModelHelpersTest {

    @Test
    fun dedupeChineseSenseParts_removesDuplicatesPreservingOrder() {
        val deduped = SubJumpViewModel.dedupeChineseSenseParts(
            listOf("依赖；取决于；信任", "信赖；依靠；依赖；依靠")
        )
        assertEquals("依赖；取决于；信任；信赖；依靠", deduped)
    }

    @Test
    fun extractYouTubeVideoAndTime_parsesWatchShortsLiveAndShortLinks() {
        assertEquals(
            "dQw4w9WgXcQ" to 95.0,
            SubJumpViewModel.extractYouTubeVideoAndTime("快看这个视频 https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m35s 很好学"),
        )
        assertEquals(
            "abcDEF12345" to 42.0,
            SubJumpViewModel.extractYouTubeVideoAndTime("https://youtu.be/abcDEF12345?t=42"),
        )
        assertEquals(
            "xyz98765432" to 0.0,
            SubJumpViewModel.extractYouTubeVideoAndTime("https://m.youtube.com/shorts/xyz98765432?feature=share"),
        )
        assertEquals(
            "live1234567" to 3661.0,
            SubJumpViewModel.extractYouTubeVideoAndTime("https://youtube.com/live/live1234567?t=1h1m1s"),
        )
        assertNull(SubJumpViewModel.extractYouTubeVideoAndTime("这是一段没有链接的普通文字"))
    }

    @Test
    fun appColorTheme_cyclesAndResolvesLightAndDarkPalettes() {
        assertEquals(AppColorTheme.OBSIDIAN, AppColorTheme.fromCode(null))
        assertEquals(AppColorTheme.OCEAN, AppColorTheme.fromCode("ocean"))
        assertEquals(AppColorTheme.PAPER, AppColorTheme.fromCode("PAPER"))
        assertEquals(AppColorTheme.PAPER, AppColorTheme.fromCode("emerald"))
        assertEquals(AppColorTheme.OBSIDIAN, AppColorTheme.fromCode("amber"))
        assertEquals(AppColorTheme.OBSIDIAN, AppColorTheme.fromCode("violet"))
        assertEquals(AppColorTheme.OCEAN, AppColorTheme.OBSIDIAN.next())
        assertEquals(AppColorTheme.OBSIDIAN, AppColorTheme.entries.last().next())

        val distinctPressDampings = mutableSetOf<Float>()
        AppColorTheme.entries.forEach { theme ->
            val palette = paletteForTheme(theme)
            assertEquals(theme, palette.theme)
            assertEquals(theme.isLight, palette.isLight)
            assertTrue(palette.webCanvasCss.startsWith("#"))
            assertTrue(palette.webAccentCss.startsWith("#"))
            assertTrue(palette.webTextPrimaryCss.startsWith("#"))
            assertTrue(palette.shape.overlayRadiusPx in 6..22)
            distinctPressDampings.add(palette.motion.pressDamping)
        }
        assertEquals(AppColorTheme.entries.size, distinctPressDampings.size)
        assertTrue(paletteForTheme(AppColorTheme.PAPER).isLight)
        assertFalse(paletteForTheme(AppColorTheme.OCEAN).isLight)
        assertFalse(paletteForTheme(AppColorTheme.OBSIDIAN).isLight)
    }

    @Test
    fun freeMachineTranslationEngines_mapLanguagesAndResolveCodes() {
        assertEquals(6, SubtitleTranslateEngine.entries.size)
        assertEquals(5, SubtitleTranslateEngine.entries.count { it.isFreeMachine })
        assertEquals(SubtitleTranslateEngine.BING_FREE, SubtitleTranslateEngine.fromCode("bing_free"))
        assertEquals(SubtitleTranslateEngine.VOLC_FREE, SubtitleTranslateEngine.fromCode("volc_free"))
        assertEquals(SubtitleTranslateEngine.CAIYUN_FREE, SubtitleTranslateEngine.fromCode("caiyun_free"))
        assertEquals(SubtitleTranslateEngine.YANDEX_FREE, SubtitleTranslateEngine.fromCode("yandex_free"))
        assertEquals(SubtitleTranslateEngine.GOOGLE_FREE, SubtitleTranslateEngine.fromCode("unknown"))

        assertEquals("auto-detect", AiApiClient.mapBingLang("auto", isSource = true))
        assertEquals("zh-Hans", AiApiClient.mapBingLang("zh-CN", isSource = false))
        assertEquals("zh-Hant", AiApiClient.mapBingLang("zh-TW", isSource = false))
        assertEquals("zh", AiApiClient.mapVolcLang("zh-CN", isSource = false))
        assertEquals("zh-Hant", AiApiClient.mapVolcLang("zh-TW", isSource = false))
        assertEquals("en2zh", AiApiClient.mapCaiyunTransType("en-US", "zh-CN"))
        assertEquals("en2ja", AiApiClient.mapCaiyunTransType("en", "ja"))
        assertEquals("en-zh", AiApiClient.mapYandexLangPair("en-US", "zh-CN"))
        assertEquals("zh", AiApiClient.mapYandexLangPair("auto", "zh-CN"))

        assertEquals(MotionProfile.RICH, MotionProfile.fromCode(null))
        assertEquals(MotionProfile.BALANCED, MotionProfile.fromCode("balanced"))
        assertEquals(MotionProfile.MINIMAL, MotionProfile.fromCode("minimal"))
    }

    @Test
    fun aiStreamingAndThinkingSuppression_andTtsHelpers_behaveCorrectly() {
        assertEquals(
            listOf("https://api.deepseek.com/chat/completions", "https://api.deepseek.com/v1/chat/completions"),
            AiApiClient.candidateOpenAiEndpoints("https://api.deepseek.com"),
        )
        assertEquals(
            listOf("https://api.openai.com/v1/chat/completions"),
            AiApiClient.candidateOpenAiEndpoints("https://api.openai.com/v1/"),
        )

        val dsBody = JSONObject()
        AiApiClient.applyOpenAiThinkingSuppression(dsBody, "deepseek-chat", "https://api.deepseek.com/v1", thinkingEnabled = false)
        assertEquals("disabled", dsBody.optJSONObject("thinking")?.optString("type"))

        val qwenBody = JSONObject()
        AiApiClient.applyOpenAiThinkingSuppression(qwenBody, "Qwen/Qwen3-32B", "https://api.siliconflow.cn/v1", thinkingEnabled = false)
        assertFalse(qwenBody.getBoolean("enable_thinking"))

        val gptBody = JSONObject()
        AiApiClient.applyOpenAiThinkingSuppression(gptBody, "gpt-4o-mini", "https://api.openai.com/v1", thinkingEnabled = false)
        assertFalse(gptBody.has("thinking"))
        assertFalse(gptBody.has("enable_thinking"))
        assertFalse(gptBody.has("reasoning_effort"))

        val geminiCfg = JSONObject()
        AiApiClient.applyGeminiThinkingSuppression(geminiCfg, "gemini-2.5-flash", thinkingEnabled = false)
        assertEquals(0, geminiCfg.optJSONObject("thinkingConfig")?.optInt("thinkingBudget"))

        assertEquals("**词**\n> neural", AiApiClient.stripStreamingThinkTags("<think>analyzing...</think>\n**词**\n> neural"))
        assertEquals("", AiApiClient.stripStreamingThinkTags("<think>still reasoning"))

        assertEquals("neural network", TtsSpeaker.normalizeForSpeech("  \"neural   network\" "))
        assertEquals("en", TtsSpeaker.detectSpeechLang("neural network"))
        assertEquals("zh-CN", TtsSpeaker.detectSpeechLang("神经网络"))
        assertEquals("ja", TtsSpeaker.detectSpeechLang("ニューラルネットワーク"))
    }

    @Test
    fun speedPresetDefaultsAndNormalization() {
        val defaults = com.subjump.tablet.model.AppSettings()
        assertEquals(listOf(0.5f, 1.0f, 1.5f), defaults.speedPresets)
        assertEquals(0.25f, com.subjump.tablet.data.SettingsStore.normalizeSpeedPreset(0.1f), 0.001f)
        assertEquals(2.0f, com.subjump.tablet.data.SettingsStore.normalizeSpeedPreset(3.0f), 0.001f)
        assertEquals(0.75f, com.subjump.tablet.data.SettingsStore.normalizeSpeedPreset(0.74f), 0.001f)
        assertEquals(1.25f, com.subjump.tablet.data.SettingsStore.normalizeSpeedPreset(1.26f), 0.001f)
        assertEquals(1.0f, com.subjump.tablet.data.SettingsStore.normalizeSpeedPreset(Float.NaN), 0.001f)
        assertEquals(1f / 3f, defaults.videoVerticalBias, 0.001f)
        assertEquals(true, defaults.dimInactiveCues)

        val validRule = JSONObject(
            """{"schemaVersion":1,"version":2,"selectors":{"video":["video"]}}"""
        )
        assertTrue(com.subjump.tablet.data.YouTubeRulesManager.isValidRuleSchema(validRule))
        assertFalse(com.subjump.tablet.data.YouTubeRulesManager.isValidRuleSchema(JSONObject("""{"schemaVersion":2,"version":2}""")))
    }
}
