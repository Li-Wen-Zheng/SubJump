package com.subjump.tablet.data

/**
 * Pure Kotlin port of Glide's `src/core/ai/terms.ts` list-item term & concise-gloss parser.
 * Parses AI Markdown bullets like:
 *   - **take ... for granted**：动词短语，"认为……理所当然"，表示……
 *   - **ephemeral**：形容词，"短暂的"
 * so users can one-tap lookup or add any broken-down word/phrase/collocation directly to review.
 */
data class ParsedAiTerm(
    val term: String,
    val gloss: String,
)

object AiMarkdownTerms {
    private val CJK_RE = Regex("[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]")
    private val HAS_LATIN_RE = Regex("[A-Za-z]")
    private val WHITESPACE_RE = Regex("\\s+")
    private val THINK_TAG_RE = Regex("<think>[\\s\\S]*?</think>", RegexOption.IGNORE_CASE)
    private val PAREN_CJK_RE = Regex("\\s*[（(][^()（）]*[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff][^()（）]*[）)]")
    private val OUTER_QUOTES_RE = Regex("^[\\s\"'`“”‘’「」『』《》]+|[\\s\"'`“”‘’「」『』《》]+$")
    private val LEADING_BULLET_RE = Regex("^[•·\\-*]+\\s*")
    private val MARKDOWN_MARKS_RE = Regex("[`*_~]")
    private val TRAILING_PUNCT_RE = Regex("[,;:：；，]+$")
    private val GRAMMAR_ABBR_ONLY = Regex(
        "^(?:n|v|vt|vi|adj|adv|prep|conj|pron|det|aux|art|num|int|s|o|c|svo|svc|svoo|svoc|vp|np|pp)\\.?$",
        RegexOption.IGNORE_CASE,
    )
    private val WORD_TOKEN_RE = Regex("[A-Za-z][A-Za-z'’.-]*")
    private val QUOTE_GLOSS_RE = Regex("[\"“「『]([^\"”」』]{1,42})[\"”」』]")
    private val POS_PREFIX_RE = Regex(
        "^(?:(?:不及物|及物)?动词短语|名词短语|形容词短语|副词短语|介词短语|固定搭配|常用表达|习语|动词|名词|形容词|副词|介词|连词|代词|冠词|助动词|情态动词|数词|感叹词|限定词|短语)\\s*[，,、：:]\\s*"
    )
    private val ROLE_PREFIX_RE = Regex("^作[^，,。；;]{1,10}\\s*[，,]\\s*")
    private val SHORT_PAREN_RE = Regex("\\s*[（(][^()（）]{0,40}[）)]")

    private val PAIRED_BRACKETS = listOf(
        '(' to ')',
        '（' to '）',
        '[' to ']',
        '【' to '】',
    )

    fun stripThinkTags(raw: String): String =
        raw.replace(THINK_TAG_RE, "").trim()

    private fun normalizeWhitespace(raw: String): String =
        raw.replace(WHITESPACE_RE, " ").trim()

    private fun stripBalancedOuterBrackets(input: String): String {
        var text = input
        var changed = true
        while (changed && text.length >= 2) {
            changed = false
            for ((open, close) in PAIRED_BRACKETS) {
                if (text.first() != open || text.last() != close) continue
                var depth = 0
                var wrapsAll = true
                for (i in text.indices) {
                    val ch = text[i]
                    if (ch == open) depth += 1
                    else if (ch == close) depth -= 1
                    if (depth == 0 && i < text.lastIndex) {
                        wrapsAll = false
                        break
                    }
                }
                if (wrapsAll && depth == 0) {
                    text = text.substring(1, text.lastIndex).trim()
                    changed = true
                    break
                }
            }
        }
        return text
    }

    fun cleanAiTerm(raw: String): String {
        var text = normalizeWhitespace(raw)
        if (text.isEmpty()) return ""
        text = text.replace(PAREN_CJK_RE, "")
        text = text.replace(LEADING_BULLET_RE, "").replace(MARKDOWN_MARKS_RE, "")
        text = stripBalancedOuterBrackets(text.replace(OUTER_QUOTES_RE, "").trim())
        text = text.replace(OUTER_QUOTES_RE, "")
        text = text.replace(TRAILING_PUNCT_RE, "").trim()
        return normalizeWhitespace(text)
    }

    fun isAddableEnglishTerm(raw: String): Boolean {
        val cleaned = cleanAiTerm(raw)
        if (cleaned.isEmpty() || cleaned.length > 64) return false
        if (CJK_RE.containsMatchIn(cleaned)) return false
        if (!HAS_LATIN_RE.containsMatchIn(cleaned)) return false
        if (GRAMMAR_ABBR_ONLY.matches(cleaned)) return false
        if (cleaned.contains('!') || cleaned.contains('?')) return false
        val words = WORD_TOKEN_RE.findAll(cleaned).map { it.value }.toList()
        if (words.isEmpty() || words.size > 8) return false
        if (words.size == 1 && words[0].count { it.isLetter() } < 2) return false
        return true
    }

    fun extractConciseGloss(explanation: String): String {
        val body = normalizeWhitespace(explanation)
        if (body.isEmpty()) return ""

        val quoteMatch = QUOTE_GLOSS_RE.find(body)
        if (quoteMatch != null && CJK_RE.containsMatchIn(quoteMatch.groupValues[1])) {
            return quoteMatch.groupValues[1].trim()
        }

        var first = body.split('；', ';', '。', '\n').firstOrNull().orEmpty()
        first = first.replace(SHORT_PAREN_RE, "").trim()
        first = first.replace(POS_PREFIX_RE, "").replace(ROLE_PREFIX_RE, "").trim()

        if (first.length > 36) {
            val parts = first.split('，', ',').map { it.trim() }.filter { it.isNotEmpty() }
            var acc = ""
            for (part in parts) {
                val next = if (acc.isNotEmpty()) "$acc，$part" else part
                if (next.length > 36) break
                acc = next
            }
            if (acc.isNotEmpty()) first = acc
        }

        first = first.trim('"', '“', '”', '「', '」', '『', '』', ' ')
        if (first.isEmpty() || !CJK_RE.containsMatchIn(first)) return ""
        return first.take(48)
    }

    fun parseAiListTerm(lineText: String): ParsedAiTerm? {
        val raw = normalizeWhitespace(lineText)
        if (raw.isEmpty() || raw.length > 360) return null

        var colonIndex = -1
        var parenDepth = 0
        for (i in raw.indices) {
            val ch = raw[i]
            if (ch == '(' || ch == '（') {
                parenDepth += 1
                continue
            }
            if (ch == ')' || ch == '）') {
                if (parenDepth > 0) parenDepth -= 1
                continue
            }
            if (parenDepth == 0 && (ch == '：' || ch == ':')) {
                colonIndex = i
                break
            }
        }
        if (colonIndex <= 0) return null

        val left = raw.substring(0, colonIndex).trim()
        val right = raw.substring(colonIndex + 1).trim()
        if (left.isEmpty() || right.isEmpty()) return null

        val term = cleanAiTerm(left)
        if (!isAddableEnglishTerm(term)) return null
        if (!CJK_RE.containsMatchIn(right)) return null

        val gloss = extractConciseGloss(right)
        return ParsedAiTerm(term = term, gloss = gloss)
    }
}
