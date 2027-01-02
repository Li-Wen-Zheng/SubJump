import { describe, expect, it } from 'vitest';
import {
  CueIndex,
  dedupeRollingCues,
  mergeBalancedCues,
  mergeSentenceCues,
  normalizeCues,
  wordProgressAt,
} from '../src';
import type { Cue } from '../src';

function cue(id: string, start: number, end: number, text = id): Cue {
  return { id, start, end, text };
}

describe('normalizeCues', () => {
  it('过滤非法与空字幕并重新编号', () => {
    const cues = normalizeCues([
      cue('x', 2, 1, 'bad'),
      cue('y', 0, 1, '  Hello\nworld  '),
      cue('z', 1.5, 2.5, ''),
      cue('w', 3, NaN, 'nan'),
      cue('v', 1, 2, '<b>tag</b>'),
    ]);
    expect(cues.map((c) => c.text)).toEqual(['Hello world', 'tag']);
    expect(cues.map((c) => c.id)).toEqual(['c0', 'c1']);
  });

  it('校验并裁剪词级时间戳', () => {
    const [normalized] = normalizeCues([
      {
        id: 'w',
        start: 1,
        end: 3,
        text: 'Hello world',
        words: [
          { text: 'Hello', start: 0.5, end: 1.8 },
          { text: '  ', start: 1.8, end: 2.0 },
          { text: 'world', start: 1.8, end: 4.0, spaceBefore: true },
        ],
      },
    ]);
    expect(normalized?.words).toEqual([
      { text: 'Hello', start: 1, end: 1.8 },
      { text: 'world', start: 1.8, end: 3, spaceBefore: true },
    ]);
  });
});

describe('wordProgressAt', () => {
  const timedCue: Cue = {
    id: 'c0',
    start: 10,
    end: 13,
    text: 'Hello brave world',
    words: [
      { text: 'Hello', start: 10, end: 10.8 },
      { text: 'brave', start: 10.8, end: 11.6, spaceBefore: true },
      { text: 'world', start: 11.6, end: 13, spaceBefore: true },
    ],
  };

  it('准确区分未读、主高亮当前词与已过去词数', () => {
    expect(wordProgressAt(timedCue, 9.5)).toEqual({ activeIndex: -1, passedCount: 0 });
    expect(wordProgressAt(timedCue, 10.2)).toEqual({ activeIndex: 0, passedCount: 0 });
    expect(wordProgressAt(timedCue, 11.0)).toEqual({ activeIndex: 1, passedCount: 1 });
    expect(wordProgressAt(timedCue, 12.2)).toEqual({ activeIndex: 2, passedCount: 2 });
    // 句末词结束后仍显示本句时，最后一个词保持高亮，不提前跳过去
    expect(wordProgressAt(timedCue, 13.5)).toEqual({ activeIndex: 2, passedCount: 2 });
  });

  it('无词级时间戳时返回默认进度', () => {
    expect(wordProgressAt(cue('plain', 0, 2), 1)).toEqual({ activeIndex: -1, passedCount: 0 });
  });

  it('最后一个词时间戳贴边时提前高亮，句尾保持高亮', () => {
    const tailCue: Cue = {
      id: 'tail',
      start: 0,
      end: 2,
      text: 'hello world',
      words: [
        { text: 'hello', start: 0, end: 1 },
        { text: 'world', start: 2, end: 2, spaceBefore: true },
      ],
    };
    expect(wordProgressAt(tailCue, 1.9)).toEqual({ activeIndex: 1, passedCount: 1 });
    expect(wordProgressAt(tailCue, 2)).toEqual({ activeIndex: 1, passedCount: 1 });
  });
});

