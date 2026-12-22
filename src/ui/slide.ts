// Renders one slide as a fixed 1080×1920 element, in the Yapped brand style:
// stat on top, mascot in the middle, the roast in a speech bubble, then the
// footer. The viewer scales it to fit; the exporter snapshots it at full size.
//
// The slide is laid out at 1080×1920, then shrunk into SAFE so TikTok's caption,
// username and buttons (and Instagram's bars) don't cover it once it's posted.
// The background still runs edge to edge.

import type { ListRow, Slide, SlideList } from '../engine/stats';
import { el, mascotEl } from './dom';
import { layoutOf } from '../engine/layouts';
import { type Parts, bubble, dots, receipt, towers, versus } from './layouts';
import { SITE_URL } from '../config';

export const W = 1080;
export const H = 1920;

export { el, mascotEl } from './dom';

/**
 * Where the slide's content sits in the exported image. Keeps clear of TikTok's
 * top tabs (~150px), the like/comment/share column on the right (~140px) and
 * the caption and username at the bottom (~380px).
 */
export const SAFE = { x: 111, y: 150, k: 0.72 };

/** Versus halves, drawn full bleed so their slant lines up with the shrunk slide. */
function halvesBleed([ca, cb]: [string, string]): HTMLElement[] {
  const { x, y, k } = SAFE;
  // In slide units: the top half's slant runs from (0, 1060) to (1080, 784.4),
  // the bottom half's from (0, 1135.6) to (1080, 860). See .vs-a / .vs-b.
  const slope = (784.4 - 1060) / 1080;
  const at = (y0: number, px: number) => (y + k * y0 + slope * (px - x)).toFixed(1);
  const a = el('div', `vs-bleed vs-${ca}`);
  a.style.clipPath = `polygon(0 0, ${W}px 0, ${W}px ${at(1060, W)}px, 0 ${at(1060, 0)}px)`;
  const b = el('div', `vs-bleed vs-${cb}`);
  b.style.clipPath = `polygon(0 ${at(1135.6, 0)}px, ${W}px ${at(1135.6, W)}px, ${W}px ${H}px, 0 ${H}px)`;
  return [a, b];
}

/** "https://yapped2026.lol/" → "yapped2026.lol", for slides people read off a phone. */
export const bareDomain = (url: string) => url.replace(/^https?:\/\//, '').replace(/\/$/, '');

function bigSize(text: string): number {
  const n = [...text].length;
  if (n <= 4) return 300;
  if (n <= 6) return 230;
  if (n <= 7) return 200;
  if (n <= 10) return 150;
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

const SVG = 'http://www.w3.org/2000/svg';
function svgEl(tag: string, attrs: Record<string, string | number>): SVGElement {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

const MONTH_LETTERS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

/** Messages a day, by month: last year dashed and faint, this year bold, with a dot on the latest month. */
function trend(values: number[], prev: number[], year: number): HTMLElement {
  const w = 888;
  const h = 300;
  const pad = 14;
  const n = Math.max(values.length, 1);
  const max = Math.max(...values, ...prev, 1);
  const x = (i: number) => (n === 1 ? w / 2 : pad + (i * (w - 2 * pad)) / (n - 1));
  const y = (v: number) => h - pad - (v * (h - 2 * pad)) / max;
  const line = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'trend-svg' });
  svg.append(svgEl('path', { d: line(prev), class: 'trend-prev' }), svgEl('path', { d: line(values), class: 'trend-now', pathLength: 1 }));
  const last = values.length - 1;
  if (last >= 0) svg.append(svgEl('circle', { cx: x(last), cy: y(values[last]), r: 16, class: 'trend-dot' }));
  const labels = el('div', 'trend-labels', ...values.map((_, i) => el('span', '', MONTH_LETTERS[i] ?? '')));
  const legend = el(
    'div',
    'trend-legend',
    el('span', 'key key-prev', String(year - 1)),
    el('span', 'key key-now', String(year)),
    el('span', 'trend-unit', 'messages a day'),
  );
  const wrap = el('div', 'chart chart-trend', legend, svg as unknown as HTMLElement, labels);
  return wrap;
}

function chart(s: Slide, year: number): HTMLElement | null {
  if (!s.chart) return null;
  if (s.chart.kind === 'trend') return trend(s.chart.values, s.chart.prev ?? [], year);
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
  const spark = rows.some((r) => r.spark) ? 3.4 : 0; // the before/after pair at the end of the row
  const em = Math.max(
    ...rows.map((r) => {
      if (l.ranked === false) return 0.64 * len((r.count ?? '') + r.text) + 0.3 + spark; // "157 messages"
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
  return ranked ? el('li', '', text, count) : el('li', '', count, text, sparkEl(r.spark));
}

/** Last year (faint) over this year (bold), as two short bars. */
function sparkEl(pair?: [number, number]): HTMLElement | null {
  if (!pair) return null;
  const max = Math.max(...pair, 1e-9);
  const bar = (v: number, cls: string) => {
    const b = el('span', cls);
    b.style.setProperty('--w', `${Math.max(8, (100 * v) / max)}%`);
    return b;
  };
  return el('span', 'spark', bar(pair[0], 'spark-prev'), bar(pair[1], 'spark-now'));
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

/** The original layout: stat on top, data, mascot, roast. */
function classic(s: Slide, year: number): Parts {
  // Leaderboards need the room, so their big number shrinks, but it stays: many titles finish its sentence.
  const many = (s.bars?.length ?? 0) > 3;
  const big = s.big ? el('div', 'big', s.big) : null;
  if (big) big.style.fontSize = `${many ? Math.min(bigSize(s.big!), 120) : bigSize(s.big!)}px`;
  const data = bars(s) ?? chart(s, year) ?? lists(s);
  return {
    cls: `${data ? ' has-data' : ''}${many ? ' many-bars' : ''}`,
    parts: [
      el('div', 'top', el('div', 'kicker', s.kicker), big, el('h1', 'title', s.title)),
      data,
      mascotEl(s.mascot),
      s.body ? el('div', 'roast', s.body) : null,
    ],
  };
}

export function renderSlide(s: Slide, _index: number, year: number): HTMLElement {
  const kind = layoutOf(s);
  const {
    cls = '',
    parts,
    halves,
  } = kind === 'versus'
    ? versus(s)
    : kind === 'towers'
      ? towers(s)
      : kind === 'dots'
        ? dots(s, year)
        : kind === 'bubble'
          ? bubble(s)
          : kind === 'receipt'
            ? receipt(s)
            : classic(s, year);
  const slide = el(
    'div',
    `slide theme-${s.theme} slide-${s.id} layout-${kind}${cls}`,
    ...parts,
    el(
      'div',
      'footer',
      el('span', 'wordmark', 'yapped', el('span', 'dot', '.')),
      el('span', 'cta', SITE_URL ? bareDomain(SITE_URL) : 'Make yours ↗'),
    ),
  );
  slide.style.width = `${W}px`;
  slide.style.height = `${H}px`;
  slide.style.transform = `translate(${SAFE.x}px, ${SAFE.y}px) scale(${SAFE.k})`;
  const root = el('div', `story theme-${s.theme} layout-${kind}`, ...(halves ? halvesBleed(halves) : []), slide);
  root.style.width = `${W}px`;
  root.style.height = `${H}px`;
  return root;
}
