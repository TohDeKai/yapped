// Which layout a story is drawn with. The layout comes from the story's id (and
// what data it carries), never from a share link, so links made before layouts
// existed still open and the frozen link dictionary stays as it is.

import type { Slide } from './stats';

export type Layout = 'classic' | 'versus' | 'towers' | 'dots' | 'bubble' | 'receipt';

/** Stories with a layout of their own. Anything else is classic. */
export const LAYOUT_BY_ID: Record<string, Exclude<Layout, 'classic'>> = {
  // one person against the other: a number each, face to face
  yapper: 'versus',
  'reply-speed': 'versus',
  'first-texter': 'versus',
  'double-texter': 'versus',
  reaching: 'versus',
  essayist: 'versus',
  'me-me-me': 'versus',
  simp: 'versus',
  // two counts as tall bars
  goodnight: 'towers',
  love: 'towers',
  sorry: 'towers',
  'seen-zoned': 'towers',
  'fake-goodnight': 'towers',
  'one-sided-gn': 'towers',
  'laugh-meter': 'towers',
  'meme-lord': 'towers',
  'dry-texter': 'towers',
  // a year of days
  streak: 'dots',
  'cold-war': 'dots',
  'g-streak': 'dots',
  'g-dead': 'dots',
  // one word, shouted
  'caps-lock': 'bubble',
  pottymouth: 'bubble',
  birthday: 'bubble',
  singlish: 'bubble',
  'g-pottymouth': 'bubble',
  'g-singlish': 'bubble',
  // the end
  finale: 'receipt',
  'g-finale': 'receipt',
};

/** The layout a slide is drawn with, falling back to classic when it lacks the data its layout needs. */
export function layoutOf(s: Pick<Slide, 'id' | 'bars' | 'days' | 'big' | 'lists'>): Layout {
  const want = LAYOUT_BY_ID[s.id];
  if (want === 'versus' || want === 'towers') return s.bars?.length === 2 ? want : 'classic';
  if (want === 'dots') return s.days ? want : 'classic';
  if (want === 'bubble') return s.big ? want : 'classic';
  if (want === 'receipt') return s.lists?.length ? want : 'classic';
  return 'classic';
}

/**
 * Versus slides put one person on top: the one the headline is about (the
 * faster replier, the later one, the bigger yapper), else the bigger number.
 * Done here, not when drawing, so story links keep the same order.
 */
export function orderVersus<T extends Pick<Slide, 'id' | 'bars' | 'days' | 'big' | 'lists' | 'who'>>(s: T): T {
  if (layoutOf(s) !== 'versus') return s;
  const [a, b] = s.bars!;
  const flip = s.who === a.label ? false : s.who === b.label ? true : b.value > a.value;
  return flip ? { ...s, bars: [b, a] } : s;
}

/**
 * Reorders the free stories so no layout shows twice in a row. Slides where
 * `pinned` says so (fixed and opening stories) keep their place. Among the
 * stories that don't clash, the layout with the most stories left goes first,
 * so the leftovers don't pile up at the end.
 */
export function spreadLayouts<T extends Pick<Slide, 'id' | 'bars' | 'days' | 'big' | 'lists'>>(
  slides: T[],
  pinned: (s: T) => boolean,
): T[] {
  const out: (T | null)[] = slides.map((s) => (pinned(s) ? s : null));
  const rest = slides.filter((s) => !pinned(s));
  const left = (l: Layout) => rest.filter((s) => layoutOf(s) === l).length;
  for (let i = 0; i < out.length; i++) {
    if (out[i]) continue;
    const prev = i > 0 ? layoutOf(out[i - 1]!) : null;
    const nextSlide = out[i + 1];
    const next = nextSlide ? layoutOf(nextSlide) : null;
    let pick = -1;
    let most = -1;
    rest.forEach((s, j) => {
      const l = layoutOf(s);
      if (l === prev || l === next) return;
      const n = left(l);
      if (n > most) {
        most = n;
        pick = j;
      }
    });
    out[i] = rest.splice(Math.max(pick, 0), 1)[0];
  }
  return out as T[];
}

// ---------- day dots ----------

export interface DayDots {
  /** Days with messages, one bit per day from 1 January, as base64url. */
  mask: string;
  /** How many days the mask covers (up to the last message). */
  len: number;
  /** First and last day (0 = 1 January) of the highlighted run, such as a streak. */
  hi?: [number, number];
  /** First and last day of a silence. */
  gap?: [number, number];
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Day of the year, 0 = 1 January, for a "YYYY-MM-DD" day. */
export const dayIndex = (day: string, year: number) => Math.round((Date.parse(day) - Date.UTC(year, 0, 1)) / 86400000);

/** Packs which days had messages (6 days per character). */
export function dayDots(days: Iterable<string>, year: number, hi?: [string, string], gap?: [string, string]): DayDots {
  const idx = [...days].map((d) => dayIndex(d, year)).filter((i) => i >= 0 && i < 366);
  const len = Math.max(0, ...idx.map((i) => i + 1));
  const bits = new Array(Math.ceil(len / 6) * 6).fill(0);
  for (const i of idx) bits[i] = 1;
  let mask = '';
  for (let i = 0; i < bits.length; i += 6) mask += B64[bits.slice(i, i + 6).reduce((a, b, k) => a | (b << k), 0)];
  const range = (r?: [string, string]): [number, number] | undefined =>
    r ? [Math.max(0, dayIndex(r[0], year)), Math.min(len - 1, dayIndex(r[1], year))] : undefined;
  const h = range(hi);
  const g = range(gap);
  return { mask, len, ...(h && h[0] <= h[1] ? { hi: h } : {}), ...(g && g[0] <= g[1] ? { gap: g } : {}) };
}

/** Unpacks a mask into one boolean per day. */
export function daysOn(d: DayDots): boolean[] {
  const out: boolean[] = [];
  for (let i = 0; i < d.len; i++) {
    const v = B64.indexOf(d.mask[Math.floor(i / 6)] ?? 'A');
    out.push(((v >> (i % 6)) & 1) === 1);
  }
  return out;
}

export const validDayDots = (d: any): d is DayDots => {
  const n = (x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 366;
  const r = (x: any) => x === undefined || (Array.isArray(x) && x.length === 2 && n(x[0]) && n(x[1]) && x[0] <= x[1]);
  return (
    !!d &&
    typeof d === 'object' &&
    typeof d.mask === 'string' &&
    d.mask.length <= 61 &&
    [...d.mask].every((c: string) => B64.includes(c)) &&
    n(d.len) &&
    r(d.hi) &&
    r(d.gap)
  );
};