describe('CueIndex', () => {
  const index = new CueIndex([
    cue('a', 0, 2),
    cue('b', 2.5, 4),
    cue('c', 5, 7),
    cue('d', 7.5, 9),
  ]);

  it('indexAt 处理空隙与边界', () => {
    expect(index.indexAt(-1)).toBe(-1);
    expect(index.indexAt(0)).toBe(0);
    expect(index.indexAt(2.2)).toBe(0);
    expect(index.indexAt(2.5)).toBe(1);
    expect(index.indexAt(99)).toBe(3);
  });

  it('cueAt 严格匹配区间', () => {
    expect(index.cueAt(0.5)?.id).toBe('c0');
    expect(index.cueAt(2.2)).toBeUndefined();
    expect(index.cueAt(2.5)?.start).toBe(2.5);
  });

  it('nextIndex 找严格向后的一句', () => {
    expect(index.nextIndex(0)).toBe(1);
    expect(index.nextIndex(2.5)).toBe(2);
    expect(index.nextIndex(8.9)).toBe(-1);
  });

  it('prevIndex 始终回到上一句，句内回退交给重播', () => {
    expect(index.prevIndex(3)).toBe(0);
    expect(index.prevIndex(3.9)).toBe(0);
    expect(index.prevIndex(4.1)).toBe(0);
    expect(index.prevIndex(5.2)).toBe(1);
    expect(index.prevIndex(7.6)).toBe(2);
    expect(index.prevIndex(0.2)).toBe(-1);
  });

  it('句间空隙高亮保留上一句', () => {
    expect(index.highlightIndexAt(2.3)).toBe(0);
    expect(index.highlightIndexAt(2.5)).toBe(1);
  });

  it('空索引安全', () => {
    const empty = new CueIndex([]);
    expect(empty.indexAt(1)).toBe(-1);
    expect(empty.cueAt(1)).toBeUndefined();
    expect(empty.nextIndex(1)).toBe(-1);
    expect(empty.prevIndex(1)).toBe(-1);
  });

  it('prevIndex 跳过同起点的重复 cue', () => {
    const duplicateStart = new CueIndex([
      cue('a', 0, 2),
      cue('b', 5, 7),
      cue('c', 5, 7),
      cue('d', 8, 9),
    ]);
    expect(duplicateStart.prevIndex(6)).toBe(0);
    expect(duplicateStart.prevIndex(8.5)).toBe(2);
  });
});

describe('dedupeRollingCues', () => {
  it('裁剪滚动窗口重复的前缀并丢弃完全重复的 cue', () => {
    const deduped = dedupeRollingCues([
      cue('0', 0, 2, 'For the next 100 hours,'),
      cue('1', 2, 4, 'For the next 100 hours, whatever my friend'),
      cue('2', 4, 6, 'whatever my friend makes in GTA'),
      cue('3', 6, 8, 'makes in GTA'),
      cue('4', 8, 9, "BUT... you can't break any laws."),
      cue('5', 9, 10, "BUT... you can't break any laws."),
    ]);

    expect(deduped.map((item) => item.text)).toEqual([
      'For the next 100 hours,',
      'whatever my friend',
      'makes in GTA',
      "BUT... you can't break any laws.",
    ]);
  });

  it('同步裁剪词级时间戳', () => {
    const deduped = dedupeRollingCues([
      {
        id: '0',
        start: 0,
        end: 2,
        text: 'hello world',
        words: [
          { text: 'hello', start: 0, end: 0.8 },
          { text: 'world', start: 0.8, end: 2, spaceBefore: true },
        ],
      },
      {
        id: '1',
        start: 2,
        end: 4,
        text: 'hello world again',
        words: [
          { text: 'hello', start: 2, end: 2.6 },
          { text: 'world', start: 2.6, end: 3.4, spaceBefore: true },
          { text: 'again', start: 3.4, end: 4, spaceBefore: true },
        ],
      },
    ]);

    expect(deduped[1]?.text).toBe('again');
    expect(deduped[1]?.words).toEqual([{ text: 'again', start: 3.4, end: 4 }]);
  });

  it('支持中文滚动字幕且不误伤词内巧合', () => {
    const deduped = dedupeRollingCues([
      cue('0', 0, 2, '今天天气真好。'),
      cue('1', 2, 4, '今天天气真好。我们出去吧。'),
      cue('2', 4, 6, 'I bathe'),
      cue('3', 6, 8, 'heat rises'),
    ]);

    expect(deduped.map((item) => item.text)).toEqual([
      '今天天气真好。',
      '我们出去吧。',
      'I bathe',
      'heat rises',
    ]);
  });

  it('裁剪整窗滚动复读与句内重复短语', () => {
    const fullWindow = dedupeRollingCues([
      cue('0', 0, 2, 'For the next 100 hours,'),
      cue('1', 2, 4, 'For the next 100 hours, whatever my friend Darus makes in GTA VI,'),
      cue(
        '2',
        4,
        6,
        'For the next 100 hours, whatever my friend Darus makes in GTA VI, whatever my friend Darus makes in GTA VI, I give him in real life',
      ),
      cue('3', 6, 7, 'I give him in real life'),
    ]);

    expect(fullWindow.map((item) => item.text)).toEqual([
      'For the next 100 hours,',
      'whatever my friend Darus makes in GTA VI,',
      'I give him in real life',
    ]);

    const internal = dedupeRollingCues([
      cue(
        '0',
        0,
        5,
        'For the next 100 hours, For the next 100 hours, whatever my friend Darus makes in GTA VI, whatever my friend Darus makes in GTA VI, I give him in real life',
      ),
    ]);
    expect(internal[0]?.text).toBe(
      'For the next 100 hours, whatever my friend Darus makes in GTA VI, I give him in real life',
    );
  });
});

