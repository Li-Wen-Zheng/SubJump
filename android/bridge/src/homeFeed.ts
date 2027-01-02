const chipSelector = 'yt-chip-cloud-chip-renderer, yt-chip-view-model';
const cardSelector = 'ytd-rich-item-renderer';
const text = (el?: Element | null) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
const selected = (el: Element) =>
  el.getAttribute('selected') === '' || el.getAttribute('selected') === 'true' ||
  el.matches('[aria-selected="true"], [aria-pressed="true"]') ||
  !!el.querySelector('[aria-selected="true"], [aria-pressed="true"]');

function chipElements() {
  const bar = document.querySelector('ytd-browse:not([hidden]) ytd-feed-filter-chip-bar-renderer');
  return Array.from((bar ?? document).querySelectorAll<HTMLElement>(chipSelector));
}

function readCard(card: Element) {
  if (card.matches('[hidden]') || card.querySelector('ytd-ad-slot-renderer, ytd-display-ad-renderer, ytd-reel-item-renderer')) return;
  const link = card.querySelector('a[href*="/watch?v="]');
  const videoId = /[?&]v=([a-zA-Z0-9_-]{6,20})/.exec(link?.getAttribute('href') || '')?.[1];
  const heading = card.querySelector('#video-title, a#video-title-link, h3 a, .yt-lockup-metadata-view-model__title');
  const title = text(heading) || heading?.getAttribute('title')?.trim();
  if (!videoId || !title) return;

  // Different desktop rollouts render the stats in a different row, or lazily after scrolling.
  const rows = card.querySelectorAll('.yt-content-metadata-view-model__metadata-row, .ytContentMetadataViewModelMetadataRow');
  const model = (card as Element & { data?: {
    content?: { lockupViewModel?: {
      metadata?: { lockupMetadataViewModel?: { metadata?: { contentMetadataViewModel?: {
        metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }>;
      } } } };
    } };
  } }).data?.content?.lockupViewModel;
  const parts = model?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows
    ?.flatMap(row => row.metadataParts?.map(part => part.text?.content?.trim() || '') ?? []) ?? [];
  const channel = text(card.querySelector('ytd-channel-name a, #channel-name, a[href^="/@"], a[href^="/channel/"]')) ||
    text(rows[0]?.querySelector('span')) || parts[0] || '';
  const metaNodes = card.querySelectorAll('yt-content-metadata-view-model span, .ytContentMetadataViewModelHost span, #metadata-line span');
  const labels = [heading?.getAttribute?.('aria-label'), link?.getAttribute('aria-label'),
    card.querySelector('[aria-label*="次观看"], [aria-label*="观看次数"], [aria-label*=" views"]')?.getAttribute('aria-label')];
  const stats = /(?:[\d,.]+\s*[万亿萬億]?\s*次(?:观看|觀看)|(?:观看次数|觀看次數)[:：]?\s*[\d,.]+\s*[万亿萬億]?\s*次?|[\d,.]+\s*[KMB]?\s*views?|\d+\s*(?:分钟|小時|小时|天|周|个月|年)前|\d+\s*(?:minute|hour|day|week|month|year)s? ago)/gi;
  const fields = [...parts, ...Array.from(metaNodes, text), ...labels.map(s => s || '')]
    .filter(t => t && t !== channel);
  const matches = fields.flatMap(t => t.match(stats) ?? []).map(t => t.trim());
  const views = matches.find(t => /观看|觀看|views?/i.test(t));
  const age = matches.find(t => /前|ago/i.test(t));
  const meta = [views, age].filter(Boolean).join(' · ');
  const badges = card.querySelectorAll('yt-thumbnail-badge-view-model, yt-thumbnail-overlay-badge-view-model, .yt-badge-shape__text, .ytBadgeShapeText, .badge-shape-wiz__text, ytd-thumbnail-overlay-time-status-renderer, .ytThumbnailOverlayBadgeViewModelHost');
  const duration = Array.from(badges, text).join(' ').match(/\b(?:\d+:)?\d{1,2}:\d{2}\b/)?.[0] || '';
  return { videoId, title, channel, meta, duration, thumbUrl: 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' };
}

