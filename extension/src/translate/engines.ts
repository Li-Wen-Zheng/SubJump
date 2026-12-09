import { languageBase } from '@subjump/core';
import type { EngineConfigs } from '@/storage/settings';
import type { RemoteEngineId } from '@/shared/protocol';

export interface TranslateInput {
  engine: RemoteEngineId;
  texts: string[];
  source: string;
  target: string;
  configs: EngineConfigs;
}

export class EngineError extends Error {
  constructor(
    message: string,
    readonly code: 'permission' | 'rate-limit' | 'config' | 'network',
  ) {
    super(message);
    this.name = 'EngineError';
  }
}

function assertKey(value: string, label: string): string {
  if (!value.trim()) throw new EngineError(`请先在设置页填写 ${label}`, 'config');
  return value.trim();
}

async function fetchChecked(url: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    throw new EngineError(`网络请求失败：${(error as Error).message}`, 'network');
  }
  if (response.ok) return response;
  if (response.status === 401 || response.status === 403) {
    throw new EngineError('翻译服务鉴权失败，请检查 Key 与权限', 'config');
  }
  if (response.status === 429) {
    throw new EngineError('翻译服务限流，请稍后再试', 'rate-limit');
  }
  throw new EngineError(`翻译服务返回 HTTP ${response.status}`, 'network');
}

const GOOGLE_BATCH_MAX_ITEMS = 8;
const GOOGLE_BATCH_MAX_CHARS = 1000;
const GOOGLE_BATCH_DELAY_MS = 350;
const GOOGLE_RATE_LIMIT_MESSAGE =
  'Google 翻译触发限流/风控（302/429），请稍后再试、切换代理节点，或在设置页改用 Chrome 内置翻译或其他引擎';

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchGoogleSingle(text: string, source: string, target: string): Promise<string> {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  url.searchParams.set('client', 'gtx');
  url.searchParams.set('sl', source.trim() || 'auto');
  url.searchParams.set('tl', target);
  url.searchParams.set('dt', 't');
  url.searchParams.set('q', text);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      credentials: 'omit',
      redirect: 'manual',
    });
  } catch (error) {
    throw new EngineError(`网络请求失败：${(error as Error).message}`, 'network');
  }

  if (
    response.type === 'opaqueredirect' ||
    (response.status >= 300 && response.status < 400) ||
    response.status === 429 ||
    response.url.includes('/sorry/')
  ) {
    throw new EngineError(GOOGLE_RATE_LIMIT_MESSAGE, 'rate-limit');
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new EngineError('翻译服务鉴权失败，请检查 Key 与权限', 'config');
    }
    throw new EngineError(`Google 翻译返回 HTTP ${response.status}`, 'network');
  }

  const raw = await response.text();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    if (/sorry|unusual traffic|captcha/i.test(raw)) {
      throw new EngineError(GOOGLE_RATE_LIMIT_MESSAGE, 'rate-limit');
    }
    throw new EngineError('Google 翻译返回了非预期响应，请稍后再试', 'network');
  }

  const segments = Array.isArray(data) && Array.isArray(data[0]) ? (data[0] as unknown[]) : [];
  return segments
    .map((segment) =>
      Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : '',
    )
    .join('');
}

function chunkGoogleTexts(texts: string[]): string[][] {
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentChars = 0;

  for (const raw of texts) {
    const normalizedLen = raw.replace(/\r?\n+/g, ' ').trim().length;
    const nextChars = currentChars + (current.length > 0 ? 1 : 0) + normalizedLen;
    if (
      current.length > 0 &&
      (current.length >= GOOGLE_BATCH_MAX_ITEMS || nextChars > GOOGLE_BATCH_MAX_CHARS)
    ) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(raw);
    currentChars += (current.length > 1 ? 1 : 0) + normalizedLen;
  }

  if (current.length > 0) chunks.push(current);
  return chunks;
}

