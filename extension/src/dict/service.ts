import {
  lookupInDict,
  normalizeDictQuery,
  type CompactDictData,
  type DictLookupResult,
} from '@subjump/core';
import { browser } from 'wxt/browser';

const DICT_ASSET_PATH = '/dict/dict_v0.4.1.json.gz';

let dictCache: CompactDictData | null = null;
let loadingPromise: Promise<CompactDictData> | null = null;

async function loadDictionaryData(): Promise<CompactDictData> {
  if (dictCache) return dictCache;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const url = browser.runtime.getURL(DICT_ASSET_PATH);
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      throw new Error(`词库资源读取失败（HTTP ${response.status}）`);
    }
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    const data = (await new Response(stream).json()) as CompactDictData;
    if (!data || typeof data !== 'object' || !data.e || !data.f) {
      throw new Error('词库数据格式无效');
    }
    dictCache = data;
    return data;
  })().finally(() => {
    loadingPromise = null;
  });

  return loadingPromise;
}

export async function getDictPhrases(): Promise<string[]> {
  try {
    const data = await loadDictionaryData();
    return Array.isArray(data.p) ? data.p : [];
  } catch {
    return [];
  }
}

export async function lookupDictWord(rawWord: string): Promise<DictLookupResult> {
  const query = normalizeDictQuery(rawWord);
  try {
    const data = await loadDictionaryData();
    return lookupInDict(data, rawWord);
  } catch (error) {
    return {
      available: false,
      found: false,
      query,
      message: error instanceof Error ? error.message : '词库加载失败',
    };
  }
}

interface TtsVoiceInfo {
  voiceName?: string;
  lang?: string;
  remote?: boolean;
}

interface TtsApiLike {
  stop(): void;
  speak(
    utterance: string,
    options?: {
      lang?: string;
      voiceName?: string;
      rate?: number;
      enqueue?: boolean;
      onEvent?: (event: { type?: string; errorMessage?: string }) => void;
    },
    callback?: () => void,
  ): void;
  getVoices?(callback: (voices: TtsVoiceInfo[]) => void): void;
}

function getTtsApi(): TtsApiLike | null {
  const fromBrowser = (browser as unknown as { tts?: TtsApiLike }).tts;
  if (fromBrowser && typeof fromBrowser.speak === 'function') return fromBrowser;
  const fromChrome = (globalThis as unknown as { chrome?: { tts?: TtsApiLike } }).chrome?.tts;
  if (fromChrome && typeof fromChrome.speak === 'function') return fromChrome;
  return null;
}

let preferredEnglishVoice: string | null | undefined;

async function pickPreferredEnglishVoice(tts: TtsApiLike): Promise<string | undefined> {
  if (preferredEnglishVoice !== undefined) return preferredEnglishVoice ?? undefined;
  if (typeof tts.getVoices !== 'function') {
    preferredEnglishVoice = null;
    return undefined;
  }
  const voices = await new Promise<TtsVoiceInfo[]>((resolve) => {
    let settled = false;
    const finish = (list: TtsVoiceInfo[]): void => {
      if (settled) return;
      settled = true;
      resolve(list);
    };
    const timer = setTimeout(() => finish([]), 1500);
    try {
      tts.getVoices?.((list) => {
        clearTimeout(timer);
        finish(Array.isArray(list) ? list : []);
      });
    } catch {
      clearTimeout(timer);
      finish([]);
    }
  });
  const english = voices.filter((v) => typeof v.lang === 'string' && /^en([-_]|$)/i.test(v.lang));
  if (english.length === 0) {
    preferredEnglishVoice = null;
    return undefined;
  }
  const scored = english
    .map((v) => {
      const name = (v.voiceName ?? '').toLowerCase();
      const lang = (v.lang ?? '').toLowerCase();
      let score = 0;
      if (lang === 'en-us' || lang === 'en_us') score += 30;
      else if (lang.startsWith('en-gb')) score += 20;
      if (!v.remote) score += 10;
      if (/natural|aria|jenny|guy|google us english|samantha/.test(name)) score += 40;
      return { voiceName: v.voiceName, score };
    })
    .sort((a, b) => b.score - a.score);
  preferredEnglishVoice = scored[0]?.voiceName ?? null;
  return preferredEnglishVoice ?? undefined;
}

export async function speakWithExtensionTts(text: string, rate = 1): Promise<{ ok: boolean; error?: string }> {
  const clean = text.trim();
  if (!clean) return { ok: false, error: '没有可发音的单词' };
  const tts = getTtsApi();
  if (!tts) return { ok: false, error: '当前环境不支持扩展语音合成' };

  const voiceName = await pickPreferredEnglishVoice(tts);
  const clampedRate = Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));

  return new Promise((resolve) => {
    try {
      tts.stop();
      let settled = false;
      const done = (result: { ok: boolean; error?: string }): void => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      tts.speak(
        clean,
        {
          lang: 'en-US',
          rate: clampedRate,
          enqueue: false,
          ...(voiceName ? { voiceName } : {}),
          onEvent: (event) => {
            if (event.type === 'error') {
              done({ ok: false, error: event.errorMessage || '语音合成失败' });
            } else if (event.type === 'start' || event.type === 'end') {
              done({ ok: true });
            }
          },
        },
        () => {
          const lastError = (
            globalThis as unknown as { chrome?: { runtime?: { lastError?: { message?: string } } } }
          ).chrome?.runtime?.lastError;
          if (lastError?.message) {
            done({ ok: false, error: lastError.message });
          } else {
            done({ ok: true });
          }
        },
      );
    } catch (error) {
      resolve({ ok: false, error: error instanceof Error ? error.message : '语音合成失败' });
    }
  });
}

export function stopExtensionTts(): void {
  try {
    getTtsApi()?.stop();
  } catch {
    // ignore
  }
}
