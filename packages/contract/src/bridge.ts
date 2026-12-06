import { z } from 'zod';
import {
  BRIDGE_HEADER_VALUE,
  GLIDE_ASSET_SCHEMA,
  GLIDE_BRIDGE_SCHEMA,
  PlatformSchema,
  VideoLocatorSchema,
} from './export';

/** GET /v1/health */
export const BridgeHealthSchema = z.object({
  app: z.string().min(1),
  version: z.string().min(1),
  schemaVersion: z.literal(GLIDE_BRIDGE_SCHEMA).or(z.number()),
  capabilities: z.array(z.string()),
});
export type BridgeHealth = z.infer<typeof BridgeHealthSchema>;

/** GET /v1/dict?word= */
export const DictDefinitionSchema = z.object({
  pos: z.string().optional(),
  meaning: z.string().min(1),
});
export const DictEntrySchema = z.object({
  word: z.string().min(1),
  phonetic: z.string().optional(),
  definitions: z.array(DictDefinitionSchema),
  hasAudio: z.boolean().default(false),
});
export type DictEntry = z.infer<typeof DictEntrySchema>;

export const BridgeSourceSchema = z.object({
  platform: PlatformSchema,
  videoId: z.string().min(1),
  cid: z.string().min(1).optional(),
  title: z.string().default(''),
  url: z.url(),
});
export type BridgeSource = z.infer<typeof BridgeSourceSchema>;

/** POST /v1/cards */
export const BridgeCardInputSchema = z.object({
  kind: z.enum(['sentence', 'word']),
  surface: z.string().min(1),
  lemma: z.string().optional(),
  gloss: z.string().optional(),
  context: z.string().optional(),
  contextTranslation: z.string().optional(),
  source: BridgeSourceSchema,
  locator: VideoLocatorSchema,
  tags: z.array(z.string()).default([]),
});
export type BridgeCardInput = z.infer<typeof BridgeCardInputSchema>;

export const CreateCardsRequestSchema = z.object({
  cards: z.array(BridgeCardInputSchema).min(1).max(50),
});
export const CreateCardsResponseSchema = z.object({
  created: z.number().int().nonnegative(),
  ids: z.array(z.string()),
});
export type CreateCardsResponse = z.infer<typeof CreateCardsResponseSchema>;

/** GET /v1/review/stats */
export const ReviewStatsSchema = z.object({
  due: z.object({
    main: z.number().int().nonnegative(),
    sentence: z.number().int().nonnegative(),
  }),
  total: z.number().int().nonnegative(),
});
export type ReviewStats = z.infer<typeof ReviewStatsSchema>;

/** POST /v1/ai/translate */
export const AiTranslateRequestSchema = z.object({
  texts: z.array(z.string()).min(1).max(100),
  source: z.string().min(1),
  target: z.string().min(1),
});
export const AiTranslateResponseSchema = z.object({
  texts: z.array(z.string()),
});
export type AiTranslateResponse = z.infer<typeof AiTranslateResponseSchema>;

/** POST /v1/assets（二进制，元数据在头里） */
export const AssetUploadMetaSchema = z.object({
  schema: z.literal(GLIDE_ASSET_SCHEMA),
  kind: z.enum(['clip', 'thumb']),
  mime: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  duration: z.number().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type AssetUploadMeta = z.infer<typeof AssetUploadMetaSchema>;

export const AssetUploadResponseSchema = z.object({
  id: z.string().min(1),
  deduped: z.boolean().default(false),
});
export type AssetUploadResponse = z.infer<typeof AssetUploadResponseSchema>;

/** 桥请求头校验（Glide 侧实现参考）。 */
export function isBridgeRequestAllowed(headers: {
  origin?: string;
  bridgeHeader?: string;
  extensionId: string;
}): boolean {
  return (
    headers.bridgeHeader === BRIDGE_HEADER_VALUE &&
    headers.origin === `chrome-extension://${headers.extensionId}`
  );
}