async function translateGoogle(texts: string[], source: string, target: string): Promise<string[]> {
  if (texts.length === 0) return [];
  const chunks = chunkGoogleTexts(texts);
  const out: string[] = [];

  for (let c = 0; c < chunks.length; c += 1) {
    if (c > 0) await sleepMs(GOOGLE_BATCH_DELAY_MS);
    const chunk = chunks[c]!;
    if (chunk.length === 1) {
      out.push(await fetchGoogleSingle(chunk[0]!, source, target));
      continue;
    }

    const normalized = chunk.map((text) => text.replace(/\r?\n+/g, ' ').trim());
    const translatedBlock = await fetchGoogleSingle(normalized.join('\n'), source, target);
    const lines = translatedBlock.split(/\r?\n/).map((line) => line.trim());

    if (
      lines.length === chunk.length &&
      lines.every((line, idx) => !normalized[idx] || line.length > 0)
    ) {
      out.push(...lines);
      continue;
    }

    // 罕见情况下 Google 合并或拆分了换行，安全回退为逐句翻译，避免译文错位
    for (let i = 0; i < chunk.length; i += 1) {
      if (i > 0) await sleepMs(250);
      out.push(await fetchGoogleSingle(chunk[i]!, source, target));
    }
  }

  return out;
}

function mapDeepLTarget(target: string): string {
  if (target === 'zh-CN') return 'ZH-HANS';
  if (target === 'zh-TW') return 'ZH-HANT';
  return target.toUpperCase();
}

async function translateDeepL(
  texts: string[],
  source: string,
  target: string,
  configs: EngineConfigs,
): Promise<string[]> {
  const key = assertKey(configs.deepl.apiKey, 'DeepL API Key');
  const endpoint = configs.deepl.pro ? 'https://api.deepl.com/v2/translate' : 'https://api-free.deepl.com/v2/translate';
  const body = new URLSearchParams();
  for (const text of texts) body.append('text', text);
  const sourceLang = languageBase(source).toUpperCase();
  if (sourceLang) body.set('source_lang', sourceLang);
  body.set('target_lang', mapDeepLTarget(target));
  const response = await fetchChecked(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${key}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const data = (await response.json()) as { translations?: Array<{ text?: string }> };
  return (data.translations ?? []).map((item) => item.text ?? '');
}

async function translateAzure(
  texts: string[],
  source: string,
  target: string,
  configs: EngineConfigs,
): Promise<string[]> {
  const key = assertKey(configs.azure.apiKey, 'Azure 翻译 Key');
  const region = assertKey(configs.azure.region, 'Azure 区域');
  const url = new URL('https://api.cognitive.microsofttranslator.com/translate');
  url.searchParams.set('api-version', '3.0');
  url.searchParams.set('from', source);
  url.searchParams.set('to', target);
  const response = await fetchChecked(url.toString(), {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': key,
      'Ocp-Apim-Subscription-Region': region,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(texts.map((text) => ({ Text: text }))),
  });
  const data = (await response.json()) as Array<{ translations?: Array<{ text?: string }> }>;
  return data.map((item) => item.translations?.[0]?.text ?? '');
}

function extractJsonArray(content: string): unknown {
  const cleaned = content
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const match = /\[[\s\S]*\]/.exec(cleaned);
    if (!match) throw new EngineError('OpenAI 返回内容不是 JSON 数组', 'network');
    try {
      return JSON.parse(match[0]);
    } catch {
      throw new EngineError('OpenAI 返回的 JSON 数组格式无效', 'network');
    }
  }
}

async function translateOpenAI(
  texts: string[],
  source: string,
  target: string,
  configs: EngineConfigs,
): Promise<string[]> {
  const key = assertKey(configs.openai.apiKey, 'OpenAI API Key');
  const baseUrl = configs.openai.baseUrl.replace(/\/+$/, '') || 'https://api.openai.com/v1';
  const model = assertKey(configs.openai.model, '模型名');
  const response = await fetchChecked(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content:
            `You are a translation engine. Translate every item of the input JSON array from ${source} to ${target}. ` +
            'Keep the same order and number of items. Return ONLY a JSON array of translated strings.',
        },
        { role: 'user', content: JSON.stringify(texts) },
      ],
    }),
  });
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? '';
  const parsed = extractJsonArray(content);
  if (!Array.isArray(parsed)) throw new EngineError('OpenAI 返回格式不正确', 'network');
  return parsed.map((item) => (typeof item === 'string' ? item : ''));
}

