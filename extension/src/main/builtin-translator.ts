import { mapBuiltinLanguage } from '@/shared/languages';
import type { PageBuiltinAvailability, PageTranslateParams } from '@/shared/protocol';

interface TranslatorInstance {
  translate(text: string): Promise<string>;
  destroy?(): void;
}

interface TranslatorConstructor {
  availability?(options: {
    sourceLanguage: string;
    targetLanguage: string;
  }): Promise<string>;
  create(options: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: EventTarget & { addEventListener(type: string, cb: (event: Event) => void): void }) => void;
  }): Promise<TranslatorInstance>;
}

function getTranslatorConstructor(): TranslatorConstructor | null {
  const candidate = (globalThis as Record<string, unknown>).Translator;
  if (!candidate || typeof (candidate as TranslatorConstructor).create !== 'function') return null;
  return candidate as TranslatorConstructor;
}

const translatorCache = new Map<string, Promise<TranslatorInstance>>();

function getTranslator(source: string, target: string): Promise<TranslatorInstance> {
  const key = `${source}>${target}`;
  const cached = translatorCache.get(key);
  if (cached) return cached;

  const ctor = getTranslatorConstructor();
  if (!ctor) return Promise.reject(new Error('当前浏览器不支持内置翻译（需 Chrome 138+）'));

  const promise = ctor
    .create({
      sourceLanguage: mapBuiltinLanguage(source),
      targetLanguage: mapBuiltinLanguage(target),
    })
    .catch((error: unknown) => {
      translatorCache.delete(key);
      throw error;
    });
  translatorCache.set(key, promise);
  return promise;
}

export async function builtinAvailability(params: {
  source?: string;
  target?: string;
}): Promise<PageBuiltinAvailability> {
  const source = params.source || 'en';
  const target = params.target || 'zh-CN';
  const ctor = getTranslatorConstructor();
  if (!ctor) {
    return { status: 'unavailable', detail: '当前浏览器不支持内置翻译（需 Chrome 138+）' };
  }
  if (typeof ctor.availability !== 'function') {
    return { status: 'needs-setup', detail: '请到设置页下载语言包' };
  }
  try {
    const status = await ctor.availability({
      sourceLanguage: mapBuiltinLanguage(source),
      targetLanguage: mapBuiltinLanguage(target),
    });
    if (status === 'available') return { status: 'ready' };
    if (status === 'downloadable' || status === 'downloading') {
      return { status: 'needs-setup', detail: '语言包尚未就绪，请到设置页下载' };
    }
    return { status: 'unavailable', detail: `语言包不可用：${status}` };
  } catch (error) {
    return { status: 'unavailable', detail: (error as Error).message };
  }
}

export async function builtinTranslate(params: PageTranslateParams): Promise<string[]> {
  const source = params.source || 'en';
  const target = params.target || 'zh-CN';
  const translator = await getTranslator(source, target);
  const out: string[] = [];
  for (const text of params.texts) {
    out.push(await translator.translate(text));
  }
  return out;
}
