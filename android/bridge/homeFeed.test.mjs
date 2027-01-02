// Run with node --experimental-strip-types --test android/bridge/homeFeed.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHomeFeed } from './src/homeFeed.ts';

test('home snapshots wait for a matching category, merge late details and page beyond 48', () => {
  let current = 0;
  let first = 0;
  let changed;
  let duration = '';
  let reads = 0;
  const chips = [0, 1, 2].map(index => ({
    textContent: String(index),
    getAttribute: name => name === 'selected' && current === index ? '' : null,
    matches: () => false,
    querySelector: () => null,
  }));
  const card = id => ({
    matches: () => false,
    querySelectorAll: selector => selector.startsWith('yt-thumbnail') ? [{ textContent: duration }] : [],
    querySelector: selector => {
      if (selector.startsWith('a[href')) return { getAttribute: () => '/watch?v=video_' + id };
      if (selector.startsWith('#video-title')) return { textContent: 'Video ' + id, getAttribute: () => '3.5万次观看 2天前' };
      return null;
    },
  });
  const grid = { querySelectorAll: () => {
    reads++;
    return Array.from({ length: 96 }, (_, i) => card(first + i));
  }};
  globalThis.window = { clearTimeout() {}, setTimeout: () => 1 };
  globalThis.MutationObserver = class {
    constructor(cb) { changed = cb; }
    observe() {}
    disconnect() {}
  };
  globalThis.document = {
    querySelector: s => s.includes('rich-grid') ? grid : null,
    querySelectorAll: s => s.includes('chip') ? chips : grid.querySelectorAll(),
  };
  const results = [];
  const feed = createHomeFeed(() => true, el => { current = chips.indexOf(el); }, (_, v) => results.push(v));
  feed.poll();
  assert.equal(results[0].items.length, 48);
  assert.equal(results[0].items[0].meta, '3.5万次观看 · 2天前');
  feed.poll();
  assert.equal(reads, 1);
  feed.select(1, 1);
  feed.select(2, 2);
  feed.poll();
  assert.equal(results.length, 1);
  first = 200;
  feed.poll();
  feed.poll();
  assert.equal(results.length, 2);
  assert.equal(results[1].generation, 2);
  assert.equal(results[1].items[0].videoId, 'video_200');
  duration = '10:15';
  changed();
  feed.poll();
  assert.equal(results[2].items[0].duration, duration);
  feed.more(results[2].items.map(item => item.videoId), 3);
  assert.equal(results[3].append, true);
  assert.equal(results[3].items[0].videoId, 'video_248');
  assert.equal(results[3].items.length, 48);
});
