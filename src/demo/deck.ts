// The demo editor's deck: a list of finished slides that can be edited by hand
// for marketing shots. Plain data and pure functions, so it can be tested
// without a browser. Only loaded in dev builds (see main.ts).

import { gallery, GALLERY_YEAR } from '../about/gallery';
import { parseExport } from '../engine/parse';
import { dayDots, layoutOf, type DayDots } from '../engine/layouts';
import { MASCOT_THEME } from '../engine/mascots';
import { pickSlides, type Mascot, type Slide, type Theme } from '../engine/stats';
import { rickAndMorty } from '../about/demo-chats';

export interface Deck {
  year: number;
  slides: Slide[];
}

export const STORAGE_KEY = 'yapped-demo-deck';

export const MASCOTS = Object.keys(MASCOT_THEME) as Mascot[];
export const THEMES: Theme[] = ['mint', 'blue', 'pink', 'kaya', 'chilli', 'purple', 'midnight'];

/** A starting deck: the Rick and Morty nice deck at the default length. */
export function seedDeck(): Deck {
  const chat = parseExport(rickAndMorty(true), GALLERY_YEAR);
  return { year: GALLERY_YEAR, slides: clone(pickSlides(chat, 'nice').slides) };
}

export interface Template {
  key: string;
  name: string;
  slide: Slide;
}

/** Every story Yapped can tell, duo and group, to add as a new card. */
export function templates(): Template[] {
  const out: Template[] = [];
  for (const kind of ['duo', 'group'] as const) {
    for (const c of gallery(kind)) {
      const key = `${kind}:${c.slide.id}:${c.label}`;
      out.push({ key, name: `${kind === 'group' ? 'Group: ' : ''}${c.slide.kicker} (${c.slide.id}, ${c.label})`, slide: c.slide });
    }
  }
  return out;
}

export const clone = <T>(x: T): T => structuredClone(x);

export function move(deck: Deck, from: number, to: number): Deck {
  if (to < 0 || to >= deck.slides.length || from === to) return deck;
  const slides = [...deck.slides];
  const [s] = slides.splice(from, 1);
  slides.splice(to, 0, s!);
  return { ...deck, slides };
}

export function duplicate(deck: Deck, i: number): Deck {
  const slides = [...deck.slides];
  slides.splice(i + 1, 0, clone(slides[i]!));
  return { ...deck, slides };
}

export function remove(deck: Deck, i: number): Deck {
  return { ...deck, slides: deck.slides.filter((_, k) => k !== i) };
}

export function insert(deck: Deck, at: number, slide: Slide): Deck {
  const slides = [...deck.slides];
  slides.splice(at, 0, clone(slide));
  return { ...deck, slides };
}

export function replace(deck: Deck, i: number, slide: Slide): Deck {
  return { ...deck, slides: deck.slides.map((s, k) => (k === i ? slide : s)) };
}

// Text a viewer reads. Ids, groups, themes, mascots and the dots mask are left alone.
const SKIP = new Set(['id', 'group', 'theme', 'mascot', 'tone', 'mask', 'kind']);

function swapIn<T>(x: T, swap: (s: string) => string, key = ''): T {
  if (typeof x === 'string') return (SKIP.has(key) ? x : swap(x)) as T;
  if (Array.isArray(x)) return x.map((v) => swapIn(v, swap)) as T;
  if (x && typeof x === 'object') {
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, swapIn(v, swap, k)])) as T;
  }
  return x;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Swaps names across every card at once. Whole words only, so "Rick" doesn't
 * touch "Ricky". Pairs are applied together, so swapping A and B works.
 */
export function rename(deck: Deck, pairs: [string, string][]): Deck {
  const live = pairs.filter(([from]) => from.trim());
  if (!live.length) return deck;
  const map = new Map(live.map(([f, t]) => [f.trim(), t]));
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...map.keys()].map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  const swap = (s: string) => s.replace(re, (m) => map.get(m) ?? m);
  return { ...deck, slides: swapIn(deck.slides, swap) };
}

