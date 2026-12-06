import { md5 } from './md5';

/**
 * B 站 WBI 签名：nav 取 img/sub key → 重排取前 32 → 参数排序/过滤 → md5。
 * 参考 bilibili-API-collect 的公开算法说明。
 */

export const MIXIN_KEY_ENC_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19,
  29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
  22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
] as const;

export interface WbiKeys {
  imgKey: string;
  subKey: string;
}

export function getMixinKey(imgKey: string, subKey: string): string {
  const raw = `${imgKey}${subKey}`;
  return MIXIN_KEY_ENC_TAB.map((index) => raw[index] ?? '').join('').slice(0, 32);
}

/** 从 nav 的 img_url / sub_url 中提取文件名（去掉扩展名）。 */
export function extractWbiKeys(navData: unknown): WbiKeys | null {
  const data = navData as {
    wbi_img?: { img_url?: unknown; sub_url?: unknown };
  } | null;
  const imgUrl = data?.wbi_img?.img_url;
  const subUrl = data?.wbi_img?.sub_url;
  if (typeof imgUrl !== 'string' || typeof subUrl !== 'string') return null;

  const imgKey = filenameKey(imgUrl);
  const subKey = filenameKey(subUrl);
  if (!imgKey || !subKey) return null;
  return { imgKey, subKey };
}

function filenameKey(url: string): string | null {
  const clean = url.split('?')[0] ?? url;
  const name = clean.slice(clean.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const key = dot >= 0 ? name.slice(0, dot) : name;
  return key || null;
}

export interface WbiSignedParams {
  [key: string]: string | number | boolean;
}

/** 过滤 CV 风控的空值参数与 !'()* 字符。 */
export function filterWbiValue(value: string | number | boolean): string {
  return String(value).replace(/[!'()*]/g, '');
}

export function encodeWbiParams(
  params: WbiSignedParams,
  options: { wts?: number; mixinKey: string },
): string {
  const wts = options.wts ?? Math.floor(Date.now() / 1000);
  const withWts: WbiSignedParams = { ...params, wts };
  const entries = Object.entries(withWts)
    .filter(([key, value]) => key !== 'w_rid' && value !== undefined && value !== null)
    .map(([key, value]) => [key, filterWbiValue(value)] as const)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const query = entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  const wRid = md5(query + options.mixinKey);
  return `${query}&w_rid=${wRid}`;
}

export function signWbiParams(
  params: WbiSignedParams,
  keys: WbiKeys,
  wts?: number,
): { query: string; wts: number; wRid: string } {
  const actualWts = wts ?? Math.floor(Date.now() / 1000);
  const query = encodeWbiParams(params, {
    wts: actualWts,
    mixinKey: getMixinKey(keys.imgKey, keys.subKey),
  });
  const wRid = query.split('&w_rid=')[1] ?? '';
  return { query, wts: actualWts, wRid };
}

/** 追加签名参数到已有 URL。 */
export function wbiSignedUrl(baseUrl: string, params: WbiSignedParams, keys: WbiKeys): string {
  const { query } = signWbiParams(params, keys);
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}${query}`;
}
