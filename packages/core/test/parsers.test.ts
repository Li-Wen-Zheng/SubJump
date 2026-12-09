import { describe, expect, it } from 'vitest';
import {
  normalizeYouTubeTimedTextUrl,
  parseSubtitleFile,
  parseTimedText,
  parseYouTubeJson3,
  parseYouTubeTracks,
  parseYouTubeXml,
  pickTrack,
} from '../src';

describe('YouTube 解析', () => {
  const playerResponse = {
    captions: {
      playerCaptionsTracklistRenderer: {
        captionTracks: [
          {
            baseUrl: 'https://www.youtube.com/api/timedtext?v=abc&lang=en',
            languageCode: 'en',
            vssId: '.en',
            kind: 'asr',
            name: { simpleText: 'English (auto-generated)' },
            isTranslatable: true,
          },
          {
            baseUrl: '//www.youtube.com/api/timedtext?v=abc&lang=en',
            languageCode: 'en',
            vssId: 'en',
            name: { runs: [{ text: 'English' }] },
            isTranslatable: true,
          },
          {
            baseUrl: 'https://www.youtube.com/api/timedtext?v=abc&lang=ja',
            languageCode: 'ja',
            name: { simpleText: '日本語' },
            isTranslatable: false,
          },
        ],
      },
    },
  };

  it('解析轨道并保留运行时 URL', () => {
    const tracks = parseYouTubeTracks(playerResponse);
    expect(tracks).toHaveLength(3);
    expect(tracks[0]).toMatchObject({
      language: 'en',
      kind: 'asr',
      label: 'English (auto-generated)',
      translatable: true,
    });
    expect(tracks[1]?.label).toBe('English');
  });

  it('语言偏好 + 手动 CC 优先', () => {
    const tracks = parseYouTubeTracks(playerResponse);
    expect(pickTrack(tracks, ['en'])?.id).toBe('en');
    expect(pickTrack(tracks, ['ja'])?.language).toBe('ja');
    expect(pickTrack(tracks, ['ko'])?.language).toBe('en');
  });

  it('kind 缺失时通过 vssId / URL 识别 ASR', () => {
    const tracks = parseYouTubeTracks({
      captionTracks: [
        {
          baseUrl: 'https://www.youtube.com/api/timedtext?lang=en&kind=asr',
          languageCode: 'en',
          vssId: 'a.en',
        },
        { baseUrl: 'https://www.youtube.com/api/timedtext?lang=en', languageCode: 'en', vssId: 'en' },
      ],
    });
    expect(tracks[0]?.kind).toBe('asr');
    expect(tracks[1]?.kind).toBe('cc');
  });

  it('规范化 timedtext URL：https + json3 + WEB 且保留 pot', () => {
    const url = normalizeYouTubeTimedTextUrl(
      '//www.youtube.com/api/timedtext?v=abc&lang=en&pot=xyz&fmt=srv1',
    );
    const parsed = new URL(url);
    expect(parsed.protocol).toBe('https:');
    expect(parsed.searchParams.get('fmt')).toBe('json3');
    expect(parsed.searchParams.get('c')).toBe('WEB');
    expect(parsed.searchParams.get('pot')).toBe('xyz');
  });

  it('解析 json3 行级字幕并跳过空行', () => {
    const cues = parseYouTubeJson3({
      events: [
        { tStartMs: 0, dDurationMs: 1200, segs: [{ utf8: 'Hello' }, { utf8: ' world\n' }] },
        { tStartMs: 1200, dDurationMs: 800, aAppend: 1, segs: [{ utf8: 'again' }] },
        { tStartMs: 2600, dDurationMs: 1000, segs: [{ utf8: '  ' }] },
        { tStartMs: 3000, dDurationMs: 1000, segs: [{ utf8: 'Second line' }] },
      ],
    });
    expect(cues.map((c) => c.text)).toEqual(['Hello world', 'again', 'Second line']);
    expect(cues[0]?.end).toBeCloseTo(1.2);
    expect(cues[0]?.words).toBeUndefined();
    expect(cues[2]?.end).toBeCloseTo(4);
  });

  it('解析 json3 词级时间戳并保留空格与连写', () => {
    const cues = parseYouTubeJson3({
      events: [
        {
          tStartMs: 1000,
          dDurationMs: 2500,
          segs: [
            { utf8: 'Don' },
            { utf8: "'t", tOffsetMs: 250 },
            { utf8: ' stop', tOffsetMs: 600 },
            { utf8: ' now', tOffsetMs: 1100 },
          ],
        },
        {
          tStartMs: 3500,
          dDurationMs: 1000,
          segs: [{ utf8: 'Next' }],
        },
      ],
    });
    expect(cues[0]?.text).toBe("Don't stop now");
    expect(cues[0]?.words).toEqual([
      { text: 'Don', start: 1, end: 1.25 },
      { text: "'t", start: 1.25, end: 1.6 },
      { text: 'stop', start: 1.6, end: 2.1, spaceBefore: true },
      { text: 'now', start: 2.1, end: 3.5, spaceBefore: true },
    ]);
  });

  it('超长 dDurationMs 用下一句起点截断，最后一句时长封顶 15s', () => {
    const cues = parseYouTubeJson3({
      events: [
        { tStartMs: 0, dDurationMs: 120000, segs: [{ utf8: 'line one' }] },
        { tStartMs: 2500, dDurationMs: 120000, segs: [{ utf8: 'line two' }] },
      ],
    });
    expect(cues[0]?.end).toBeCloseTo(2.5);
    expect(cues[1]?.end).toBeCloseTo(17.5);
  });

  it('空响应与非 JSON 返回空数组', () => {
    expect(parseYouTubeJson3('')).toEqual([]);
    expect(parseYouTubeJson3('<html>')).toEqual([]);
  });

  it('解析 XML 兜底（含命名与数字 HTML 实体）', () => {
    const xml =
      '<?xml version="1.0"?><transcript><text start="1.2" dur="2.0">A &amp; B &#39;ok&#x27; &#8212; &#x2019;</text><text start="4" dur="1">C</text></transcript>';
    const cues = parseYouTubeXml(xml);
    expect(cues.map((c) => c.text)).toEqual(["A & B 'ok' — ’", 'C']);
    expect(cues[0]?.end).toBeCloseTo(3.2);
  });

  it('解析 srv3 XML 词级时间戳', () => {
    const xml =
      '<timedtext><body><p t="1000" d="2000"><s>Hello</s><s t="500"> world</s></p></body></timedtext>';
    const cues = parseYouTubeXml(xml);
    expect(cues[0]?.text).toBe('Hello world');
    expect(cues[0]?.words).toEqual([
      { text: 'Hello', start: 1, end: 1.5 },
      { text: 'world', start: 1.5, end: 3, spaceBefore: true },
    ]);
  });
});

