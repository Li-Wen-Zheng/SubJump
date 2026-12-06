import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  extractWbiKeys,
  filterWbiValue,
  getMixinKey,
  md5,
  signWbiParams,
} from '../src';

describe('md5', () => {
  it.each([
    '',
    'abc',
    'The quick brown fox jumps over the lazy dog',
    '字幕跳句 SubJump 2026',
    'a'.repeat(1000),
  ])('与 node:crypto 一致：%s', (input) => {
    const expected = createHash('md5').update(input, 'utf8').digest('hex');
    expect(md5(input)).toBe(expected);
  });
});

describe('WBI 签名', () => {
  const imgKey = '7cd084941338484aae1ad9425b84077c';
  const subKey = '4932caff0ff746eab6f01bf08b70ac45';

  it('mixin key 重排结果符合公开示例', () => {
    expect(getMixinKey(imgKey, subKey)).toBe('ea1db124af3c7062474693fa704f4ff8');
  });

  it('从 nav 响应提取 key', () => {
    const keys = extractWbiKeys({
      wbi_img: {
        img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png',
        sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png',
      },
    });
    expect(keys).toEqual({ imgKey, subKey });
  });

  it('参数排序、过滤 !\'()*、附加 wts 与 w_rid', () => {
    const { query } = signWbiParams(
      { foo: '114', bar: "51!4'()*", zab: 1919810 },
      { imgKey, subKey },
      1_700_000_000,
    );
    expect(query.startsWith('bar=514&foo=114&wts=1700000000&zab=1919810&w_rid=')).toBe(true);
    expect(query.split('&w_rid=')[1]).toMatch(/^[a-f0-9]{32}$/);
  });

  it('过滤函数移除 CV 风控字符', () => {
    expect(filterWbiValue("a!b'c(d)e*f")).toBe('abcdef');
  });
});
