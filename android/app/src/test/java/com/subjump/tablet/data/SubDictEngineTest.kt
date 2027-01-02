package com.subjump.tablet.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class SubDictEngineTest {

    private fun sampleDict(): SubDictData = SubDictData(
        version = "0.4.1",
        entries = mapOf(
            "run" to Pair("/rʌn/", listOf(SubDictSense("v", "跑；运行"), SubDictSense("n", "奔跑"))),
            "take off" to Pair(null, listOf(SubDictSense("phr", "起飞；脱下"))),
            "figure out" to Pair(null, listOf(SubDictSense("phr", "弄明白；想出"))),
            "woman" to Pair("/ˈwʊmən/", listOf(SubDictSense("n", "女人；女性"))),
            "make" to Pair("/meɪk/", listOf(SubDictSense("v", "制作；使"))),
        ),
        forms = mapOf(
            "running" to "run",
            "making" to "mak",
        ),
        phraseMatcher = SubDictPhraseMatcher.fromList(listOf("take off", "figure out", "in front of")),
    )

    @Test
    fun `lookup resolves exact, inflected, irregular, and phrasal verb forms`() {
        val dict = sampleDict()

        val exact = dict.lookup("Run!")
        assertNotNull(exact)
        assertEquals("run", exact?.lemma)
        assertEquals("/rʌn/", exact?.phoneticUs)

        val inflected = dict.lookup("running")
        assertNotNull(inflected)
        assertEquals("run", inflected?.lemma)

        val irregular = dict.lookup("women")
        assertNotNull(irregular)
        assertEquals("woman", irregular?.lemma)

        val phrasal = dict.lookup("took off")
        assertNotNull(phrasal)
        assertEquals("take off", phrasal?.lemma)

        val missing = dict.lookup("nonexistentwordxyz")
        assertNull(missing)
    }

    @Test
    fun `phrase matcher detects multi-word and inflected verb phrases`() {
        val matcher = sampleDict().phraseMatcher
        val tokens = listOf("They", "figured", "out", "what", "took", "off", "in", "front", "of", "us")
        val canJoin = List(tokens.size) { it < tokens.lastIndex }
        val spans = matcher.matchTokens(tokens, canJoin)

        assertEquals(3, spans.size)
        assertEquals(PhraseMatchSpan(1, 2, "figure out"), spans[0])
        assertEquals(PhraseMatchSpan(4, 5, "take off"), spans[1])
        assertEquals(PhraseMatchSpan(6, 8, "in front of"), spans[2])
    }

    @Test
    fun `groupSenses merges by chinese pos label preserving order`() {
        val groups = SubDictData.groupSenses(
            listOf(
                SubDictSense("v", "跑"),
                SubDictSense("n", "奔跑"),
                SubDictSense("v", "经营"),
            )
        )
        assertEquals(2, groups.size)
        assertEquals("动", groups[0].label)
        assertEquals(2, groups[0].senses.size)
        assertEquals("名", groups[1].label)
    }
}
