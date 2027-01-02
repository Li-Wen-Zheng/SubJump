package com.subjump.tablet.network

import com.subjump.tablet.data.AiMarkdownTerms
import com.subjump.tablet.model.AiExplainMode
import com.subjump.tablet.model.ApiProvider
import com.subjump.tablet.model.AppSettings
import com.subjump.tablet.model.ExtractedExpression
import com.subjump.tablet.model.SubtitleTranslateEngine
import com.subjump.tablet.model.VocabCategory
import com.subjump.tablet.model.WordLookupResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.FormBody
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

class AiApiClient {
    private val bingCookieStore = ConcurrentHashMap<String, List<Cookie>>()
    private val bingCookieJar = object : CookieJar {
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            val host = url.host
            val existing = bingCookieStore[host].orEmpty().associateBy { it.name }.toMutableMap()
            for (c in cookies) {
                existing[c.name] = c
            }
            bingCookieStore[host] = existing.values.toList()
        }

        override fun loadForRequest(url: HttpUrl): List<Cookie> {
            return bingCookieStore[url.host].orEmpty()
        }
    }

    private val client = SharedHttpClient.newBuilder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .followRedirects(false)
        .build()

    private val bingClient = client.newBuilder()
        .cookieJar(bingCookieJar)
        .followRedirects(true)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val bingTokenMutex = Mutex()
    private var bingSession: BingSessionToken? = null

    private data class BingSessionToken(
        val ig: String,
        val iid: String,
        val key: String,
        val token: String,
        val fetchedAtMs: Long,
        var callCount: Int = 1,
    )

    data class BatchTranslationResult(
        val translations: List<String>,
        val usedEngine: SubtitleTranslateEngine,
        val usedFallback: Boolean,
    )

    suspend fun translateBatchWithFallback(
        texts: List<String>,
        sourceLang: String,
        settings: AppSettings,
    ): BatchTranslationResult {
        val primary = settings.subtitleTranslateEngine
        val primaryResult = runCatching { translateBatch(texts, sourceLang, settings) }
        if (primaryResult.isSuccess) {
            return BatchTranslationResult(primaryResult.getOrThrow(), primary, usedFallback = false)
        }
        val primaryError = primaryResult.exceptionOrNull()!!
        if (!primary.isFreeMachine) throw primaryError

        for (backup in fallbackFreeEnginesFor(primary)) {
            val attempt = runCatching {
                translateBatch(texts, sourceLang, settings.copy(subtitleTranslateEngine = backup))
            }
            if (attempt.isSuccess) {
                return BatchTranslationResult(attempt.getOrThrow(), backup, usedFallback = true)
            }
        }
        throw primaryError
    }

    suspend fun translateBatch(
        texts: List<String>,
        sourceLang: String,
        settings: AppSettings,
    ): List<String> = withContext(Dispatchers.IO) {
        if (texts.isEmpty()) return@withContext emptyList()
        val target = settings.targetLanguage
        when (settings.subtitleTranslateEngine) {
            SubtitleTranslateEngine.LLM_API -> {
                if (settings.hasApiKey) {
                    translateWithLlm(texts, sourceLang, settings)
                } else {
                    translateGoogleFree(texts, sourceLang, target)
                }
            }
            SubtitleTranslateEngine.GOOGLE_FREE -> translateGoogleFree(texts, sourceLang, target)
            SubtitleTranslateEngine.BING_FREE -> translateBingFree(texts, sourceLang, target)
            SubtitleTranslateEngine.VOLC_FREE -> translateVolcFree(texts, sourceLang, target)
            SubtitleTranslateEngine.CAIYUN_FREE -> translateCaiyunFree(texts, sourceLang, target)
            SubtitleTranslateEngine.YANDEX_FREE -> translateYandexFree(texts, sourceLang, target)
        }
    }

    suspend fun testTranslateEngine(settings: AppSettings): String = withContext(Dispatchers.IO) {
        val sample = if (settings.targetLanguage.startsWith("en", ignoreCase = true)) {
            "掌握一门语言需要持续练习。"
        } else {
            "It takes practice to master a language."
        }
        val source = if (settings.targetLanguage.startsWith("en", ignoreCase = true)) "zh" else "en"
        val start = System.currentTimeMillis()
        val translated = translateBatch(listOf(sample), source, settings).firstOrNull().orEmpty().trim()
        val elapsed = System.currentTimeMillis() - start
        if (translated.isEmpty()) {
            throw IOException("${settings.subtitleTranslateEngine.labelZh} 返回内容为空")
        }
        "${settings.subtitleTranslateEngine.shortLabelZh} 可用（${elapsed} ms）：$translated"
    }

    suspend fun analyzeSelection(
        term: String,
        categoryHint: VocabCategory,
        sentence: String,
        settings: AppSettings,
    ): WordLookupResult = withContext(Dispatchers.IO) {
        val cleanTerm = term.trim()
        if (!settings.hasApiKey) {
            val machineSettings = if (settings.subtitleTranslateEngine == SubtitleTranslateEngine.LLM_API) {
                settings.copy(subtitleTranslateEngine = SubtitleTranslateEngine.GOOGLE_FREE)
            } else {
                settings
            }
            val translated = runCatching {
                translateBatch(listOf(cleanTerm), "auto", machineSettings).firstOrNull().orEmpty()
            }.getOrDefault("")
            val sentenceZh = if (sentence.isNotBlank()) {
                runCatching {
                    translateBatch(listOf(sentence), "auto", machineSettings).firstOrNull().orEmpty()
                }.getOrDefault("")
            } else {
                ""
            }
            return@withContext WordLookupResult(
                term = cleanTerm,
                category = categoryHint,
                meaning = translated.ifBlank { "未配置 AI API（在设置中填入 API Key 可获得音标、固定搭配与语境精讲）" },
                contextMeaning = sentenceZh,
                example = sentence,
                usedAi = false,
            )
        }

        val prompt = """
            你是一位精通英语与中文的语言学习助手。请分析以下表达在视频原句中的含义与用法。
            目标语言：${settings.targetLanguage}
            表达："$cleanTerm"
            建议类别：${categoryHint.code}（可选 word / phrase / collocation）
            原句："$sentence"

            请只返回一个 JSON 对象（不要输出 Markdown 以外的多余文字），字段如下：
            {
              "category": "word" 或 "phrase" 或 "collocation",
              "phonetic": "音标（词组可留空或标重音）",
              "partOfSpeech": "词性或类型，如 v. / n. / 短语动词 / 固定搭配",
              "meaning": "简洁准确的中文核心释义",
              "contextMeaning": "结合当前原句的语境解释与用法亮点（1-2句话）",
              "collocations": ["常见固定搭配1 - 中文", "常见固定搭配2 - 中文"],
              "example": "一个地道简短的补充英文例句（附中文）"
            }
        """.trimIndent()

        val raw = callLlmText(prompt, settings)
        parseWordLookupJson(cleanTerm, categoryHint, raw)
    }

    /**
     * Glide-aligned unified sentence breakdown (`explain.v6` word-by-word / `explain.backbone.v1` backbone).
     * Streams tokens via SSE so the first Chinese gloss appears in <1s, matching desktop Glide.
     */
    suspend fun explainSentence(
        sentence: String,
        prevSentence: String? = null,
        nextSentence: String? = null,
        videoTitle: String? = null,
        mode: AiExplainMode = AiExplainMode.WORD_BY_WORD,
        settings: AppSettings,
        onStreamUpdate: ((String) -> Unit)? = null,
    ): String = withContext(Dispatchers.IO) {
        if (!settings.hasApiKey) {
            throw IOException("请先在「设置」中配置 AI API Key，即可解锁逐词拆解与统一精讲。")
        }
        val systemPrompt = when (mode) {
            AiExplainMode.WORD_BY_WORD -> EXPLAIN_SYSTEM_PROMPT
            AiExplainMode.BACKBONE -> BACKBONE_SYSTEM_PROMPT
        }
        val userPrompt = buildExplainUserPrompt(
            sentence = sentence,
            prevSentence = prevSentence,
            nextSentence = nextSentence,
            videoTitle = videoTitle,
        )
        val raw = if (onStreamUpdate != null) {
            streamLlmText(
                prompt = userPrompt,
                settings = settings,
                systemPrompt = systemPrompt,
                maxTokens = 1600,
                onStreamUpdate = onStreamUpdate,
            )
        } else {
            callLlmText(userPrompt, settings, systemPrompt = systemPrompt, maxTokens = 1600)
        }
        AiMarkdownTerms.stripThinkTags(raw)
    }

    /**
     * Glide-aligned inline "问 AI（此处意思）" (`word.v1`) used inside the compact word lookup card.
     * Streams tokens via SSE + suppresses thinking models by default for instant response.
     */
    suspend fun explainWordInContext(
        word: String,
        sentence: String,
        prevSentence: String? = null,
        nextSentence: String? = null,
        videoTitle: String? = null,
        settings: AppSettings,
        onStreamUpdate: ((String) -> Unit)? = null,
    ): String = withContext(Dispatchers.IO) {
        if (!settings.hasApiKey) {
            throw IOException("请先在「设置」中配置 AI API Key，即可解锁 AI 语境精讲。")
        }
        val userPrompt = buildWordUserPrompt(
            word = word,
            sentence = sentence,
            prevSentence = prevSentence,
            nextSentence = nextSentence,
            videoTitle = videoTitle,
        )
        val raw = if (onStreamUpdate != null) {
            streamLlmText(
                prompt = userPrompt,
                settings = settings,
                systemPrompt = WORD_SYSTEM_PROMPT,
                maxTokens = 700,
                onStreamUpdate = onStreamUpdate,
            )
        } else {
            callLlmText(userPrompt, settings, systemPrompt = WORD_SYSTEM_PROMPT, maxTokens = 700)
        }
        AiMarkdownTerms.stripThinkTags(raw)
    }

    suspend fun extractExpressionsFromSentence(
        sentence: String,
        settings: AppSettings,
    ): List<ExtractedExpression> = withContext(Dispatchers.IO) {
        if (!settings.hasApiKey) {
            throw IOException("请先在「设置」中配置 AI API Key，即可一键提取本句词组、固定搭配与核心生词。")
        }
        val prompt = """
            请从下面这句视频字幕中，提取最有学习价值的 3~6 个「词组（phrase）」、「固定搭配（collocation）」和「高频实用单词（word）」。
            优先提取地道词组和固定搭配。目标语言：${settings.targetLanguage}。
            字幕原句："$sentence"

            请只返回一个 JSON 数组（不要输出多余解释），每个元素格式：
            [
              {
                "term": "英文单词/词组/固定搭配原文",
                "category": "collocation" 或 "phrase" 或 "word",
                "phonetic": "音标（词组可为空）",
                "meaning": "简洁中文释义",
                "usageNotes": "用法要点或搭配结构（如 sb + take ... for granted）",
                "example": "简短补充例句"
              }
            ]
        """.trimIndent()

        val raw = callLlmText(prompt, settings)
        parseExtractedExpressionsJson(raw)
    }

    suspend fun testConnection(settings: AppSettings): String = withContext(Dispatchers.IO) {
        if (!settings.hasApiKey) {
            throw IOException("请先填写 API Key")
        }
        val start = System.currentTimeMillis()
        val reply = callLlmText("Reply with exactly: OK", settings, maxTokens = 24, temperature = 0.0)
        val elapsed = System.currentTimeMillis() - start
        "连接成功（${elapsed} ms）：${reply.take(40).trim()}"
    }

    private suspend fun translateGoogleFree(
        texts: List<String>,
        sourceLang: String,
        targetLang: String,
    ): List<String> {
        val chunks = chunkTexts(texts, maxItems = 8, maxChars = 900)
        val out = mutableListOf<String>()
        for ((idx, chunk) in chunks.withIndex()) {
            if (idx > 0) delay(220)
            val result = runCatching {
                if (chunk.size == 1) {
                    listOf(fetchGoogleSingle(chunk[0], sourceLang, targetLang))
                } else {
                    val normalized = chunk.map { it.replace(Regex("\\r?\\n+"), " ").trim() }
                    val merged = fetchGoogleSingle(normalized.joinToString("\n"), sourceLang, targetLang)
                    val lines = merged.split(Regex("\\r?\\n")).map { it.trim() }
                    if (lines.size == chunk.size && lines.indices.all { normalized[it].isEmpty() || lines[it].isNotEmpty() }) {
                        lines
                    } else {
                        fetchGoogleClients5Batch(normalized, sourceLang, targetLang)
                    }
                }
            }.getOrElse { primaryErr ->
                // Automatic resilience fallback to Google clients5 batch endpoint if gtx hits 429
                runCatching {
                    val normalized = chunk.map { it.replace(Regex("\\r?\\n+"), " ").trim() }
                    fetchGoogleClients5Batch(normalized, sourceLang, targetLang)
                }.getOrElse { throw primaryErr }
            }
            out.addAll(result)
        }
        return out
    }

    private fun fetchGoogleClients5Batch(texts: List<String>, source: String, target: String): List<String> {
        val builder = "https://clients5.google.com/translate_a/t".toHttpUrlOrNull()!!
            .newBuilder()
            .addQueryParameter("client", "dict-chrome-ex")
            .addQueryParameter("sl", source.trim().ifEmpty { "auto" })
            .addQueryParameter("tl", target.trim().ifEmpty { "zh-CN" })
        for (t in texts) {
            builder.addQueryParameter("q", t)
        }
        val req = Request.Builder()
            .url(builder.build())
            .header("User-Agent", DESKTOP_CHROME_UA)
            .get()
            .build()
        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IOException("Google 备用节点请求失败（HTTP ${resp.code}）")
            }
            val body = resp.body?.string().orEmpty().trim()
            val arr = JSONArray(body)
            val parsed = List(arr.length()) { i ->
                val el = arr.opt(i)
                when (el) {
                    is String -> el
                    is JSONArray -> el.optString(0)
                    else -> el?.toString().orEmpty()
                }
            }
            if (parsed.size != texts.size) {
                throw IOException("Google 备用节点返回条数不匹配")
            }
            return parsed
        }
    }

    private fun fetchGoogleSingle(text: String, source: String, target: String): String {
        val url = "https://translate.googleapis.com/translate_a/single".toHttpUrlOrNull()!!
            .newBuilder()
            .addQueryParameter("client", "gtx")
            .addQueryParameter("sl", source.trim().ifEmpty { "auto" })
            .addQueryParameter("tl", target.trim().ifEmpty { "zh-CN" })
            .addQueryParameter("dt", "t")
            .addQueryParameter("q", text)
            .build()

        val req = Request.Builder()
            .url(url)
            .header("User-Agent", DESKTOP_CHROME_UA)
            .get()
            .build()

        client.newCall(req).execute().use { resp ->
            if (resp.code in 300..399 || resp.code == 429) {
                throw IOException("Google 翻译触发限流（HTTP ${resp.code}），可在设置中切换免费引擎或 AI API")
            }
            if (!resp.isSuccessful) {
                throw IOException("Google 翻译请求失败（HTTP ${resp.code}）")
            }
            val body = resp.body?.string().orEmpty()
            val root = JSONArray(body)
            val segments = root.optJSONArray(0) ?: return ""
            val sb = StringBuilder()
            for (i in 0 until segments.length()) {
                val seg = segments.optJSONArray(i) ?: continue
                sb.append(seg.optString(0))
            }
            return sb.toString()
        }
    }

    // ---- Microsoft Bing Free Neural/LLM Translator ----

    private suspend fun getBingSession(forceRefresh: Boolean = false): BingSessionToken = bingTokenMutex.withLock {
        val existing = bingSession
        val now = System.currentTimeMillis()
        if (!forceRefresh && existing != null && (now - existing.fetchedAtMs) < 7 * 60_000L) {
            return@withLock existing
        }
        val req = Request.Builder()
            .url("https://www.bing.com/translator")
            .header("User-Agent", DESKTOP_CHROME_UA)
            .header("Accept-Language", "en-US,en;q=0.9")
            .get()
            .build()
        bingClient.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                throw IOException("必应翻译初始化失败（HTTP ${resp.code}）")
            }
            val html = resp.body?.string().orEmpty()
            val ig = BING_IG_RE.find(html)?.groupValues?.getOrNull(1).orEmpty()
            val iid = BING_IID_RE.find(html)?.groupValues?.getOrNull(1).orEmpty().ifBlank { "translator.5028" }
            val abuse = BING_ABUSE_RE.find(html)
            val key = abuse?.groupValues?.getOrNull(1).orEmpty()
            val token = abuse?.groupValues?.getOrNull(2).orEmpty()
            if (ig.isBlank() || key.isBlank() || token.isBlank()) {
                throw IOException("必应翻译令牌解析失败，请切换其他免费引擎")
            }
            BingSessionToken(ig, iid, key, token, now).also { bingSession = it }
        }
    }

    private suspend fun translateBingFree(
        texts: List<String>,
        sourceLang: String,
        targetLang: String,
    ): List<String> {
        val from = mapBingLang(sourceLang, isSource = true)
        val to = mapBingLang(targetLang, isSource = false)
        val chunks = chunkTexts(texts, maxItems = 8, maxChars = 850)
        val out = mutableListOf<String>()
        for ((idx, chunk) in chunks.withIndex()) {
            if (idx > 0) delay(200)
            val normalized = chunk.map { it.replace(Regex("\\r?\\n+"), " ").trim() }
            val merged = fetchBingText(normalized.joinToString("\n"), from, to)
            if (chunk.size == 1) {
                out.add(merged.trim())
            } else {
                val lines = merged.split(Regex("\\r?\\n")).map { it.trim() }
                if (lines.size == chunk.size && lines.indices.all { normalized[it].isEmpty() || lines[it].isNotEmpty() }) {
                    out.addAll(lines)
                } else {
                    for ((j, item) in normalized.withIndex()) {
                        if (j > 0) delay(150)
                        out.add(fetchBingText(item, from, to).trim())
                    }
                }
            }
        }
        return out
    }

    private suspend fun fetchBingText(text: String, from: String, to: String): String {
        var retried = false
        while (true) {
            val sess = getBingSession(forceRefresh = retried)
            val seq = sess.callCount++
            val url = "https://www.bing.com/ttranslatev3?isVertical=1&IG=${sess.ig}&IID=${sess.iid}.$seq"
            val form = FormBody.Builder()
                .add("fromLang", from)
                .add("text", text)
                .add("to", to)
                .add("token", sess.token)
                .add("key", sess.key)
                .add("tryFetchingGenderDebiasedTranslations", "true")
                .build()
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", DESKTOP_CHROME_UA)
                .header("Referer", "https://www.bing.com/translator")
                .header("Origin", "https://www.bing.com")
                .post(form)
                .build()
            bingClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if ((resp.code == 401 || resp.code == 403 || raw.contains("statusCode\":205")) && !retried) {
                    retried = true
                    bingTokenMutex.withLock { bingSession = null }
                    continue
                }
                if (!resp.isSuccessful) {
                    throw IOException("必应翻译请求失败（HTTP ${resp.code}）")
                }
                val trimmed = raw.trim()
                val rootObj = when {
                    trimmed.startsWith("[") -> JSONArray(trimmed).optJSONObject(0)
                    trimmed.startsWith("{") -> JSONObject(trimmed)
                    else -> null
                } ?: throw IOException("必应翻译返回格式异常")
                if (rootObj.has("statusCode") && !rootObj.has("translations")) {
                    if (!retried) {
                        retried = true
                        bingTokenMutex.withLock { bingSession = null }
                        continue
                    }
                    throw IOException("必应翻译触发校验限制，请切换其他免费引擎")
                }
                return rootObj.optJSONArray("translations")
                    ?.optJSONObject(0)
                    ?.optString("text")
                    .orEmpty()
            }
        }
    }

    // ---- ByteDance Volcengine Free Translator ----

    private suspend fun translateVolcFree(
        texts: List<String>,
        sourceLang: String,
        targetLang: String,
    ): List<String> {
        val from = mapVolcLang(sourceLang, isSource = true)
        val to = mapVolcLang(targetLang, isSource = false)
        val chunks = chunkTexts(texts, maxItems = 8, maxChars = 900)
        val out = mutableListOf<String>()
        for ((idx, chunk) in chunks.withIndex()) {
            if (idx > 0) delay(160)
            val normalized = chunk.map { it.replace(Regex("\\r?\\n+"), " ").trim() }
            val merged = fetchVolcSingle(normalized.joinToString("\n"), from, to)
            if (chunk.size == 1) {
                out.add(merged.trim())
            } else {
                val lines = merged.split(Regex("\\r?\\n")).map { it.trim() }
                if (lines.size == chunk.size && lines.indices.all { normalized[it].isEmpty() || lines[it].isNotEmpty() }) {
                    out.addAll(lines)
                } else {
                    for ((j, item) in normalized.withIndex()) {
                        if (j > 0) delay(120)
                        out.add(fetchVolcSingle(item, from, to).trim())
                    }
                }
            }
        }
        return out
    }

    private fun fetchVolcSingle(text: String, from: String, to: String): String {
        val payload = JSONObject().apply {
            if (from != "detect") put("source_language", from)
            put("target_language", to)
            put("text", text)
        }
        val req = Request.Builder()
            .url("https://translate.volcengine.com/crx/translate/v1")
            .header("User-Agent", DESKTOP_CHROME_UA)
            .header("Content-Type", "application/json")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IOException("火山翻译请求失败（HTTP ${resp.code}）")
            }
            val root = JSONObject(raw)
            val baseResp = root.optJSONObject("base_resp")
            if (baseResp != null && baseResp.optInt("status_code", 0) != 0) {
                throw IOException("火山翻译报错：${baseResp.optString("status_message", "未知错误")}")
            }
            return root.optString("translation")
        }
    }

    // ---- Caiyun Xiaoyi Free Batch Translator ----

    private suspend fun translateCaiyunFree(
        texts: List<String>,
        sourceLang: String,
        targetLang: String,
    ): List<String> {
        val transType = mapCaiyunTransType(sourceLang, targetLang)
        val chunks = chunkTexts(texts, maxItems = 10, maxChars = 1100)
        val out = mutableListOf<String>()
        for ((idx, chunk) in chunks.withIndex()) {
            if (idx > 0) delay(180)
            val normalized = chunk.map { it.replace(Regex("\\r?\\n+"), " ").trim() }
            val payload = JSONObject().apply {
                put("source", JSONArray(normalized))
                put("trans_type", transType)
                put("request_id", "subjump")
                put("detect", true)
            }
            val req = Request.Builder()
                .url("https://api.interpreter.caiyunai.com/v1/translator")
                .header("User-Agent", DESKTOP_CHROME_UA)
                .header("x-authorization", "token 3975l6lr5pcbvidl6jl2")
                .header("Content-Type", "application/json")
                .post(payload.toString().toRequestBody(jsonMediaType))
                .build()
            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IOException("彩云小译请求失败（HTTP ${resp.code}）")
                }
                val root = JSONObject(raw)
                val arr = root.optJSONArray("target")
                    ?: throw IOException("彩云小译返回为空（不支持该语种或已限流）")
                for (i in 0 until normalized.size) {
                    out.add(arr.optString(i).trim())
                }
            }
        }
        return out
    }

    // ---- Yandex Browser Free Batch Translator ----

    private suspend fun translateYandexFree(
        texts: List<String>,
        sourceLang: String,
        targetLang: String,
    ): List<String> {
        val langPair = mapYandexLangPair(sourceLang, targetLang)
        val chunks = chunkTexts(texts, maxItems = 8, maxChars = 850)
        val out = mutableListOf<String>()
        for ((idx, chunk) in chunks.withIndex()) {
            if (idx > 0) delay(180)
            val normalized = chunk.map { it.replace(Regex("\\r?\\n+"), " ").trim() }
            val urlBuilder = "https://browser.translate.yandex.net/api/v1/tr.json/translate".toHttpUrlOrNull()!!
                .newBuilder()
                .addQueryParameter("srv", "browser_video_translation")
                .addQueryParameter("lang", langPair)
            for (line in normalized) {
                urlBuilder.addQueryParameter("text", line)
            }
            val req = Request.Builder()
                .url(urlBuilder.build())
                .header("User-Agent", DESKTOP_CHROME_UA)
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (!resp.isSuccessful) {
                    throw IOException("Yandex 翻译请求失败（HTTP ${resp.code}）")
                }
                val root = JSONObject(raw)
                val arr = root.optJSONArray("text")
                    ?: throw IOException("Yandex 翻译返回格式异常")
                for (i in 0 until normalized.size) {
                    out.add(arr.optString(i).trim())
                }
            }
        }
        return out
    }

    private fun translateWithLlm(
        texts: List<String>,
        sourceLang: String,
        settings: AppSettings,
    ): List<String> {
        val inputJson = JSONArray(texts).toString()
        val prompt = """
            Translate each subtitle line from "$sourceLang" into natural "${settings.targetLanguage}".
            Return ONLY a JSON array of strings with the EXACT SAME length (${texts.size}) and order as the input.
            Input JSON array:
            $inputJson
        """.trimIndent()
        val raw = callLlmText(prompt, settings)
        val parsed = parseJsonStringArray(raw)
        if (parsed.size != texts.size) {
            throw IOException("AI 返回译文条数不匹配（预期 ${texts.size}，实际 ${parsed.size}）")
        }
        return parsed
    }

    private fun callLlmText(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String = DEFAULT_JSON_SYSTEM_PROMPT,
        maxTokens: Int = 2048,
        temperature: Double = 0.2,
    ): String {
        val key = settings.apiKey.trim()
        if (key.isEmpty()) throw IOException("未配置 API Key")
        return when (settings.apiProvider) {
            ApiProvider.OPENAI_COMPAT -> callOpenAiCompatible(prompt, settings, systemPrompt, maxTokens, temperature)
            ApiProvider.GEMINI -> callGeminiNative(prompt, settings, systemPrompt, maxTokens, temperature)
        }
    }

    private fun streamLlmText(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        maxTokens: Int,
        onStreamUpdate: (String) -> Unit,
    ): String {
        val key = settings.apiKey.trim()
        if (key.isEmpty()) throw IOException("未配置 API Key")
        return when (settings.apiProvider) {
            ApiProvider.OPENAI_COMPAT -> streamOpenAiCompatible(prompt, settings, systemPrompt, maxTokens, onStreamUpdate)
            ApiProvider.GEMINI -> streamGeminiNative(prompt, settings, systemPrompt, maxTokens, onStreamUpdate)
        }
    }

    private fun buildOpenAiPayload(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        stream: Boolean,
        maxTokens: Int,
        temperature: Double,
    ): JSONObject {
        val model = settings.apiModel.trim().ifEmpty { "gpt-4o-mini" }
        return JSONObject().apply {
            put("model", model)
            put("temperature", temperature)
            put("max_tokens", maxTokens)
            if (stream) put("stream", true)
            applyOpenAiThinkingSuppression(this, model, settings.apiBaseUrl, settings.aiThinkingEnabled)
            put(
                "messages",
                JSONArray().apply {
                    put(JSONObject().apply {
                        put("role", "system")
                        put("content", systemPrompt)
                    })
                    put(JSONObject().apply {
                        put("role", "user")
                        put("content", prompt)
                    })
                }
            )
        }
    }

    private fun callOpenAiCompatible(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        maxTokens: Int = 2048,
        temperature: Double = 0.2,
    ): String {
        val payloadStr = buildOpenAiPayload(prompt, settings, systemPrompt, stream = false, maxTokens = maxTokens, temperature = temperature).toString()
        val endpoints = candidateOpenAiEndpoints(settings.apiBaseUrl)
        var lastError: IOException? = null

        for (endpoint in endpoints) {
            val req = Request.Builder()
                .url(endpoint)
                .header("Authorization", "Bearer ${settings.apiKey.trim()}")
                .header("Content-Type", "application/json")
                .post(payloadStr.toRequestBody(jsonMediaType))
                .build()

            client.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (resp.code == 404 && endpoints.size > 1) {
                    lastError = IOException("API 返回 HTTP 404：${raw.take(180)}")
                    return@use
                }
                if (!resp.isSuccessful) {
                    throw IOException("API 返回 HTTP ${resp.code}：${raw.take(180)}")
                }
                val root = JSONObject(raw)
                val choices = root.optJSONArray("choices")
                val content = choices?.optJSONObject(0)?.optJSONObject("message")?.optString("content").orEmpty()
                if (content.isBlank()) throw IOException("API 返回内容为空")
                return content.trim()
            }
        }
        throw lastError ?: IOException("没有可用的接口地址")
    }

    private fun streamOpenAiCompatible(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        maxTokens: Int,
        onStreamUpdate: (String) -> Unit,
    ): String {
        val payloadStr = buildOpenAiPayload(prompt, settings, systemPrompt, stream = true, maxTokens = maxTokens, temperature = 0.25).toString()
        val endpoints = candidateOpenAiEndpoints(settings.apiBaseUrl)
        var lastError: IOException? = null

        for (endpoint in endpoints) {
            val req = Request.Builder()
                .url(endpoint)
                .header("Authorization", "Bearer ${settings.apiKey.trim()}")
                .header("Content-Type", "application/json")
                .header("Accept", "text/event-stream, application/json")
                .post(payloadStr.toRequestBody(jsonMediaType))
                .build()

            client.newCall(req).execute().use { resp ->
                if (resp.code == 404 && endpoints.size > 1) {
                    val raw = resp.body?.string().orEmpty()
                    lastError = IOException("API 返回 HTTP 404：${raw.take(180)}")
                    return@use
                }
                if (!resp.isSuccessful) {
                    val raw = resp.body?.string().orEmpty()
                    throw IOException("API 返回 HTTP ${resp.code}：${raw.take(180)}")
                }
                val contentType = resp.header("Content-Type").orEmpty().lowercase()
                val body = resp.body ?: throw IOException("API 返回响应体为空")

                // Graceful fallback if a relay ignored `stream: true` and returned plain JSON
                if (contentType.contains("application/json") && !contentType.contains("event-stream")) {
                    val raw = body.string()
                    val content = JSONObject(raw)
                        .optJSONArray("choices")
                        ?.optJSONObject(0)
                        ?.optJSONObject("message")
                        ?.optString("content")
                        .orEmpty()
                        .trim()
                    if (content.isBlank()) throw IOException("API 返回内容为空")
                    val visible = stripStreamingThinkTags(content)
                    if (visible.isNotEmpty()) onStreamUpdate(visible)
                    return content
                }

                val sb = StringBuilder(512)
                var lastEmitAt = 0L
                val source = body.source()
                while (true) {
                    val line = source.readUtf8Line() ?: break
                    val trimmed = line.trim()
                    if (!trimmed.startsWith("data:")) continue
                    val data = trimmed.removePrefix("data:").trim()
                    if (data.isEmpty() || data == "[DONE]") {
                        if (data == "[DONE]") break
                        continue
                    }
                    val deltaText = runCatching {
                        val obj = JSONObject(data)
                        val choice = obj.optJSONArray("choices")?.optJSONObject(0)
                        val delta = choice?.optJSONObject("delta")
                        val chunk = delta?.optString("content").orEmpty()
                        if (chunk.isNotEmpty() && chunk != "null") chunk else ""
                    }.getOrDefault("")
                    if (deltaText.isNotEmpty()) {
                        sb.append(deltaText)
                        val now = System.currentTimeMillis()
                        if (now - lastEmitAt >= 36L) {
                            val visible = stripStreamingThinkTags(sb.toString())
                            if (visible.isNotEmpty()) {
                                onStreamUpdate(visible)
                                lastEmitAt = now
                            }
                        }
                    }
                }
                val finalRaw = sb.toString().trim()
                if (finalRaw.isBlank()) throw IOException("API 流式返回内容为空")
                val finalVisible = stripStreamingThinkTags(finalRaw)
                if (finalVisible.isNotEmpty()) onStreamUpdate(finalVisible)
                return finalRaw
            }
        }
        throw lastError ?: IOException("没有可用的接口地址")
    }

    private fun buildGeminiPayload(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        maxTokens: Int,
        temperature: Double,
    ): JSONObject {
        val model = settings.apiModel.trim().ifEmpty { "gemini-2.5-flash" }
        val genConfig = JSONObject().apply {
            put("temperature", temperature)
            put("maxOutputTokens", maxTokens)
            applyGeminiThinkingSuppression(this, model, settings.aiThinkingEnabled)
        }
        return JSONObject().apply {
            if (systemPrompt.isNotBlank()) {
                put(
                    "systemInstruction",
                    JSONObject().put(
                        "parts",
                        JSONArray().put(JSONObject().put("text", systemPrompt))
                    )
                )
            }
            put(
                "contents",
                JSONArray().put(
                    JSONObject().put(
                        "parts",
                        JSONArray().put(JSONObject().put("text", prompt))
                    )
                )
            )
            put("generationConfig", genConfig)
        }
    }

    private fun callGeminiNative(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        maxTokens: Int = 2048,
        temperature: Double = 0.2,
    ): String {
        val base = settings.apiBaseUrl.trim().trimEnd('/')
            .ifEmpty { "https://generativelanguage.googleapis.com/v1beta" }
        val model = settings.apiModel.trim().ifEmpty { "gemini-2.5-flash" }
        val endpoint = "$base/models/$model:generateContent?key=${settings.apiKey.trim()}"
        val payload = buildGeminiPayload(prompt, settings, systemPrompt, maxTokens, temperature)

        val req = Request.Builder()
            .url(endpoint)
            .header("Content-Type", "application/json")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IOException("Gemini API 返回 HTTP ${resp.code}：${raw.take(180)}")
            }
            val text = extractGeminiVisibleText(JSONObject(raw))
            if (text.isBlank()) throw IOException("Gemini API 返回内容为空")
            return text.trim()
        }
    }

    private fun streamGeminiNative(
        prompt: String,
        settings: AppSettings,
        systemPrompt: String,
        maxTokens: Int,
        onStreamUpdate: (String) -> Unit,
    ): String {
        val base = settings.apiBaseUrl.trim().trimEnd('/')
            .ifEmpty { "https://generativelanguage.googleapis.com/v1beta" }
        val model = settings.apiModel.trim().ifEmpty { "gemini-2.5-flash" }
        val endpoint = "$base/models/$model:streamGenerateContent?alt=sse&key=${settings.apiKey.trim()}"
        val payload = buildGeminiPayload(prompt, settings, systemPrompt, maxTokens, temperature = 0.25)

        val req = Request.Builder()
            .url(endpoint)
            .header("Content-Type", "application/json")
            .header("Accept", "text/event-stream, application/json")
            .post(payload.toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(req).execute().use { resp ->
            if (!resp.isSuccessful) {
                val raw = resp.body?.string().orEmpty()
                throw IOException("Gemini API 返回 HTTP ${resp.code}：${raw.take(180)}")
            }
            val body = resp.body ?: throw IOException("Gemini API 返回响应体为空")
            val sb = StringBuilder(512)
            var lastEmitAt = 0L
            val source = body.source()
            while (true) {
                val line = source.readUtf8Line() ?: break
                val trimmed = line.trim()
                if (!trimmed.startsWith("data:")) continue
                val data = trimmed.removePrefix("data:").trim()
                if (data.isEmpty() || data == "[DONE]") continue
                val chunk = runCatching { extractGeminiVisibleText(JSONObject(data)) }.getOrDefault("")
                if (chunk.isNotEmpty()) {
                    sb.append(chunk)
                    val now = System.currentTimeMillis()
                    if (now - lastEmitAt >= 36L) {
                        val visible = stripStreamingThinkTags(sb.toString())
                        if (visible.isNotEmpty()) {
                            onStreamUpdate(visible)
                            lastEmitAt = now
                        }
                    }
                }
            }
            val finalRaw = sb.toString().trim()
            if (finalRaw.isBlank()) throw IOException("Gemini API 流式返回内容为空")
            val finalVisible = stripStreamingThinkTags(finalRaw)
            if (finalVisible.isNotEmpty()) onStreamUpdate(finalVisible)
            return finalRaw
        }
    }

    private fun extractGeminiVisibleText(root: JSONObject): String {
        val parts = root.optJSONArray("candidates")
            ?.optJSONObject(0)
            ?.optJSONObject("content")
            ?.optJSONArray("parts")
            ?: return ""
        val sb = StringBuilder()
        for (i in 0 until parts.length()) {
            val part = parts.optJSONObject(i) ?: continue
            if (part.optBoolean("thought", false)) continue
            val t = part.optString("text")
            if (t.isNotEmpty()) sb.append(t)
        }
        return sb.toString()
    }

    companion object {
        private const val DESKTOP_CHROME_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        private val BING_IG_RE = Regex("""IG:"([^"]+)"""")
        private val BING_IID_RE = Regex("""data-iid="([^"]+)"""")
        private val BING_ABUSE_RE = Regex("""params_AbusePreventionHelper\s*=\s*\[(\d+),"([^"]+)"""")
        private val UNCLOSED_THINK_RE = Regex("<think>[\\s\\S]*$", RegexOption.IGNORE_CASE)

        internal fun candidateOpenAiEndpoints(rawBaseUrl: String): List<String> {
            val base = rawBaseUrl.trim().trimEnd('/').ifEmpty { "https://api.openai.com/v1" }
            return when {
                base.endsWith("/chat/completions") -> listOf(base)
                base.endsWith("/v1") -> listOf("$base/chat/completions")
                else -> listOf("$base/chat/completions", "$base/v1/chat/completions")
            }
        }

        /**
         * Mirrors desktop Glide's vendor-exact thinking suppression so hybrid reasoning models
         * respond immediately instead of burning 5–15 seconds on hidden reasoning tokens.
         */
        internal fun applyOpenAiThinkingSuppression(
            body: JSONObject,
            modelName: String,
            baseUrl: String,
            thinkingEnabled: Boolean,
        ) {
            if (thinkingEnabled) return
            val m = modelName.trim().lowercase()
            val u = baseUrl.trim().lowercase()
            when {
                m.contains("deepseek") || u.contains("deepseek") ||
                    m.contains("glm-4.5") || m.contains("glm-4.6") ||
                    m.contains("doubao-seed") || m.contains("seed-1") -> {
                    body.put("thinking", JSONObject().put("type", "disabled"))
                }
                m.contains("qwen3") -> {
                    body.put("enable_thinking", false)
                }
                m.contains("hy4-preview") || Regex("(^|/)hy3").containsMatchIn(m) ||
                    m.contains("gemini-2.5") || m.contains("gemini-3") -> {
                    body.put("reasoning_effort", "none")
                }
                m.contains("hy4") -> {
                    body.put("reasoning_effort", "no_think")
                }
            }
        }

        internal fun applyGeminiThinkingSuppression(
            genConfig: JSONObject,
            modelName: String,
            thinkingEnabled: Boolean,
        ) {
            if (thinkingEnabled) return
            val m = modelName.trim().lowercase()
            if (m.contains("gemini-2.5") || m.contains("gemini-3")) {
                genConfig.put("thinkingConfig", JSONObject().put("thinkingBudget", 0))
            }
        }

        internal fun stripStreamingThinkTags(raw: String): String {
            val closedStripped = AiMarkdownTerms.stripThinkTags(raw)
            return UNCLOSED_THINK_RE.replace(closedStripped, "").trimStart()
        }

        internal fun mapBingLang(raw: String, isSource: Boolean): String {
            val clean = raw.trim().lowercase()
            if (clean.isEmpty() || clean == "auto") return if (isSource) "auto-detect" else "zh-Hans"
            return when {
                clean == "zh-tw" || clean == "zh-hk" || clean == "zh-hant" -> "zh-Hant"
                clean.startsWith("zh") -> "zh-Hans"
                clean.startsWith("en") -> "en"
                clean.startsWith("ja") -> "ja"
                clean.startsWith("ko") -> "ko"
                clean.startsWith("fr") -> "fr"
                clean.startsWith("de") -> "de"
                clean.startsWith("es") -> "es"
                else -> clean.substringBefore('-')
            }
        }

        internal fun mapVolcLang(raw: String, isSource: Boolean): String {
            val clean = raw.trim().lowercase()
            if (clean.isEmpty() || clean == "auto") return if (isSource) "detect" else "zh"
            return when {
                clean == "zh-tw" || clean == "zh-hk" || clean == "zh-hant" -> "zh-Hant"
                clean.startsWith("zh") -> "zh"
                else -> clean.substringBefore('-')
            }
        }

        internal fun mapCaiyunTransType(source: String, target: String): String {
            val tBase = target.trim().lowercase().substringBefore('-').let {
                if (it == "zh" || it == "en" || it == "ja") it else "zh"
            }
            val sClean = source.trim().lowercase().substringBefore('-')
            val sBase = when {
                sClean.isEmpty() || sClean == "auto" -> "auto"
                sClean == "en" || sClean == "zh" || sClean == "ja" -> sClean
                else -> "auto"
            }
            return if (sBase == tBase) "auto2$tBase" else "${sBase}2$tBase"
        }

        internal fun mapYandexLangPair(source: String, target: String): String {
            val tBase = target.trim().lowercase().substringBefore('-').ifEmpty { "zh" }
            val sClean = source.trim().lowercase().substringBefore('-')
            return if (sClean.isEmpty() || sClean == "auto" || sClean == tBase) {
                tBase
            } else {
                "$sClean-$tBase"
            }
        }

        private const val DEFAULT_JSON_SYSTEM_PROMPT =
            "You are a concise, accurate bilingual language learning assistant. Follow JSON format instructions strictly."

        val EXPLAIN_SYSTEM_PROMPT = """
            你是英语精读老师。严格按以下 Markdown 输出，从 **翻译** 开始，不复述原文，无客套或额外例句，全用中文讲解（英文仅用于词句与搭配）：

            **翻译**
            > 通顺中文翻译，不加解释

            ## 1. 结构分析
            1–2 句概括语法结构（以"这是一个……"开头）。

            ## 2. 分句逐层拆解（含逐词/短语解析）
            - **片段（从左到右，多句先分句）**
              - **词/短语/搭配**：词性或类型，"中文释义"，简明说明

            ## 3. 整体结构
            > 斜杠分隔的结构，如：and / meant / it

            规则：
            - 固定搭配与常用表达融入第 2 节，写原型，变形括号注原文（如 **take ... for granted**（原文：took ...））。
            - 长短语内含核心词组/搭配时再缩进单列，去外围无关介词冠词（如 **dark cloud**（原文：dark clouds））。
            - 极短直接逐词拆，不漏功能词，讲解精炼。
        """.trimIndent()

        val BACKBONE_SYSTEM_PROMPT = """
            你是面向中文母语学习者的英语语法老师。用户会给你一个英文句子（可能是长难句），你只做一件事：先把**主干**摘出来，再说清从句与修饰成分挂在哪里。

            必须严格按下面的 Markdown 结构输出，不要开场白、不要结尾总结、不要整句翻译：

            **主干**
            > 主语 + 谓语 + 宾语 / 表语（用原文里的英文词，词后用括号给中文意思）

            **从句与修饰**
            - 从句或修饰成分：它修饰谁、起什么作用（定语从句 / 状语从句 / 同位语 / 插入语 / 补语…）
            - 有嵌套就按层级缩进，一层一层写；简单句只有一条时也要写

            **一句话**
            > 用一句中文说清这句话的骨架和主要修饰关系

            补充要求：
            - 原文已经显示在面板顶部，不要复述原文，也不要逐词翻译。
            - 主干里的词必须来自原句，不要换成同义词。
            - 原句有省略（如承前省略主语、祈使句）时，主干里如实标注省略了什么。
            - 全部用中文讲解，英文只出现在被拆解的句子成分里。
        """.trimIndent()

        val WORD_SYSTEM_PROMPT = """
            你是一位面向中文母语学习者的英语精读老师。用户会给你一个英文单词（或短语）以及它所在的句子。

            你必须严格按下面的 Markdown 结构输出，不要有任何开场白或结尾总结：

            **词**
            > 用户选中的这个词（原样）

            **在此处的意思**
            > 结合上下文，这个词在这句话里最准确的中文意思（一句话说清，不要罗列词典所有义项）

            **词性与用法**
            - 词性 + 在这里充当什么成分
            - 为什么是这个意思（语境依据，例如搭配、前后文）
            - 常见搭配 1–2 个

            **整句翻译**
            > 把含有这个词的整句翻译成通顺的中文

            补充要求：
            - 全部用中文讲解，英文只出现在被解释的词和例句里。
            - 如果这个词在句中不是它的常见义，要点明这一点。
            - 不要展开讲整句的语法结构，那是"逐词拆解"模板的事。
        """.trimIndent()

        internal fun buildExplainUserPrompt(
            sentence: String,
            prevSentence: String? = null,
            nextSentence: String? = null,
            videoTitle: String? = null,
        ): String {
            val titlePart = videoTitle?.trim()?.takeIf { it.isNotEmpty() }?.let { "（出自《$it》）" }.orEmpty()
            return buildList {
                add("原文$titlePart：")
                add(sentence.trim())
                prevSentence?.trim()?.takeIf { it.isNotEmpty() }?.let { add("前一句：$it") }
                nextSentence?.trim()?.takeIf { it.isNotEmpty() }?.let { add("后一句：$it") }
            }.joinToString("\n")
        }

        internal fun buildWordUserPrompt(
            word: String,
            sentence: String,
            prevSentence: String? = null,
            nextSentence: String? = null,
            videoTitle: String? = null,
        ): String {
            val titlePart = videoTitle?.trim()?.takeIf { it.isNotEmpty() }?.let { "（出自《$it》）" }.orEmpty()
            return buildList {
                add("词：${word.trim()}")
                add("所在句$titlePart：${sentence.trim().ifEmpty { word.trim() }}")
                prevSentence?.trim()?.takeIf { it.isNotEmpty() }?.let { add("前一句：$it") }
                nextSentence?.trim()?.takeIf { it.isNotEmpty() }?.let { add("后一句：$it") }
            }.joinToString("\n")
        }

        fun stripCodeFence(raw: String): String {
            return raw.trim()
                .replace(Regex("^```(?:json)?\\s*", RegexOption.IGNORE_CASE), "")
                .replace(Regex("```\\s*$"), "")
                .trim()
        }

        fun parseJsonStringArray(raw: String): List<String> {
            val cleaned = stripCodeFence(raw)
            val jsonText = if (cleaned.startsWith("[")) {
                cleaned
            } else {
                val start = cleaned.indexOf('[')
                val end = cleaned.lastIndexOf(']')
                if (start >= 0 && end > start) cleaned.substring(start, end + 1)
                else throw IOException("无法解析 AI 返回的 JSON 数组")
            }
            val arr = JSONArray(jsonText)
            return List(arr.length()) { i -> arr.optString(i) }
        }

        fun parseWordLookupJson(
            term: String,
            fallbackCategory: VocabCategory,
            raw: String,
        ): WordLookupResult {
            val cleaned = stripCodeFence(raw)
            val start = cleaned.indexOf('{')
            val end = cleaned.lastIndexOf('}')
            if (start < 0 || end <= start) {
                return WordLookupResult(
                    term = term,
                    category = fallbackCategory,
                    meaning = cleaned.take(240),
                    usedAi = true,
                )
            }
            val obj = JSONObject(cleaned.substring(start, end + 1))
            val colArr = obj.optJSONArray("collocations")
            val collocations = buildList {
                if (colArr != null) {
                    for (i in 0 until colArr.length()) {
                        val s = colArr.optString(i).trim()
                        if (s.isNotEmpty()) add(s)
                    }
                }
            }
            return WordLookupResult(
                term = term,
                category = VocabCategory.fromCode(obj.optString("category", fallbackCategory.code)),
                phonetic = obj.optString("phonetic"),
                partOfSpeech = obj.optString("partOfSpeech"),
                meaning = obj.optString("meaning").ifBlank { cleaned.take(200) },
                contextMeaning = obj.optString("contextMeaning"),
                collocations = collocations,
                example = obj.optString("example"),
                usedAi = true,
            )
        }

        fun parseExtractedExpressionsJson(raw: String): List<ExtractedExpression> {
            val cleaned = stripCodeFence(raw)
            val start = cleaned.indexOf('[')
            val end = cleaned.lastIndexOf(']')
            if (start < 0 || end <= start) {
                throw IOException("AI 返回的词组列表不是有效 JSON 数组")
            }
            val arr = JSONArray(cleaned.substring(start, end + 1))
            val out = mutableListOf<ExtractedExpression>()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val term = obj.optString("term").trim()
                val meaning = obj.optString("meaning").trim()
                if (term.isEmpty() || meaning.isEmpty()) continue
                out.add(
                    ExtractedExpression(
                        term = term,
                        category = VocabCategory.fromCode(obj.optString("category")),
                        phonetic = obj.optString("phonetic"),
                        meaning = meaning,
                        usageNotes = obj.optString("usageNotes"),
                        example = obj.optString("example"),
                    )
                )
            }
            return out
        }

        internal fun fallbackFreeEnginesFor(primary: SubtitleTranslateEngine): List<SubtitleTranslateEngine> {
            if (!primary.isFreeMachine) return emptyList()
            val preferred = listOf(
                SubtitleTranslateEngine.GOOGLE_FREE,
                SubtitleTranslateEngine.BING_FREE,
                SubtitleTranslateEngine.VOLC_FREE,
                SubtitleTranslateEngine.YANDEX_FREE,
                SubtitleTranslateEngine.CAIYUN_FREE,
            )
            return preferred.filter { it != primary }
        }

        internal fun chunkTexts(
            texts: List<String>,
            maxItems: Int,
            maxChars: Int,
        ): List<List<String>> {
            val chunks = mutableListOf<List<String>>()
            var current = mutableListOf<String>()
            var chars = 0
            for (text in texts) {
                val len = text.length
                val nextChars = chars + (if (current.isNotEmpty()) 1 else 0) + len
                if (current.isNotEmpty() && (current.size >= maxItems || nextChars > maxChars)) {
                    chunks.add(current)
                    current = mutableListOf()
                    chars = 0
                }
                current.add(text)
                chars += (if (current.size > 1) 1 else 0) + len
            }
            if (current.isNotEmpty()) chunks.add(current)
            return chunks
        }
    }
}
