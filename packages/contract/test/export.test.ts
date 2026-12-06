import { describe, expect, it } from 'vitest';
import {
  AssetSchema,
  GLIDE_ASSET_SCHEMA,
  GLIDE_IMPORT_SCHEMA,
  createExportFixture,
  parseGlideExport,
  serializeGlideExport,
  stripOversizedAssets,
  totalInlineAssetBytes,
} from '../src';
import type { ExportDocument } from '../src';

const sampleDoc: ExportDocument = {
  schema: GLIDE_IMPORT_SCHEMA,
  app: { name: 'SubJump', version: '0.1.0' },
  exportedAt: '2026-12-05T10:00:00.000Z',
  sources: [
    {
      id: 'src-1',
      type: 'video',
      platform: 'youtube',
      videoId: 'abc123',
      url: 'https://www.youtube.com/watch?v=abc123',
      title: 'Sample',
    },
  ],
  cards: [
    {
      id: 'card-1',
      kind: 'sentence',
      surface: 'Hello world',
      gloss: '你好，世界',
      sourceId: 'src-1',
      locator: { start: 1.2, end: 3.4 },
      assetIds: { clip: 'asset-clip', thumb: 'asset-thumb' },
      tags: [],
      createdAt: 1_700_000_000_000,
    },
  ],
  assets: [
    {
      schema: GLIDE_ASSET_SCHEMA,
      id: 'asset-clip',
      kind: 'clip',
      mime: 'audio/webm;codecs=opus',
      bytes: 16000,
      duration: 2.6,
      dataBase64: 'AAAA',
    },
    {
      schema: GLIDE_ASSET_SCHEMA,
      id: 'asset-thumb',
      kind: 'thumb',
      mime: 'image/jpeg',
      bytes: 30000,
      width: 640,
      height: 360,
      dataBase64: 'BBBB',
    },
  ],
};

describe('glide.import/v1', () => {
  it('序列化/解析往返一致', () => {
    const json = serializeGlideExport(sampleDoc);
    const parsed = parseGlideExport(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.app.name).toBe('SubJump');
      expect(parsed.value.cards[0]?.locator.end).toBe(3.4);
      expect(totalInlineAssetBytes(parsed.value)).toBe(6);
    }
  });

  it('拒绝不存在的 source / asset 引用', () => {
    const badSource: ExportDocument = {
      ...sampleDoc,
      cards: [{ ...sampleDoc.cards[0]!, sourceId: 'missing' }],
    };
    expect(parseGlideExport(badSource).ok).toBe(false);

    const badAsset: ExportDocument = {
      ...sampleDoc,
      cards: [{ ...sampleDoc.cards[0]!, assetIds: { clip: 'missing' } }],
    };
    expect(parseGlideExport(badAsset).ok).toBe(false);
  });

  it('拒绝 end <= start 与空 surface', () => {
    const badLocator: ExportDocument = {
      ...sampleDoc,
      cards: [{ ...sampleDoc.cards[0]!, locator: { start: 3, end: 1 } }],
    };
    expect(parseGlideExport(badLocator).ok).toBe(false);

    const emptySurface: ExportDocument = {
      ...sampleDoc,
      cards: [{ ...sampleDoc.cards[0]!, surface: '   ' }],
    };
    expect(parseGlideExport(emptySurface).ok).toBe(false);
  });

  it('非法 JSON 与超过 1MB 内联时失败/裁剪', () => {
    expect(parseGlideExport('{oops').ok).toBe(false);

    const huge = 'A'.repeat(1024 * 1024 * 2);
    const bigDoc: ExportDocument = {
      ...sampleDoc,
      assets: sampleDoc.assets.map((asset) => ({ ...asset, dataBase64: huge })),
    };
    expect(parseGlideExport(bigDoc).ok).toBe(false);

    const trimmed = stripOversizedAssets(bigDoc, 1024);
    expect(totalInlineAssetBytes(trimmed)).toBe(0);
    expect(trimmed.cards[0]?.assetIds).toEqual({});
  });

  it('资产 schema 校验 kind 与 base64 之外的字段', () => {
    expect(AssetSchema.safeParse({ id: 'a', kind: 'clip', mime: 'audio/webm', bytes: 1 }).success).toBe(
      true,
    );
    expect(AssetSchema.safeParse({ id: 'a', kind: 'video', mime: 'x', bytes: 1 }).success).toBe(false);
  });
});

describe('fixtures', () => {
  it('内置示例可通过校验', () => {
    const parsed = parseGlideExport(createExportFixture());
    expect(parsed.ok).toBe(true);
  });
});
