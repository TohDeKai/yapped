// The story layouts other than the classic one (stat, bars, mascot, roast).
// Each returns the slide's parts; renderSlide adds the frame and footer.
// Which slide gets which layout: src/engine/layouts.ts.

import { daysOn } from '../engine/layouts';
import type { Bar, Slide, Theme } from '../engine/stats';
import { el, mascotEl } from './dom';

export interface Parts {
  cls?: string;
  parts: (HTMLElement | null)[];
  /** Versus only: the colours of the top and bottom halves, painted edge to edge behind the shrunk slide. */
  halves?: [string, string];
}

const top = (s: Slide, bigPx?: number) => {
  const big = s.big ? el('div', 'big', s.big) : null;
  if (big && bigPx) big.style.fontSize = `${bigPx}px`;
  return el('div', 'top', el('div', 'kicker', s.kicker), big, el('h1', 'title', s.title));
};

const roast = (s: Slide) => (s.body ? el('div', 'roast', s.body) : null);

/** Big-number size for a string of n characters, capped at `max`. */
export function numSize(text: string, max: number): number {
  const n = [...text].length;
  const size = n <= 2 ? 380 : n <= 3 ? 300 : n <= 4 ? 250 : n <= 5 ? 210 : n <= 7 ? 170 : n <= 10 ? 130 : 104;
  return Math.min(size, max);
}

/** "12 min" -> ["12", "min"]; a value with several numbers ("1 h 42 min") stays whole. */
export function splitValue(display: string): [string, string] {
  const m = display.match(/^(\S+)\s+(.+)$/);
  if (!m || !/^[\d.,:]+[×%]?$/.test(m[1]) || /\d/.test(m[2])) return [display, ''];
  return [m[1], m[2]];
}

// ---------- versus: one person against the other ----------

/** The two halves' colours, starting from the slide's own. */
const VS_PAIR: Record<Theme, [Theme, Theme]> = {
  mint: ['mint', 'pink'],
  blue: ['blue', 'kaya'],
  pink: ['pink', 'mint'],
  kaya: ['kaya', 'blue'],
  chilli: ['chilli', 'blue'],
  purple: ['kaya', 'pink'],
  midnight: ['mint', 'pink'],
};

/** Sizes a versus number (and its unit at 0.3em) to fit 640px, beside the mascot. */
export function vsSize(num: string, unit: string): number {
  const glyphs = [...num].reduce((w, c) => w + (c === '%' ? 0.85 : c === ',' || c === '.' ? 0.3 : 0.58), 0);
  const em = glyphs + (unit ? 0.17 * [...unit].length + 0.05 : 0) + 0.1;
  return Math.round(Math.min(360, 640 / em));
}

function side(b: Bar, cls: string, extra: HTMLElement | null): HTMLElement {
  const [num, unit] = splitValue(b.display);
  const n = el('div', 'vs-num', num, unit ? el('small', '', unit) : null);
  n.style.fontSize = `${vsSize(num, unit)}px`;
  return el('div', `vs-half ${cls}`, el('div', 'vs-name', b.label), n, extra);
}

export function versus(s: Slide): Parts {
  const [a, b] = s.bars!;
  const [ca, cb] = VS_PAIR[s.theme];
  const root = el(
    'div',
    'vs-wrap',
    side(a, `vs-a vs-${ca}`, el('h1', 'title', s.title)),
    side(b, `vs-b vs-${cb}`, s.body ? el('div', 'vs-body', s.body) : null),
    el('div', 'vs-badge', 'VS'),
    mascotEl(s.mascot, 'vs-mascot sticker'),
  );
  return { parts: [el('div', 'kicker vs-kicker', s.kicker), root], halves: [ca, cb] };
}

// ---------- towers: two counts as tall bars ----------

