package com.subjump.tablet.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class AiMarkdownTermsTest {
    @Test
    fun parsesCollocationAndQuotedGloss() {
        val parsed = AiMarkdownTerms.parseAiListTerm(
            "take ... for granted（原文：took it for granted）：固定搭配，\"认为……理所当然\"，口语极高频"
        )
        assertNotNull(parsed)
        assertEquals("take ... for granted", parsed!!.term)
        assertEquals("认为……理所当然", parsed.gloss)
    }

    @Test
    fun parsesWordWithPosPrefixFallback() {
        val parsed = AiMarkdownTerms.parseAiListTerm("neural：形容词，神经系统的；神经元的。")
        assertNotNull(parsed)
        assertEquals("neural", parsed!!.term)
        assertEquals("神经系统的", parsed.gloss)
    }

    @Test
    fun skipsChineseSectionHeadersAndGrammarTags() {
        assertNull(AiMarkdownTerms.parseAiListTerm("结构分析：这是一个主谓宾结构"))
        assertNull(AiMarkdownTerms.parseAiListTerm("SVO：主谓宾结构"))
        assertNull(AiMarkdownTerms.parseAiListTerm("没有冒号的一行英文 neural net"))
    }

    @Test
    fun stripsReasoningThinkTags() {
        val cleaned = AiMarkdownTerms.stripThinkTags("<think>internal thoughts</think>\n**翻译**\n> 你好")
        assertEquals("**翻译**\n> 你好", cleaned)
    }
}