export function createHomeFeed(
  isHome: () => boolean,
  click: (el: HTMLElement) => void,
  emit: (type: string, payload: Record<string, unknown>) => void,
) {
  let generation = 0;
  let signature = '';
  let dirty = true;
  let observed: Element | null = null;
  let timer = 0;
  let selection: { index: number; before: string; candidate: string; started: number } | null = null;
  let page: { known: Set<string>; started: number } | null = null;
  const observer = new MutationObserver(() => { dirty = true; });

  function reset() {
    window.clearTimeout(timer);
    observer.disconnect();
    observed = null;
    selection = null;
    page = null;
    generation = 0;
    signature = '';
    dirty = true;
  }

  function sample() {
    if (!isHome() || document.hidden) return;
    const grid = document.querySelector('ytd-browse:not([hidden]) ytd-rich-grid-renderer') ??
      document.querySelector('ytd-rich-grid-renderer');
    if (grid !== observed) {
      observer.disconnect();
      observed = grid;
      dirty = true;
      if (grid) observer.observe(grid, { childList: true, subtree: true, characterData: true });
    }
    if (!dirty && !page && !selection) return;
    const elements = chipElements();
    const chips = elements.map((el, index) => ({ label: text(el), index, selected: selected(el) }))
      .filter(c => c.label && c.label.length <= 32).slice(0, 32);
    const seen = new Set<string>();
    const items = [];
    for (const card of (grid ?? document).querySelectorAll(cardSelector)) {
      const item = readCard(card);
      if (!item || seen.has(item.videoId) || page?.known.has(item.videoId)) continue;
      seen.add(item.videoId);
      items.push(item);
      if (items.length >= 48) break;
    }
    if (selection) {
      const top = items.slice(0, 3).map(v => v.videoId).join(',');
      if (!chips.some(c => c.index === selection?.index && c.selected) ||
          !top || top === selection.before || items.length < 3) return;
      // Require the new top row to survive a second observation after the chip transition.
      if (top !== selection.candidate) {
        selection.candidate = top;
        return;
      }
      selection = null;
    }
    if (page && !items.length) {
      const elapsed = performance.now() - page.started;
      const continuation = grid?.querySelector('ytd-continuation-item-renderer');
      if (elapsed < 5000) {
        if (continuation) continuation.scrollIntoView({ block: 'end' });
        else window.scrollTo(0, document.documentElement.scrollHeight);
        return;
      }
      emit('homeFeedSnapshot', { generation, append: true, items: [], end: !!grid && !continuation });
      page = null;
      return;
    }
    if (!items.length) return;
    const append = !!page;
    page = null;
    dirty = append || !grid;
    const sig = JSON.stringify([items, chips]);
    if (append || sig !== signature) {
      if (!append) signature = sig;
      emit('homeFeedSnapshot', { items, chips, generation, append });
    }
  }

  function poll() {
    window.clearTimeout(timer);
    if (!isHome()) {
      if (observed || page || selection || generation) reset();
      return;
    }
    if (selection && performance.now() - selection.started > 6500) {
      selection = null;
      emit('homeFeedError', { generation });
      return;
    }
    sample();
    if (page || selection) timer = window.setTimeout(poll, 260);
  }

  return {
    reset,
    poll,
    select(index: number, id: number) {
      const target = chipElements()[index];
      if (!target || !isHome()) return;
      generation = id;
      page = null;
      signature = '';
      const first = Array.from(document.querySelectorAll(cardSelector)).slice(0, 12)
        .map(readCard).filter(Boolean).slice(0, 3).map(v => v?.videoId).join(',');
      selection = { index, before: selected(target) ? '' : first, candidate: '', started: performance.now() };
      if (!selected(target)) click(target.querySelector<HTMLElement>('button, [role="button"], #chip-container') ?? target);
      poll();
    },
    more(known: string[], id: number) {
      if (!isHome()) return;
      generation = id;
      selection = null;
      page = { known: new Set(known), started: performance.now() };
      poll();
    },
  };
}