export function towers(s: Slide): Parts {
  const bars = s.bars!;
  const max = Math.max(...bars.map((b) => b.value), 1e-9);
  const win = bars[0].value >= bars[1].value ? 0 : 1;
  const val = (b: Bar) => {
    const v = el('div', 'tw-val', b.display);
    v.style.fontSize = `${Math.round(Math.min(120, 340 / (0.6 * Math.max([...b.display].length, 1))))}px`;
    return v;
  };
  const cols = bars.map((b, i) => {
    const hi = i === win;
    const col = el('div', 'tw-col', hi ? mascotEl(s.mascot, 'tw-perch sticker') : null, hi ? val(b) : null);
    col.style.setProperty('--h', `${Math.max(3, (58 * b.value) / max)}%`);
    col.style.setProperty('--d', `${0.4 + i * 0.15}s`);
    return el('div', `tw ${hi ? 'tw-hi' : 'tw-lo'}`, hi ? null : val(b), col, el('div', 'tw-who', b.label));
  });
  return { parts: [top(s, s.big ? Math.min(numSize(s.big, 170), 170) : undefined), el('div', 'towers', ...cols), roast(s)] };
}

// ---------- dots: a year of days ----------

const MONTH_LETTERS = 'JFMAMJJASOND';

export function dots(s: Slide, year: number): Parts {
  const d = s.days!;
  const on = daysOn(d);
  const inRange = (i: number, r?: [number, number]) => !!r && i >= r[0] && i <= r[1];
  const rows = [...MONTH_LETTERS].map((letter, m) => {
    const first = Math.round((Date.UTC(year, m, 1) - Date.UTC(year, 0, 1)) / 86400000);
    const len = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    const cells = Array.from({ length: 31 }, (_, k) => {
      const i = first + k;
      if (k >= len || i >= d.len) return el('i', 'na');
      if (inRange(i, d.gap)) return el('i', 'gap');
      if (on[i]) return el('i', inRange(i, d.hi) ? 'hi' : 'on');
      return el('i');
    });
    return el('div', 'dots-row', el('span', 'dots-m', letter), ...cells);
  });
  const key = el(
    'div',
    'dots-key',
    el('span', 'k-on', 'texted'),
    d.hi ? el('span', 'k-hi', 'the streak') : null,
    d.gap ? el('span', 'k-gap', 'the silence') : null,
  );
  return { parts: [top(s, s.big ? Math.min(numSize(s.big, 200), 200) : undefined), el('div', 'dots', ...rows, key), roast(s)] };
}

// ---------- bubble: one word, shouted ----------

/** Fits the shout inside the bubble: the longest word sets the size. */
export function shoutSize(text: string): number {
  const longest = Math.max(...text.split(/\s+/).map((w) => [...w].length), 1);
  const lines = Math.ceil([...text].length / Math.max(longest, 7));
  return Math.round(Math.min(230, 700 / (0.6 * longest), lines > 3 ? 150 : 230));
}

export function bubble(s: Slide): Parts {
  const shout = el('div', 'shout', s.big!);
  shout.style.fontSize = `${shoutSize(s.big!)}px`;
  return {
    parts: [
      el('div', 'kicker', s.kicker),
      el('div', 'speech', shout),
      el('h1', 'title', s.title),
      s.body ? el('div', 'bubble-body', s.body) : null,
      mascotEl(s.mascot, 'bubble-mascot sticker'),
    ],
  };
}

// ---------- receipt: the finale ----------

/** A torn-paper edge, top and bottom, as a clip path. */
function tornEdge(teeth = 28, depth = 26): string {
  const pts: string[] = [];
  for (let i = 0; i <= teeth * 2; i++) pts.push(`${((100 * i) / (teeth * 2)).toFixed(2)}% ${i % 2 ? 0 : depth}px`);
  for (let i = teeth * 2; i >= 0; i--) pts.push(`${((100 * i) / (teeth * 2)).toFixed(2)}% calc(100% - ${i % 2 ? 0 : depth}px)`);
  return `polygon(${pts.join(',')})`;
}

export function receipt(s: Slide): Parts {
  const rows = (s.lists ?? []).flatMap((l) => l.items);
  const paper = el(
    'div',
    'paper',
    el('div', 'paper-logo', 'yapped', el('span', 'dot', '.')),
    el('div', 'paper-meta', s.kicker),
    el('div', 'paper-hr'),
    ...rows.map((r) => el('div', 'paper-row', el('span', 'paper-item', r.text), el('span', 'paper-count', r.count ?? ''))),
    el('div', 'paper-hr'),
    el('div', 'paper-total', s.title),
    s.body ? el('div', 'paper-body', s.body) : null,
    el('div', 'paper-hr'),
    el('div', 'paper-thanks', 'No refunds. Keep yapping.'),
    el('div', 'paper-barcode'),
  );
  paper.style.clipPath = tornEdge();
  return { parts: [paper] };
}