describe('mergeSentenceCues', () => {
  it('合并跨多条的英文残句直到句末标点', () => {
    const merged = mergeSentenceCues([
      cue('0', 1053, 1055, 'The fact that this remote access scheme'),
      cue('1', 1055, 1057, 'goes right through Alice Huang,'),
      cue('2', 1057, 1060, 'the Chinese maybe spy in bed with Jensen Huang.'),
      cue('3', 1060, 1062, 'She is running these data centers, right?'),
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      id: 'c0',
      start: 1053,
      end: 1060,
      text: 'The fact that this remote access scheme goes right through Alice Huang, the Chinese maybe spy in bed with Jensen Huang.',
    });
    expect(merged[1]).toMatchObject({
      id: 'c1',
      start: 1060,
      end: 1062,
      text: 'She is running these data centers, right?',
    });
  });

  it('保留并正确拼接词级时间戳', () => {
    const merged = mergeSentenceCues([
      {
        id: '0',
        start: 1,
        end: 2,
        text: 'Hello brave',
        words: [
          { text: 'Hello', start: 1, end: 1.4 },
          { text: 'brave', start: 1.4, end: 2, spaceBefore: true },
        ],
      },
      {
        id: '1',
        start: 2,
        end: 3,
        text: 'new world.',
        words: [
          { text: 'new', start: 2, end: 2.5 },
          { text: 'world.', start: 2.5, end: 3, spaceBefore: true },
        ],
      },
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.words).toEqual([
      { text: 'Hello', start: 1, end: 1.4 },
      { text: 'brave', start: 1.4, end: 2, spaceBefore: true },
      { text: 'new', start: 2, end: 2.5, spaceBefore: true },
      { text: 'world.', start: 2.5, end: 3, spaceBefore: true },
    ]);
  });

  it('停顿过长、音效提示或说话人切换时不合并', () => {
    const merged = mergeSentenceCues([
      cue('0', 0, 2, 'Wait a second'),
      cue('1', 3.5, 5, 'there is more.'),
      cue('2', 5, 6, '(light pulsing synth music)'),
      cue('3', 6, 8, 'That company is called DayOne.'),
      cue('4', 8, 9, '- Really?'),
      cue('5', 9, 10, '- Yes.'),
    ]);

    expect(merged.map((c) => c.text)).toEqual([
      'Wait a second',
      'there is more.',
      '(light pulsing synth music)',
      'That company is called DayOne.',
      '- Really?',
      '- Yes.',
    ]);
  });

  it('不因常见英文缩写错误断句，且受最大时长和长度限制', () => {
    const merged = mergeSentenceCues([
      cue('0', 0, 2, 'Dr.'),
      cue('1', 2, 4, 'Smith is here.'),
    ]);
    expect(merged.map((c) => c.text)).toEqual(['Dr. Smith is here.']);

    const capped = mergeSentenceCues(
      [
        cue('0', 0, 5, 'part one without stop'),
        cue('1', 5, 10, 'part two without stop'),
        cue('2', 10, 15, 'part three without stop'),
      ],
      { maxDurationSeconds: 11 },
    );
    expect(capped).toHaveLength(2);
    expect(capped[0]?.text).toBe('part one without stop part two without stop');
    expect(capped[1]?.text).toBe('part three without stop');
  });

  it('中文连续字幕合并时不插入多余空格', () => {
    const merged = mergeSentenceCues([
      cue('0', 0, 2, '事实上这个方案'),
      cue('1', 2, 4, '直接绕过了限制。'),
    ]);
    expect(merged.map((c) => c.text)).toEqual(['事实上这个方案直接绕过了限制。']);
  });

  it('拆分条内多句并把跨条残句合并为完整句（含词级时间戳）', () => {
    const merged = mergeSentenceCues([
      {
        id: '0',
        start: 56,
        end: 59,
        text: "There's a real vibe",
        words: [
          { text: "There's", start: 56, end: 57 },
          { text: 'a', start: 57, end: 57.5, spaceBefore: true },
          { text: 'real', start: 57.5, end: 58.2, spaceBefore: true },
          { text: 'vibe', start: 58.2, end: 59, spaceBefore: true },
        ],
      },
      {
        id: '1',
        start: 59,
        end: 62,
        text: 'to this camera. Now,',
        words: [
          { text: 'to', start: 59, end: 59.5 },
          { text: 'this', start: 59.5, end: 60.2, spaceBefore: true },
          { text: 'camera.', start: 60.2, end: 61.2, spaceBefore: true },
          { text: 'Now,', start: 61.2, end: 62, spaceBefore: true },
        ],
      },
      {
        id: '2',
        start: 62,
        end: 68,
        text: 'I love this thing because the footage from it',
        words: [
          { text: 'I', start: 62, end: 62.5 },
          { text: 'love', start: 62.5, end: 63.2, spaceBefore: true },
          { text: 'this', start: 63.2, end: 63.8, spaceBefore: true },
          { text: 'thing', start: 63.8, end: 64.6, spaceBefore: true },
          { text: 'because', start: 64.6, end: 65.4, spaceBefore: true },
          { text: 'the', start: 65.4, end: 66, spaceBefore: true },
          { text: 'footage', start: 66, end: 67, spaceBefore: true },
          { text: 'from', start: 67, end: 67.5, spaceBefore: true },
          { text: 'it', start: 67.5, end: 68, spaceBefore: true },
        ],
      },
      {
        id: '3',
        start: 68,
        end: 70,
        text: 'makes me feel nostalgic.',
        words: [
          { text: 'makes', start: 68, end: 68.5 },
          { text: 'me', start: 68.5, end: 69, spaceBefore: true },
          { text: 'feel', start: 69, end: 69.5, spaceBefore: true },
          { text: 'nostalgic.', start: 69.5, end: 70, spaceBefore: true },
        ],
      },
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      start: 56,
      end: 61.2,
      text: "There's a real vibe to this camera.",
    });
    expect(merged[0]?.words?.map((w) => w.text)).toEqual([
      "There's",
      'a',
      'real',
      'vibe',
      'to',
      'this',
      'camera.',
    ]);
    expect(merged[1]).toMatchObject({
      start: 61.2,
      end: 70,
      text: 'Now, I love this thing because the footage from it makes me feel nostalgic.',
    });
    expect(merged[1]?.words?.[0]).toEqual({ text: 'Now,', start: 61.2, end: 62 });
    expect(merged[1]?.words?.at(-1)).toEqual({
      text: 'nostalgic.',
      start: 69.5,
      end: 70,
      spaceBefore: true,
    });
  });

  it('无词级时间戳时也能拆分条内多句与中文多句', () => {
    const merged = mergeSentenceCues([
      cue('0', 0, 4, 'First sentence. Second sentence!'),
      cue('1', 4, 8, '今天天气真好。我们去散步吧！'),
    ]);
    expect(merged.map((c) => c.text)).toEqual([
      'First sentence.',
      'Second sentence!',
      '今天天气真好。',
      '我们去散步吧！',
    ]);
    expect(merged[0]!.end).toBeGreaterThan(0);
    expect(merged[0]!.end).toBeCloseTo(merged[1]!.start, 4);
    expect(merged[2]!.end).toBeCloseTo(merged[3]!.start, 4);
  });

  it('不对缩写、省略号、编号、括号内句点或小写续接错误拆分', () => {
    const merged = mergeSentenceCues([
      cue('0', 0, 3, 'Dr. Smith met George W. Bush in the U.S. yesterday.'),
      cue('1', 3, 6, 'Wait... what? He shouted "No!" and ran.'),
      cue('2', 6, 9, '1. Wake up early. 2. Go for a run.'),
      cue('3', 9, 12, '(Wait. Really?) Yes.'),
    ]);
    expect(merged.map((c) => c.text)).toEqual([
      'Dr. Smith met George W. Bush in the U.S. yesterday.',
      'Wait... what?',
      'He shouted "No!" and ran.',
      '1. Wake up early.',
      '2. Go for a run.',
      '(Wait. Really?)',
      'Yes.',
    ]);
  });

  it('末尾词时间戳归零时仍安全拆分而不丢句', () => {
    const merged = mergeSentenceCues([
      {
        id: '0',
        start: 10,
        end: 12,
        text: 'Done here. Next',
        words: [
          { text: 'Done', start: 10, end: 11 },
          { text: 'here.', start: 11, end: 12, spaceBefore: true },
          { text: 'Next', start: 12, end: 12, spaceBefore: true },
        ],
      },
      {
        id: '1',
        start: 12,
        end: 13,
        text: 'sentence.',
        words: [{ text: 'sentence.', start: 12, end: 13 }],
      },
    ]);
    expect(merged.map((c) => c.text)).toEqual(['Done here.', 'Next sentence.']);
    expect(merged[0]!.end).toBeLessThan(12);
    expect(merged[1]!.start).toBeCloseTo(merged[0]!.end, 4);
  });
});

describe('mergeBalancedCues', () => {
  it('在达到适中长度后于逗号处断开，避免整句过长', () => {
    const merged = mergeBalancedCues([
      cue('0', 0, 2, 'The fact that this remote access scheme'),
      cue('1', 2, 4, 'goes right through Alice Huang,'),
      cue('2', 4, 7, 'the Chinese maybe spy in bed with Jensen Huang.'),
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      start: 0,
      end: 4,
      text: 'The fact that this remote access scheme goes right through Alice Huang,',
    });
    expect(merged[1]).toMatchObject({
      start: 4,
      end: 7,
      text: 'the Chinese maybe spy in bed with Jensen Huang.',
    });
  });

  it('句首极短逗号短语不会孤立切碎', () => {
    const merged = mergeBalancedCues([
      cue('0', 0, 1, 'Well,'),
      cue('1', 1, 3, 'I think that is totally reasonable.'),
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.text).toBe('Well, I think that is totally reasonable.');
  });

  it('超长无标点自动字幕按连词/词边界均衡切分并保留词级时间戳', () => {
    const text =
      'When you build tablet apps you really have to think about how smooth the motion feels because users notice every dropped frame';
    const wordsRaw = text.split(' ');
    const words = wordsRaw.map((w, i) => ({
      text: w,
      start: i * 0.3,
      end: (i + 1) * 0.3,
      ...(i > 0 ? { spaceBefore: true } : {}),
    }));

    const merged = mergeBalancedCues([
      {
        id: '0',
        start: 0,
        end: wordsRaw.length * 0.3,
        text,
        words,
      },
    ]);

    expect(merged.length).toBeGreaterThanOrEqual(2);
    for (const item of merged) {
      expect(item.text.length).toBeLessThanOrEqual(82);
      expect(item.words && item.words.length).toBeGreaterThan(0);
    }
    expect(merged.map((c) => c.text).join(' ')).toBe(text);
  });

  it('不把数字千分位逗号或时间冒号误判为子句断点', () => {
    const merged = mergeBalancedCues([
      cue(
        '0',
        0,
        6,
        'We shipped over 10,000 units before 12:30 yesterday afternoon, and everyone celebrated together.',
      ),
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]?.text).toBe('We shipped over 10,000 units before 12:30 yesterday afternoon,');
    expect(merged[1]?.text).toBe('and everyone celebrated together.');
  });

  it('先完整合句再按逗号均匀切分，避免跨条长句截断出 "because of the | university." 孤儿尾词', () => {
    const merged = mergeBalancedCues([
      cue('0', 6.0, 7.2, 'I learned English when I was at'),
      cue('1', 7.2, 8.8, "university, but it wasn't because of the"),
      cue('2', 8.8, 9.6, 'university.'),
    ]);

    expect(merged.map((c) => c.text)).toEqual([
      'I learned English when I was at university,',
      "but it wasn't because of the university.",
    ]);
  });

  it('无标点长句避开冠词/介词悬挂断句并优先利用词间真实停顿气口', () => {
    const rawWords = [
      { text: 'I', start: 0.0, end: 0.2 },
      { text: 'really', start: 0.2, end: 0.5, spaceBefore: true },
      { text: 'enjoyed', start: 0.5, end: 0.9, spaceBefore: true },
      { text: 'reading', start: 0.9, end: 1.3, spaceBefore: true },
      { text: 'all', start: 1.3, end: 1.5, spaceBefore: true },
      { text: 'of', start: 1.5, end: 1.7, spaceBefore: true },
      { text: 'the', start: 1.7, end: 1.9, spaceBefore: true },
      { text: 'stories', start: 1.9, end: 2.3, spaceBefore: true },
      // 0.35s 真实语音停顿
      { text: 'about', start: 2.65, end: 2.95, spaceBefore: true },
      { text: 'learning', start: 2.95, end: 3.35, spaceBefore: true },
      { text: 'foreign', start: 3.35, end: 3.75, spaceBefore: true },
      { text: 'languages', start: 3.75, end: 4.25, spaceBefore: true },
      { text: 'during', start: 4.25, end: 4.6, spaceBefore: true },
      { text: 'summer', start: 4.6, end: 5.0, spaceBefore: true },
      { text: 'vacation', start: 5.0, end: 5.5, spaceBefore: true },
    ];
    const text = rawWords.map((w, i) => (i > 0 && w.spaceBefore ? ' ' : '') + w.text).join('');
    const merged = mergeBalancedCues([
      {
        id: '0',
        start: 0,
        end: 5.5,
        text,
        words: rawWords,
      },
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]?.text).toBe('I really enjoyed reading all of the stories');
    expect(merged[1]?.text).toBe('about learning foreign languages during summer vacation');
  });
});

for (const merge of [mergeBalancedCues, mergeSentenceCues]) {
  describe(merge.name + ' mixed word timing', () => {
    it('保留真实词时间与前后缺失片段的边界', () => {
      const anchor = { text: 'learn', start: 2.1, end: 2.7 };
      const result = merge([
        cue('a', 0, 0.8, 'we'),
        cue('b', 1, 1.8, 'can now'),
        { ...cue('c', 2, 3, 'learn'), words: [anchor] },
        cue('d', 3.2, 4, 'a lot.'),
      ]);
      expect(result).toHaveLength(1);
      const words = result[0]!.words!;
      expect(words.map(w => (w.spaceBefore ? ' ' : '') + w.text).join('')).toBe(result[0]!.text);
      expect(words[0]?.end).toBe(0.8);
      expect(words[1]?.start).toBe(1);
      expect(words[2]?.end).toBe(1.8);
      expect(words[3]).toEqual({ ...anchor, spaceBefore: true });
      expect(words[4]?.start).toBe(3.2);
      expect(words[5]?.end).toBe(4);
      expect(wordProgressAt(result[0], 2.3).activeIndex).toBe(3);
      expect(wordProgressAt(result[0], 3.8).activeIndex).toBe(5);
    });

    it('全无词时间时仍使用整句模式', () => {
      expect(merge([cue('a', 0, 1, 'hello'), cue('b', 1, 2, 'world.')])[0]?.words).toBeUndefined();
    });

    it('重叠片段不遮住后续真实词', () => {
      const word = { text: 'go.', start: 1, end: 2 };
      const [line] = merge([cue('a', 0, 1.5, 'let us'), { ...cue('b', 1, 2, 'go.'), words: [word] }]);
      expect(wordProgressAt(line, 1.1).activeIndex).toBe(2);
    });
  });
}
