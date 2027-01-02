package com.subjump.tablet.network

import com.subjump.tablet.model.VocabCategory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AiApiClientParserTest {
    @Test
    fun parsesJsonArrayWrappedInMarkdownFence() {
        val raw = """
            ```json
            ["你好世界", "我们开始吧"]
            ```
        """.trimIndent()
        val parsed = AiApiClient.parseJsonStringArray(raw)
        assertEquals(listOf("你好世界", "我们开始吧"), parsed)
    }

    @Test
    fun parsesWordLookupJsonWithCollocations() {
        val raw = """
            ```json
            {
              "category": "collocation",
              "phonetic": "/teɪk fɔːr ˈɡræntɪd/",
              "partOfSpeech": "固定搭配",
              "meaning": "认为……理所当然",
              "contextMeaning": "句中表示不要把家人的付出当成理所当然。",
              "collocations": ["take sth for granted - 把某事当成理所当然", "never take it for granted - 决不轻视"],
              "example": "Don't take your health for granted."
            }
            ```
        """.trimIndent()
        val result = AiApiClient.parseWordLookupJson("take for granted", VocabCategory.PHRASE, raw)
        assertEquals(VocabCategory.COLLOCATION, result.category)
        assertEquals("认为……理所当然", result.meaning)
        assertEquals(2, result.collocations.size)
        assertTrue(result.usedAi)
    }

    @Test
    fun parsesExtractedSentenceExpressions() {
        val raw = """
            [
              {
                "term": "get the hang of",
                "category": "collocation",
                "phonetic": "",
                "meaning": "掌握……的诀窍",
                "usageNotes": "get the hang of + n./doing sth",
                "example": "You'll soon get the hang of it."
              },
              {
                "term": "figure out",
                "category": "phrase",
                "meaning": "弄明白；解决",
                "usageNotes": "动词短语，后可接宾语或从句"
              }
            ]
        """.trimIndent()
        val items = AiApiClient.parseExtractedExpressionsJson(raw)
        assertEquals(2, items.size)
        assertEquals(VocabCategory.COLLOCATION, items[0].category)
        assertEquals("get the hang of", items[0].term)
        assertEquals(VocabCategory.PHRASE, items[1].category)
    }
}
