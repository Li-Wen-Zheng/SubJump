import {
  GLIDE_ASSET_SCHEMA,
  GLIDE_IMPORT_SCHEMA,
  type ExportDocument,
} from './export';

/** 测试与契约示例共用的最小导出文档。 */
export function createExportFixture(): ExportDocument {
  return {
    schema: GLIDE_IMPORT_SCHEMA,
    app: { name: 'SubJump', version: '0.1.0' },
    exportedAt: '2026-12-05T00:00:00.000Z',
    sources: [
      {
        id: 'src-fixture',
        type: 'video',
        platform: 'bilibili',
        videoId: 'BV1xx411c7mD',
        cid: '123456',
        url: 'https://www.bilibili.com/video/BV1xx411c7mD',
        title: 'Fixture Video',
      },
    ],
    cards: [
      {
        id: 'card-fixture',
        kind: 'sentence',
        surface: 'This is a fixture sentence.',
        gloss: '这是一句示例。',
        sourceId: 'src-fixture',
        locator: { start: 1.5, end: 4.5, cid: '123456' },
        assetIds: { clip: 'clip-fixture' },
        tags: ['fixture'],
        createdAt: 1_700_000_000_000,
      },
    ],
    assets: [
      {
        schema: GLIDE_ASSET_SCHEMA,
        id: 'clip-fixture',
        kind: 'clip',
        mime: 'audio/webm;codecs=opus',
        bytes: 4,
        duration: 3.4,
        dataBase64: 'AAAA',
      },
    ],
  };
}
