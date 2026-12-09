import {
  createPhraseMatcher,
  normalizeDictQuery,
  type DictLookupResult,
  type PhraseMatcher,
} from '@subjump/core';
import { browser } from 'wxt/browser';
import type { BackgroundRequest, BackgroundResponse } from '@/shared/protocol';

const CACHE_LIMIT = 240;
const lookupCache = new Map<string, DictLookupResult>();
let phraseMatcherCache: PhraseMatcher | null = null;
let phraseMatcherPromise: Promise<PhraseMatcher | null> | null = null;

export function getCachedPhraseMatcher(): PhraseMatcher | null {
  return phraseMatcherCache;
}

export async function getPhraseMatcherClient(): Promise<PhraseMatcher | null> {
  if (phraseMatcherCache) return phraseMatcherCache;
  if (phraseMatcherPromise) return phraseMatcherPromise;

  phraseMatcherPromise = (async () => {
    try {
      const response = (await browser.runtime.sendMessage({
        type: 'subjump:dict-phrases',
      } satisfies BackgroundRequest)) as BackgroundResponse | undefined;
      if (response?.ok && Array.isArray(response.phrases) && response.phrases.length > 0) {
        const matcher = createPhraseMatcher(response.phrases);
        phraseMatcherCache = matcher;
        return matcher;
      }
      return null;
    } catch {
      return null;
    }
  })().finally(() => {
    phraseMatcherPromise = null;
  });

  return phraseMatcherPromise;
}

export async function lookupDictWordClient(rawWord: string): Promise<DictLookupResult> {
  const normalized = normalizeDictQuery(rawWord);
  if (!normalized) {
    return { available: true, found: false, query: '', message: '没有要查的词' };
  }
  const cached = lookupCache.get(normalized);
  if (cached) {
    lookupCache.delete(normalized);
    lookupCache.set(normalized, cached);
    return cached;
  }

  try {
    const response = (await browser.runtime.sendMessage({
      type: 'subjump:dict-lookup',
      word: rawWord,
    } satisfies BackgroundRequest)) as BackgroundResponse | undefined;
    if (response?.ok && response.dict) {
      if (response.dict.available) {
        if (lookupCache.size >= CACHE_LIMIT) {
          const oldest = lookupCache.keys().next().value;
          if (oldest !== undefined) lookupCache.delete(oldest);
        }
        lookupCache.set(normalized, response.dict);
      }
      return response.dict;
    }
    return {
      available: false,
      found: false,
      query: normalized,
      message: response && !response.ok ? response.error : '词库查询失败',
    };
  } catch {
    return {
      available: false,
      found: false,
      query: normalized,
      message: '词库服务未就绪',
    };
  }
}

function speakWithWebSpeech(text: string, rate = 1): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = Math.min(2, Math.max(0.5, rate));
    const voices = synth.getVoices?.() ?? [];
    const enVoice =
      voices.find((v) => /^en[-_]US$/i.test(v.lang)) ??
      voices.find((v) => /^en/i.test(v.lang));
    if (enVoice) utterance.voice = enVoice;
    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export async function speakWordClient(rawWord: string, rate = 1): Promise<boolean> {
  const clean = rawWord.trim();
  if (!clean) return false;
  try {
    const response = (await browser.runtime.sendMessage({
      type: 'subjump:speak',
      text: clean,
      rate,
    } satisfies BackgroundRequest)) as BackgroundResponse | undefined;
    if (response?.ok) return true;
  } catch {
    // fallback to Web Speech API
  }
  return speakWithWebSpeech(clean, rate);
}

export function stopSpeakingClient(): void {
  try {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  } catch {
    // ignore
  }
  void browser.runtime
    .sendMessage({ type: 'subjump:speak-stop' } satisfies BackgroundRequest)
    .catch(() => {});
}