/** Names that show up on face-off bars or as list owners: a hint for the rename box. */
export function namesIn(deck: Deck): string[] {
  const seen = new Map<string, number>();
  for (const s of deck.slides) {
    const versus = ['versus', 'towers'].includes(layoutOf(s));
    for (const b of versus ? (s.bars ?? []) : []) seen.set(b.label, (seen.get(b.label) ?? 0) + 1);
    for (const l of s.lists ?? []) seen.set(l.who, (seen.get(l.who) ?? 0) + 1);
    if (s.who) seen.set(s.who, (seen.get(s.who) ?? 0) + 1);
  }
  return [...seen.entries()]
    .filter(([n]) => n && !/\d|\byours?\b|\byear\b/i.test(n))
    .sort((a, b) => b[1] - a[1])
    .map(([n]) => n);
}

/** "1, 2, 3" → [1, 2, 3]. Anything that isn't a number counts as 0. */
export function parseNumbers(text: string): number[] {
  return text
    .split(/[,\s]+/)
    .filter(Boolean)
    .map((t) => {
      const n = Number(t);
      return Number.isFinite(n) ? n : 0;
    });
}

export interface DotsSpec {
  /** Days the chart covers, from 1 January. */
  len: number;
  /** How many of them had messages. */
  active: number;
  hi?: [number, number];
  gap?: [number, number];
  seed?: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
function dayString(year: number, i: number): string {
  const d = new Date(Date.UTC(year, 0, 1 + i));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/**
 * A made-up year of days for the day-dots layout. The highlighted run is all
 * on, the gap all off, and the last day is on so the chart covers `len` days.
 * The rest are picked with a fixed seed, so the dots don't jump while typing.
 */
export function makeDots(spec: DotsSpec, year: number): DayDots {
  const len = Math.max(1, Math.min(366, Math.round(spec.len)));
  const clampRange = (r?: [number, number]): [number, number] | undefined =>
    r ? [Math.max(0, Math.min(len - 1, r[0])), Math.max(0, Math.min(len - 1, r[1]))] : undefined;
  const hi = clampRange(spec.hi);
  const gap = clampRange(spec.gap);
  const inGap = (i: number) => !!gap && i >= gap[0] && i <= gap[1];
  const on = new Set<number>();
  if (hi) for (let i = hi[0]; i <= hi[1]; i++) if (!inGap(i)) on.add(i);
  if (!inGap(len - 1)) on.add(len - 1);
  const free: number[] = [];
  for (let i = 0; i < len; i++) if (!on.has(i) && !inGap(i)) free.push(i);
  let s = spec.seed ?? 7;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let i = free.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [free[i], free[j]] = [free[j]!, free[i]!];
  }
  const want = Math.max(on.size, Math.min(len, Math.round(spec.active)));
  for (const i of free) {
    if (on.size >= want) break;
    on.add(i);
  }
  const days = [...on].map((i) => dayString(year, i));
  const range = (r?: [number, number]): [string, string] | undefined => (r ? [dayString(year, r[0]), dayString(year, r[1])] : undefined);
  return dayDots(days, year, range(hi), range(gap));
}

/** Reads a deck saved by the editor. Returns null for anything that doesn't look like one. */
export function parseDeck(json: string): Deck | null {
  try {
    const d = JSON.parse(json);
    if (!d || typeof d !== 'object' || !Number.isInteger(d.year) || !Array.isArray(d.slides)) return null;
    const ok = d.slides.every(
      (s: any) =>
        s &&
        typeof s === 'object' &&
        typeof s.id === 'string' &&
        typeof s.kicker === 'string' &&
        typeof s.title === 'string' &&
        THEMES.includes(s.theme) &&
        MASCOTS.includes(s.mascot),
    );
    return ok ? (d as Deck) : null;
  } catch {
    return null;
  }
}