async function translateLibre(
  texts: string[],
  source: string,
  target: string,
  configs: EngineConfigs,
): Promise<string[]> {
  const endpoint = assertKey(configs.libretranslate.endpoint, 'LibreTranslate 地址').replace(/\/+$/, '');
  const out: string[] = [];
  for (const text of texts) {
    const response = await fetchChecked(`${endpoint}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        q: text,
        source,
        target,
        format: 'text',
        ...(configs.libretranslate.apiKey ? { api_key: configs.libretranslate.apiKey } : {}),
      }),
    });
    const data = (await response.json()) as { translatedText?: string };
    out.push(data.translatedText ?? '');
  }
  return out;
}

function fillTemplate(template: string, text: string, source: string, target: string, forUrl: boolean): string {
  const escaped = forUrl
    ? encodeURIComponent(text)
    : JSON.stringify(text).slice(1, -1);
  return template
    .replaceAll('{{text}}', escaped)
    .replaceAll('{{from}}', source)
    .replaceAll('{{to}}', target);
}

function readPath(input: unknown, path: string): unknown {
  const parts = path.split(/[.[\]]+/).filter(Boolean);
  let current: unknown = input;
  for (const part of parts) {
    if (current === null || current === undefined || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

async function translateCustom(
  texts: string[],
  source: string,
  target: string,
  configs: EngineConfigs,
): Promise<string[]> {
  const config = configs.custom;
  const template = assertKey(config.url, '自定义 API 地址');
  let headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.headers.trim()) {
    try {
      const parsed = JSON.parse(config.headers) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('not object');
      }
      headers = parsed as Record<string, string>;
    } catch {
      throw new EngineError('自定义 API 的请求头不是合法 JSON 对象', 'config');
    }
  }
  const out: string[] = [];
  for (const text of texts) {
    const url = fillTemplate(template, text, source, target, true);
    const method = config.method === 'GET' ? 'GET' : 'POST';
    const requestHeaders =
      method === 'GET'
        ? Object.fromEntries(
            Object.entries(headers).filter(([key]) => key.toLowerCase() !== 'content-type'),
          )
        : headers;
    const init: RequestInit = {
      method,
      headers: requestHeaders,
      ...(method === 'POST'
        ? { body: fillTemplate(config.body, text, source, target, false) }
        : {}),
    };
    const response = await fetchChecked(url, init);
    const data = (await response.json()) as unknown;
    const value = readPath(data, config.responsePath || 'translatedText');
    if (typeof value !== 'string' || !value) {
      throw new EngineError('自定义 API 响应路径未取到文本', 'config');
    }
    out.push(value);
  }
  return out;
}

export async function translateWithEngine(input: TranslateInput): Promise<string[]> {
  const { engine, texts, source, target, configs } = input;
  for (const text of texts) {
    if (text.length > 5000) throw new EngineError('单句过长，无法翻译', 'config');
  }
  switch (engine) {
    case 'google':
      return translateGoogle(texts, source, target);
    case 'deepl':
      return translateDeepL(texts, source, target, configs);
    case 'azure':
      return translateAzure(texts, source, target, configs);
    case 'openai':
      return translateOpenAI(texts, source, target, configs);
    case 'libretranslate':
      return translateLibre(texts, source, target, configs);
    case 'custom':
      return translateCustom(texts, source, target, configs);
    default:
      throw new EngineError(`不支持的翻译引擎：${engine as string}`, 'config');
  }
}

/** 需要在设置页按用户手势申请的 host 权限。 */
export function engineOrigin(engine: RemoteEngineId, configs: EngineConfigs): string | null {
  switch (engine) {
    case 'google':
      return null;
    case 'deepl':
      return configs.deepl.pro ? 'https://api.deepl.com/*' : 'https://api-free.deepl.com/*';
    case 'azure':
      return 'https://api.cognitive.microsofttranslator.com/*';
    case 'openai':
    case 'libretranslate':
    case 'custom': {
      const raw =
        engine === 'openai'
          ? configs.openai.baseUrl
          : engine === 'libretranslate'
            ? configs.libretranslate.endpoint
            : configs.custom.url;
      try {
        const url = new URL(raw);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
        return `${url.protocol}//${url.host}/*`;
      } catch {
        return null;
      }
    }
    default:
      return null;
  }
}
