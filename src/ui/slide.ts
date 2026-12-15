// Renders one slide as a fixed 1080×1920 element, in the Yapped brand style:
// stat on top, mascot in the middle, the roast in a speech bubble, then the
// footer. The viewer scales it to fit; the exporter snapshots it at full size.

import type { ListRow, Mascot, Slide, SlideList } from '../engine/stats';
import { SITE_URL } from '../config';

export const W = 1080;
export const H = 1920;

type Child = Node | string | null | undefined | false;

export function el(tag: string, cls?: string, ...children: Child[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) if (c) e.append(c); // strings become text nodes, never HTML
  return e;
}

// Mascot SVGs ship with the app (no network). They are our own brand files,
// so inlining their markup is safe; chat data never goes through innerHTML.
const MASCOT_SVG = Object.fromEntries(
  Object.entries(
    import.meta.glob('../assets/mascots/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
  ).map(([path, svg]) => [
    path.split('/').pop()!.replace('.svg', ''),
    svg.replace(/<metadata[\s\S]*?<\/metadata>/g, '').replace(/\s*xmlns:c2pa="[^"]*"/g, ''),
  ]),
) as Record<Mascot, string>;

export function mascotEl(name: Mascot, cls = 'mascot'): HTMLElement {
  const wrap = el('div', cls);
  wrap.innerHTML = MASCOT_SVG[name] ?? MASCOT_SVG.yappy;
  return wrap;
}

function bigSize(text: string): number {
  const n = [...text].length;
  if (n <= 4) return 300;
  if (n <= 7) return 230;
  if (n <= 10) return 170;
  if (n <= 14) return 130;
  return 104;
}

function bars(s: Slide): HTMLElement | null {
  if (!s.bars?.length) return null;
  const max = Math.max(...s.bars.map((b) => b.value), 1e-9);
  return el(
    'div',
    'bars',
    ...s.bars.map((b, i) => {
      const fill = el('div', 'bar-fill');
      fill.style.setProperty('--w', `${Math.max(6, (100 * b.value) / max)}%`);
      fill.style.setProperty('--d', `${0.5 + i * 0.15}s`);
      return el(
        'div',
        'bar',
        el('div', 'bar-label', el('span', '', b.label), el('span', 'bar-value', b.display)),
        el('div', 'bar-track', fill),
      );
    }),
  );
}

function chart(s: Slide): HTMLElement | null {
  if (!s.chart) return null;
  const { values, highlight, kind } = s.chart;
  const max = Math.max(...values, 1);
  const labels =
    kind === 'hours'
      ? values.map((_, h) => (h % 6 === 0 ? `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}` : ''))
      : ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  return el(
    'div',
    `chart chart-${kind}`,
    ...values.map((v, i) => {
      const col = el('div', 'col' + (i === highlight ? ' hot' : ''), el('div', 'col-bar'), el('div', 'col-label', labels[i]));
      col.style.setProperty('--h', `${Math.max(2, (100 * v) / max)}%`);
      col.style.setProperty('--d', `${0.4 + i * 0.03}s`);
      return col;
    }),
  );
}

// List rows never wrap: a long word shrinks the whole list instead. Widths are
// estimates in em of the display font, so the check script (scripts/check-slides.mjs)
// measures the real thing; anything still too wide is cut with an ellipsis.
const CONTENT_W = W - 2 * 96;
const COL_GAP = 48;
const LIST_MAX = 66;
const LIST_MIN = 44;
const len = (t: string) => [...t].length;

export function listFontSize(l: SlideList, cols: number): number {
  const colW = (CONTENT_W - COL_GAP * (cols - 1)) / cols;
  const rows = [...l.items, ...(l.emoji ? [l.emoji] : [])];
  const em = Math.max(
    ...rows.map((r) => {
      if (l.ranked === false) return 0.64 * len((r.count ?? '') + r.text) + 0.3; // "157 messages"
      const count = r.count ? 0.36 * len(r.count) + 0.4 : 0; // count is set at 0.6em
      return 1.3 + 0.64 * len(r.text) + count;
    }),
    1,
  );
  return Math.round(Math.max(LIST_MIN, Math.min(LIST_MAX, colW / em)));
}

// Ranked rows read "word ... 42×"; plain rows read "157 messages".
function row(r: ListRow, ranked: boolean): HTMLElement {
  const text = el('span', 'li-text', r.text);
  const count = r.count ? el('span', 'li-count', r.count) : null;
  return ranked ? el('li', '', text, count) : el('li', '', count, text);
}

function lists(s: Slide): HTMLElement | null {
  if (!s.lists?.length) return null;
  const cols = s.lists.length;
  return el(
    'div',
    `lists n${cols}`,
    ...s.lists.map((l) => {
      const ranked = l.ranked !== false;
      const list = el(ranked ? 'ol' : 'ul', '', ...l.items.map((r) => row(r, ranked)));
      const size = `${listFontSize(l, cols)}px`;
      list.style.fontSize = size;
      const emoji = l.emoji ? el('ul', 'li-emoji', row(l.emoji, true)) : null;
      if (emoji) emoji.style.fontSize = size;
      return el('div', ranked ? 'list' : 'list plain', el('div', 'list-who', l.who), list, emoji);
    }),
  );
}

export function renderSlide(s: Slide, _index: number, year: number): HTMLElement {
  // A leaderboard of 4+ rows needs the room: it drops the giant number.
  const many = (s.bars?.length ?? 0) > 3;
  const big = s.big && !many ? el('div', 'big', s.big) : null;
  if (big) big.style.fontSize = `${bigSize(s.big!)}px`;
  const data = bars(s) ?? chart(s) ?? lists(s);
  const root = el(
    'div',
    `slide theme-${s.theme} slide-${s.id}${data ? ' has-data' : ''}${many ? ' many-bars' : ''}`,
    el('div', 'top', el('div', 'kicker', s.kicker), big, el('h1', 'title', s.title)),
    data,
    mascotEl(s.mascot),
    s.body ? el('div', 'roast', s.body) : null,
    el(
      'div',
      'footer',
      el('span', 'wordmark', 'yapped', el('span', 'dot', '.')),
      el('span', 'tag', `#Yapped${year}`),
      el('span', 'cta', SITE_URL ? `Make yours → ${SITE_URL}` : 'Make yours ↗'),
    ),
  );
  root.style.width = `${W}px`;
  root.style.height = `${H}px`;
  return root;
}
