import { z } from 'zod';

/** 三份与 Glide 共享的契约版本号。 */
export const GLIDE_BRIDGE_SCHEMA = 'glide.bridge/v1' as const;
export const GLIDE_IMPORT_SCHEMA = 'glide.import/v1' as const;
export const GLIDE_ASSET_SCHEMA = 'glide.asset/v1' as const;

/** 本机桥默认端口与顺延范围。 */
export const BRIDGE_PORT = 17650;
export const BRIDGE_PORT_MAX = 17659;
export const BRIDGE_HEADER = 'X-Glide-Bridge';
export const BRIDGE_HEADER_VALUE = '1';
export const BRIDGE_ASSET_HEADER = 'X-Glide-Asset';
export const BRIDGE_RATE_LIMIT_PER_MINUTE = 60;
export const BRIDGE_MAX_ASSET_BYTES = 512 * 1024;

/** 导出与资产限制（与方案第 5.8 / 6.3 节一致）。 */
export const GLIDE_EXPORT_LIMITS = {
  /** .glide.json 内联二进制总量上限 */
  maxInlineAssetBytes: 1024 * 1024,
  /** 单条整句原声上限 */
  maxClipBytes: 200 * 1024,
  /** 单张帧图上限 */
  maxThumbBytes: 300 * 1024,
  /** 本机缓存保留天数 */
  assetRetentionDays: 30,
} as const;

export const PlatformSchema = z.enum(['youtube', 'bilibili']);
export type Platform = z.infer<typeof PlatformSchema>;

export const AssetKindSchema = z.enum(['clip', 'thumb']);
export type AssetKind = z.infer<typeof AssetKindSchema>;

export const SourceRefSchema = z.object({
  id: z.string().min(1),
  type: z.literal('video'),
  platform: PlatformSchema,
  videoId: z.string().min(1),
  cid: z.string().min(1).optional(),
  url: z.url(),
  title: z.string().default(''),
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

export const VideoLocatorSchema = z
  .object({
    start: z.number().nonnegative(),
    end: z.number().nonnegative(),
    cid: z.string().min(1).optional(),
  })
  .refine((v) => v.end > v.start, { message: 'end 必须大于 start' });
export type VideoLocator = z.infer<typeof VideoLocatorSchema>;

/**
 * glide.asset/v1：音频 / 帧图元数据。
 * dataBase64 仅出现在 .glide.json 导出中；桥上传走二进制。
 */
export const AssetSchema = z.object({
  schema: z.literal(GLIDE_ASSET_SCHEMA).default(GLIDE_ASSET_SCHEMA),
  id: z.string().min(1),
  kind: AssetKindSchema,
  mime: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i).optional(),
  duration: z.number().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  dataBase64: z.string().optional(),
});
export type AssetMetadata = z.infer<typeof AssetSchema>;

export const CardKindSchema = z.enum(['sentence', 'word']);
export type CardKind = z.infer<typeof CardKindSchema>;

export const ExportCardSchema = z
  .object({
    id: z.string().min(1),
    kind: CardKindSchema,
    surface: z.string().min(1),
    lemma: z.string().optional(),
    gloss: z.string().optional(),
    context: z.string().optional(),
    contextTranslation: z.string().optional(),
    sourceId: z.string().min(1),
    locator: VideoLocatorSchema,
    assetIds: z
      .object({
        clip: z.string().optional(),
        thumb: z.string().optional(),
      })
      .default({}),
    tags: z.array(z.string()).default([]),
    createdAt: z.number().int().nonnegative(),
  })
  .refine((card) => card.surface.trim().length > 0, { message: 'surface 不能为空' });
export type ExportCard = z.infer<typeof ExportCardSchema>;

export const ExportDocumentSchema = z.object({
  schema: z.literal(GLIDE_IMPORT_SCHEMA),
  app: z.object({
    name: z.literal('SubJump'),
    version: z.string().min(1),
  }),
  exportedAt: z.string().min(1),
  sources: z.array(SourceRefSchema),
  cards: z.array(ExportCardSchema),
  assets: z.array(AssetSchema),
});
export type ExportDocument = z.infer<typeof ExportDocumentSchema>;

export type ParseResult =
  | { ok: true; value: ExportDocument }
  | { ok: false; error: string };

/** 解析并校验 .glide.json。 */
export function parseGlideExport(json: string | unknown): ParseResult {
  let raw: unknown = json;
  if (typeof json === 'string') {
    try {
      raw = JSON.parse(json);
    } catch (error) {
      return { ok: false, error: `JSON 解析失败：${(error as Error).message}` };
    }
  }
  const parsed = ExportDocumentSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues.map((i) => i.message).join('；') };
  }
  const doc = parsed.data;
  if (totalInlineAssetBytes(doc) > GLIDE_EXPORT_LIMITS.maxInlineAssetBytes) {
    return { ok: false, error: '内联二进制超过 1MB 上限' };
  }
  const sourceIds = new Set(doc.sources.map((s) => s.id));
  const assetIds = new Set(doc.assets.map((a) => a.id));
  for (const card of doc.cards) {
    if (!sourceIds.has(card.sourceId)) {
      return { ok: false, error: `卡片 ${card.id} 引用了不存在的 source` };
    }
    for (const id of Object.values(card.assetIds)) {
      if (id && !assetIds.has(id)) {
        return { ok: false, error: `卡片 ${card.id} 引用了不存在的资产` };
      }
    }
  }
  return { ok: true, value: doc };
}

export function serializeGlideExport(doc: ExportDocument): string {
  return JSON.stringify(ExportDocumentSchema.parse(doc), null, 2);
}

export function base64BytesLength(dataBase64: string): number {
  const clean = dataBase64.replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - padding;
}

export function totalInlineAssetBytes(doc: ExportDocument): number {
  return doc.assets.reduce((sum, asset) => sum + base64BytesLength(asset.dataBase64 ?? ''), 0);
}

/**
 * 超出 1MB 内联上限时，从最旧的资产开始丢弃二进制（保留元数据），
 * 与方案「超出省略」一致。
 */
export function stripOversizedAssets(
  doc: ExportDocument,
  limit = GLIDE_EXPORT_LIMITS.maxInlineAssetBytes,
): ExportDocument {
  const assets = doc.assets.map((a) => ({ ...a }));
  let total = totalInlineAssetBytes({ ...doc, assets });
  const ordered = [...assets].sort((a, b) => a.id.localeCompare(b.id));
  for (const asset of ordered) {
    if (total <= limit) break;
    if (!asset.dataBase64) continue;
    total -= base64BytesLength(asset.dataBase64);
    delete asset.dataBase64;
  }
  const kept = new Set(assets.filter((a) => a.dataBase64).map((a) => a.id));
  return {
    ...doc,
    assets,
    cards: doc.cards.map((card) => ({
      ...card,
      assetIds: {
        ...(card.assetIds.clip && kept.has(card.assetIds.clip)
          ? { clip: card.assetIds.clip }
          : {}),
        ...(card.assetIds.thumb && kept.has(card.assetIds.thumb)
          ? { thumb: card.assetIds.thumb }
          : {}),
      },
    })),
  };
}
