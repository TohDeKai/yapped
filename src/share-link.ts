// "Watch on your phone": packs the finished slides (names, numbers and copy,
// never messages) into the part of the URL after the #. Browsers never send
// that part to a server, so the chat still never leaves the device.
//
// Anyone can craft a link, so decoding validates every field before use.

import { MASCOT_THEME, type Mascot, type Theme } from './engine/mascots';
import { MAX_STORIES, type Mode, type Slide } from './engine/stats';

const VERSION = 'v1';
const PREFIX = `s=${VERSION}.`;
const THEMES = new Set<Theme>(['mint', 'blue', 'pink', 'kaya', 'chilli', 'purple', 'midnight']);
const MASCOTS = new Set(Object.keys(MASCOT_THEME) as Mascot[]);
const MAX_SLIDES = MAX_STORIES;
const MAX_TEXT = 300;

const MODES: Mode[] = ['nice', 'roast', 'mix'];

export interface SharedStory {
  year: number;
  slides: Slide[];
  mode?: Mode; // missing in links made before modes existed
  /** The other versions of the same story, for "watch the roast version". */
  alts?: Partial<Record<Mode, Slide[]>>;
}

// Only what's needed to draw a slide.
type Packed = Pick<Slide, 'id' | 'fixed' | 'theme' | 'mascot' | 'kicker' | 'title' | 'big' | 'body' | 'bars' | 'chart' | 'lists'>;

function pack(s: Slide): Packed {
  const { id, fixed, theme, mascot, kicker, title, big, body, bars, chart, lists } = s;
  return { id, fixed, theme, mascot, kicker, title, big, body, bars, chart, lists };
}

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

/** The text after "#" for a story link. */
export async function encodeStory(story: SharedStory): Promise<string> {
  const alts = Object.fromEntries(Object.entries(story.alts ?? {}).map(([m, deck]) => [m, deck!.map(pack)]));
  const json = JSON.stringify({ y: story.year, s: story.slides.map(pack), m: story.mode, a: alts });
  return PREFIX + toBase64Url(await deflate(json));
}

export async function storyUrl(base: string, story: SharedStory): Promise<string> {
  const u = new URL(base);
  u.search = '';
  u.hash = await encodeStory(story);
  return u.toString();
}

/** Most characters a QR code holds (version 40, low error correction, byte mode). */
export const QR_MAX = 2953;

/**
 * The link for the QR code. Long decks with their flip versions overflow a QR
 * code, so past QR_MAX the flip versions are left out: the phone still plays
 * the whole deck, it just can't switch versions at the end.
 */
export async function qrStoryUrl(base: string, story: SharedStory): Promise<string> {
  const full = await storyUrl(base, story);
  if (full.length <= QR_MAX || !story.alts) return full;
  return storyUrl(base, { ...story, alts: {} });
}

// ---------- validation ----------

const isStr = (v: unknown, max = MAX_TEXT): v is string => typeof v === 'string' && v.length <= max;
const optStr = (v: unknown) => v === undefined || isStr(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validSlide(v: any): v is Packed {
  if (!v || typeof v !== 'object') return false;
  if (!isStr(v.id, 40) || typeof v.fixed !== 'boolean') return false;
  if (!THEMES.has(v.theme) || !MASCOTS.has(v.mascot)) return false;
  if (!isStr(v.kicker) || !isStr(v.title) || !optStr(v.big) || !optStr(v.body)) return false;
  if (v.bars !== undefined) {
    if (!Array.isArray(v.bars) || v.bars.length > 6) return false;
    if (!v.bars.every((b: any) => b && isStr(b.label, 80) && isNum(b.value) && isStr(b.display, 80))) return false;
  }
  if (v.chart !== undefined) {
    const c = v.chart;
    if (!c || (c.kind !== 'hours' && c.kind !== 'months') || !Array.isArray(c.values) || c.values.length > 24) return false;
    if (!c.values.every(isNum) || !isNum(c.highlight)) return false;
  }
  if (v.lists !== undefined) {
    if (!Array.isArray(v.lists) || v.lists.length > 2) return false;
    const row = (r: any) => r && typeof r === 'object' && isStr(r.text, 120) && optStr(r.count);
    const list = (l: any) =>
      l &&
      isStr(l.who, 80) &&
      Array.isArray(l.items) &&
      l.items.length <= 6 &&
      l.items.every(row) &&
      (l.ranked === undefined || typeof l.ranked === 'boolean') &&
      (l.emoji === undefined || row(l.emoji));
    if (!v.lists.every(list)) return false;
  }
  return true;
}

/** Reads a story from a URL hash ("#s=v1...."). Returns null for anything invalid. */
export async function decodeStory(hash: string): Promise<SharedStory | null> {
  const h = hash.replace(/^#/, '');
  if (!h.startsWith(PREFIX)) return null;
  try {
    const data = JSON.parse(await inflate(fromBase64Url(h.slice(PREFIX.length))));
    if (!data || !isNum(data.y) || data.y < 2000 || data.y > 2100) return null;
    const deck = (d: unknown): Slide[] | null => {
      if (!Array.isArray(d) || d.length === 0 || d.length > MAX_SLIDES || !d.every(validSlide)) return null;
      return d.map((p: Packed) => ({ ...p, group: p.fixed ? 'fixed' : 'shared', score: 1 }));
    };
    const slides = deck(data.s);
    if (!slides) return null;
    if (data.m !== undefined && !MODES.includes(data.m)) return null;
    const alts: SharedStory['alts'] = {};
    if (data.a !== undefined) {
      if (!data.a || typeof data.a !== 'object' || Array.isArray(data.a)) return null;
      for (const [m, d] of Object.entries(data.a)) {
        const alt = deck(d);
        if (!MODES.includes(m as Mode) || !alt) return null;
        alts[m as Mode] = alt;
      }
    }
    return { year: data.y, slides, ...(data.m ? { mode: data.m as Mode } : {}), alts };
  } catch {
    return null;
  }
}