describe('手动字幕文件', () => {
  it('解析 VTT（含 cue 标识与设置）', () => {
    const vtt = `WEBVTT

cue-1
00:00:01.000 --> 00:00:03.500 align:start position:10%
Hello <b>world</b>

00:04.000 --> 00:05.000
Line two
`;
    const cues = parseTimedText(vtt);
    expect(cues.map((c) => c.text)).toEqual(['Hello world', 'Line two']);
    expect(cues[0]?.end).toBeCloseTo(3.5);
  });

  it('解析 VTT 内联词级时间戳', () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
Hello <00:00:01.600><c>blue</c> <00:00:02.200>world
`;
    const cues = parseTimedText(vtt);
    expect(cues[0]?.text).toBe('Hello blue world');
    expect(cues[0]?.words).toEqual([
      { text: 'Hello', start: 1, end: 1.6 },
      { text: 'blue', start: 1.6, end: 2.2, spaceBefore: true },
      { text: 'world', start: 2.2, end: 3, spaceBefore: true },
    ]);
  });

  it('解析 SRT', () => {
    const srt = `1
00:00:01,000 --> 00:00:02,000
First

2
00:00:03,000 --> 00:00:04,500
Second
`;
    const cues = parseTimedText(srt);
    expect(cues).toHaveLength(2);
    expect(cues[1]?.text).toBe('Second');
  });

  it('自动识别 XML 并拒绝空文件', () => {
    expect(parseSubtitleFile('<transcript><text start="0" dur="1">Hi</text></transcript>')).toHaveLength(1);
    expect(() => parseSubtitleFile('not a subtitle')).toThrow(/无法识别/);
    expect(() => parseSubtitleFile('   ')).toThrow(/为空/);
  });
});
