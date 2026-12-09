import { describe, expect, it } from 'vitest';
import { VideoPlaybackAbrRequest } from 'googlevideo/protos';
import type { SabrFormat } from 'googlevideo/shared-types';
import { u8ToBase64 } from 'googlevideo/utils';
import {
  extractCapturedSabrContext,
  selectSabrAudioFormat,
  selectSabrVideoFormat,
} from '@/media/sabr-downloader';

function makeFormat(overrides: Partial<SabrFormat>): SabrFormat {
  return {
    itag: 136,
    lastModified: '1766958204135500',
    bitrate: 1_000_000,
    approxDurationMs: 120_000,
    isHdr: false,
    hasAudio: false,
    hasVideo: true,
    hasText: false,
    codecCode: 'avc1',
    mimeType: 'video/mp4; codecs="avc1.4D401F"',
    ...overrides,
  };
}

describe('selectSabrVideoFormat', () => {
  const sampleFormats: SabrFormat[] = [
    makeFormat({ itag: 134, height: 360, bitrate: 400_000 }),
    makeFormat({ itag: 135, height: 480, bitrate: 700_000 }),
    makeFormat({ itag: 136, height: 720, fps: 30, bitrate: 1_200_000 }),
    makeFormat({ itag: 298, height: 720, fps: 60, bitrate: 2_400_000 }),
    makeFormat({
      itag: 247,
      height: 720,
      bitrate: 900_000,
      mimeType: 'video/webm; codecs="vp9"',
    }),
    makeFormat({
      itag: 398,
      height: 720,
      bitrate: 850_000,
      mimeType: 'video/mp4; codecs="av01.0.05M.08"',
    }),
    makeFormat({ itag: 137, height: 1080, fps: 30, bitrate: 3_000_000 }),
    makeFormat({
      itag: 248,
      height: 1080,
      fps: 30,
      bitrate: 2_200_000,
      mimeType: 'video/webm; codecs="vp9"',
    }),
    makeFormat({
      itag: 335,
      height: 1080,
      fps: 60,
      isHdr: true,
      bitrate: 4_000_000,
      mimeType: 'video/webm; codecs="vp9.2"',
    }),
  ];

  it('prefers 720p H.264 30fps MP4 in auto mode', () => {
    const picked = selectSabrVideoFormat(sampleFormats, undefined);
    expect(picked?.itag).toBe(136);
  });

  it('prefers target resolution H.264 MP4 when specified', () => {
    expect(selectSabrVideoFormat(sampleFormats, 1080)?.itag).toBe(137);
    expect(selectSabrVideoFormat(sampleFormats, 480)?.itag).toBe(135);
    expect(selectSabrVideoFormat(sampleFormats, 360)?.itag).toBe(134);
  });

  it('falls back to VP9 when requested height only exists in webm', () => {
    const onlyVp9_1080 = sampleFormats.filter((f) => f.itag !== 137);
    expect(selectSabrVideoFormat(onlyVp9_1080, 1080)?.itag).toBe(248);
  });

  it('ignores audio-only formats', () => {
    const onlyAudio = [
      makeFormat({
        itag: 140,
        hasVideo: false,
        hasAudio: true,
        mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      }),
    ];
    expect(selectSabrVideoFormat(onlyAudio, 720)).toBeUndefined();
  });
});

describe('selectSabrAudioFormat', () => {
  const audioFormats: SabrFormat[] = [
    makeFormat({
      itag: 140,
      hasVideo: false,
      hasAudio: true,
      mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      audioQuality: 'AUDIO_QUALITY_MEDIUM',
      bitrate: 129_000,
      isAutoDubbed: true,
      isOriginal: false,
    }),
    makeFormat({
      itag: 140,
      hasVideo: false,
      hasAudio: true,
      mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      audioQuality: 'AUDIO_QUALITY_MEDIUM',
      bitrate: 130_000,
      isDrc: true,
      isOriginal: false,
    }),
    makeFormat({
      itag: 251,
      hasVideo: false,
      hasAudio: true,
      mimeType: 'audio/webm; codecs="opus"',
      audioQuality: 'AUDIO_QUALITY_MEDIUM',
      bitrate: 140_000,
      isOriginal: true,
    }),
    makeFormat({
      itag: 140,
      hasVideo: false,
      hasAudio: true,
      mimeType: 'audio/mp4; codecs="mp4a.40.2"',
      audioQuality: 'AUDIO_QUALITY_MEDIUM',
      bitrate: 128_000,
      isOriginal: true,
    }),
    makeFormat({
      itag: 139,
      hasVideo: false,
      hasAudio: true,
      mimeType: 'audio/mp4; codecs="mp4a.40.5"',
      audioQuality: 'AUDIO_QUALITY_LOW',
      bitrate: 48_000,
      isOriginal: true,
    }),
  ];

  it('prefers original non-DRC AAC MP4 over dubbed, DRC, low-quality, and opus tracks', () => {
    const picked = selectSabrAudioFormat(audioFormats);
    expect(picked?.itag).toBe(140);
    expect(picked?.isOriginal).toBe(true);
    expect(picked?.isDrc).toBeFalsy();
    expect(picked?.isAutoDubbed).toBeFalsy();
  });
});

describe('extractCapturedSabrContext', () => {
  it('decodes clientInfo, poToken, and ustreamerConfig from VideoPlaybackAbrRequest', () => {
    const poBytes = new Uint8Array([1, 2, 3, 4, 5, 6]);
    const cfgBytes = new Uint8Array([9, 8, 7, 6]);
    const encoded = VideoPlaybackAbrRequest.encode({
      bufferedRanges: [],
      ssapPlaybackInfos: [],
      initializationFormatIds: [],
      selectedAudioFormatIds: [],
      selectedVideoFormatIds: [],
      selectedCaptionFormatIds: [],
      partialSegments: [],
      field1000: [],
      videoPlaybackUstreamerConfig: cfgBytes,
      streamerContext: {
        clientInfo: {
          clientName: 1,
          clientVersion: '2.20261206.00.00',
          hl: 'en',
        },
        poToken: poBytes,
        sabrContexts: [],
        unsentSabrContexts: [],
      },
    }).finish();

    const parsed = extractCapturedSabrContext(u8ToBase64(encoded));
    expect(parsed.clientInfo?.clientName).toBe(1);
    expect(parsed.clientInfo?.clientVersion).toBe('2.20261206.00.00');
    expect(parsed.clientInfo?.hl).toBe('en');
    expect(parsed.poToken).toBe(u8ToBase64(poBytes));
    expect(parsed.ustreamerConfig).toBe(u8ToBase64(cfgBytes));
  });

  it('returns empty object on invalid input without throwing', () => {
    expect(extractCapturedSabrContext(undefined)).toEqual({});
    expect(extractCapturedSabrContext('!!!not-base64!!!')).toEqual({});
  });
});
