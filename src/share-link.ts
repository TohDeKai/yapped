// "Watch on your phone": packs the finished slides (names, numbers and copy,
// never messages) into the part of the URL after the #. Browsers never send
// that part to a server, so the chat still never leaves the device.
//
// Anyone can craft a link, so decoding validates every field before use.
//
// v3 (current): each slide as a plain array (no field names), bar and chart
// values scaled to 0..99 (they only set bar sizes), then zlib with a frozen
// dictionary of the app's usual copy (src/share-dict/v3.ts). QR links write it
// in QR alphanumeric characters (src/base43.ts, "s=v3."); copied links in
// base64url, which takes fewer characters ("s=v3u."). About 30% shorter than v2.
//
// v2: the story as JSON with named fields, zlib with the v2 dictionary, base43.
// v1: plain deflate, base64url. Both still open.

import { Unzlib, zlibSync } from 'fflate';
import { fromBase43, toBase43 } from './base43';
import { validDayDots } from './engine/layouts';
import { MASCOT_THEME, type Mascot, type Theme } from './engine/mascots';
import { type ListRow, MAX_STORIES, type Mode, type Slide } from './engine/stats';
import { DICT as DICT_V2 } from './share-dict/v2';
import { DICT as DICT_V3 } from './share-dict/v3';

const V1 = 's=v1.';
const V2 = 's=v2.';
/** Everything before the QR-alphanumeric part of a QR link. */
export const PREFIX = 's=v3.';
/** A copied link: the same payload in base64url. */
export const TEXT_PREFIX = 's=v3u.';
const MAX_HASH = 16000; // far above any real story; stops oversized links early
/** Bytes a link may unpack to. A 20-slide story with both flip decks is about 30 KB. */
export const MAX_JSON = 256 * 1024;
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
type Packed = Pick<Slide, 'id' | 'fixed' | 'theme' | 'mascot' | 'kicker' | 'title' | 'big' | 'body' | 'bars' | 'chart' | 'lists' | 'days'>;

function pack(s: Slide): Packed {
  const { id, fixed, theme, mascot, kicker, title, big, body, bars, chart, lists, days } = s;
  return { id, fixed, theme, mascot, kicker, title, big, body, bars, chart, lists, days };
}

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

class TooBig extends Error {}

/** Joins chunks into text, giving up once they pass MAX_JSON (a small link can unpack to megabytes). */
function collector() {
  const chunks: Uint8Array[] = [];
  let size = 0;
  return {
    add(chunk: Uint8Array) {
      size += chunk.length;
      if (size > MAX_JSON) throw new TooBig();
      chunks.push(chunk);
    },
    text() {
      const all = new Uint8Array(size);
      let at = 0;
      for (const c of chunks) {
        all.set(c, at);
        at += c.length;
      }
      return new TextDecoder().decode(all);
    },
  };
}

async function inflate(bytes: Uint8Array): Promise<string> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const out = collector();
  const reader = stream.getReader();
  try {
    for (let r = await reader.read(); !r.done; r = await reader.read()) out.add(r.value);
  } catch (e) {
    await reader.cancel().catch(() => {});
    throw e;
  }
  return out.text();
}

/** v2/v3 payloads: zlib with a frozen dictionary, fed in small pieces so the size cap bites early. */
function unzlibCapped(bytes: Uint8Array, dictionary: Uint8Array): string {
  const out = collector();
  let done = false;
  const z = new Unzlib({ dictionary }, (chunk, final) => {
    out.add(chunk);
    if (final) done = true;
  });
  const STEP = 256; // deflate packs at most ~1 KB per byte, so each push adds well under MAX_JSON
  for (let i = 0; i < bytes.length; i += STEP) z.push(bytes.subarray(i, i + STEP), i + STEP >= bytes.length);
  if (bytes.length === 0) z.push(bytes, true);
  if (!done) throw new Error('Incomplete link');
  return out.text();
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

let dict2: Uint8Array | undefined;
let dict3: Uint8Array | undefined;
const dictV2 = () => (dict2 ??= new TextEncoder().encode(DICT_V2));
const dictV3 = () => (dict3 ??= new TextEncoder().encode(DICT_V3));

/** The story as v1/v2 links carry it: JSON with named fields. */
export function storyJson(story: SharedStory): string {
  const alts = Object.fromEntries(Object.entries(story.alts ?? {}).map(([m, deck]) => [m, deck!.map(pack)]));
  return JSON.stringify({ y: story.year, s: story.slides.map(pack), m: story.mode, a: alts });
}

// ---------- v3: slides as arrays ----------
// A missing part is written as 0. Order matters: never reorder, only append (and bump the version).

/** Sizes only: values scaled so the largest is 99. Small whole numbers stay as they are. */
function scaled(values: number[], max = Math.max(0, ...values)): number[] {
  if (max <= 99 && values.every(Number.isInteger)) return values;
  return values.map((v) => (max > 0 ? Math.round((99 * v) / max) : 0));
}

const opt = <T, U>(v: T | undefined, f: (x: T) => U): U | 0 => (v === undefined ? 0 : f(v));
const row = (r: ListRow) => [r.text, r.count ?? 0, opt(r.spark, (p) => scaled(p))];

function packV3(s: Slide): unknown[] {
  const p = pack(s);
  const barValues = scaled(p.bars?.map((b) => b.value) ?? []);
  return [
    p.id,
    p.fixed ? 1 : 0,
    p.theme,
    p.mascot,
    p.kicker,
    p.title,
    p.big ?? 0,
    p.body ?? 0,
    opt(p.bars, (bars) => bars.map((b, i) => [b.label, barValues[i], b.display])),
    opt(p.chart, (c) => {
      const all = scaled([...c.values, ...(c.prev ?? [])]);
      return [c.kind, all.slice(0, c.values.length), c.highlight, c.prev ? all.slice(c.values.length) : 0];
    }),
    opt(p.lists, (lists) => lists.map((l) => [l.who, l.items.map(row), l.ranked === undefined ? 0 : l.ranked ? 1 : 2, opt(l.emoji, row)])),
    opt(p.days, (d) => [d.mask, d.len, d.hi ?? 0, d.gap ?? 0]),
  ];
}

/** The story as a v3 link carries it (also what the v3 dictionary is built from). */
export function storyJsonV3(story: SharedStory): string {
  const alts = Object.fromEntries(Object.entries(story.alts ?? {}).map(([m, deck]) => [m, deck!.map(packV3)]));
  return JSON.stringify([story.year, story.mode ?? 0, story.slides.map(packV3), alts]);
}

/** Back to the v2 shape, for the usual checks. Anything malformed is left for validSlide to reject. */
function unpackV3(t: any): unknown {
  if (!Array.isArray(t) || t.length !== 12) return null;
  const [id, fixed, theme, mascot, kicker, title, big, body, bars, chart, lists, days] = t;
  const und = (v: unknown) => (v === 0 ? undefined : v);
  const arr = (v: unknown, f: (x: any) => unknown) => (v === 0 ? undefined : Array.isArray(v) ? v.map(f) : v);
  const tup = (v: unknown, f: (x: any[]) => unknown) => (v === 0 ? undefined : Array.isArray(v) ? f(v) : v);
  const unrow = (r: any) => tup(r, ([text, count, spark]) => ({ text, count: und(count), spark: und(spark) }));
  return {
    id,
    fixed: fixed === 1 ? true : fixed === 0 ? false : fixed,
    theme,
    mascot,
    kicker,
    title,
    big: und(big),
    body: und(body),
    bars: arr(bars, (b) => tup(b, ([label, value, display]) => ({ label, value, display }))),
    chart: tup(chart, ([kind, values, highlight, prev]) => ({ kind, values, highlight, prev: und(prev) })),
    lists: arr(lists, (l) =>
      tup(l, ([who, items, ranked, emoji]) => ({
        who,
        items: arr(items, unrow),
        ranked: ranked === 0 ? undefined : ranked === 1 ? true : ranked === 2 ? false : ranked,
        emoji: emoji === 0 ? undefined : unrow(emoji),
      })),
    ),
    days: tup(days, ([mask, len, hi, gap]) => ({ mask, len, hi: und(hi), gap: und(gap) })),
  };
}

/** v3 JSON back to the v2 object shape: { y, s, m, a }. */
function fromV3(data: unknown): unknown {
  if (!Array.isArray(data) || data.length !== 4) return null;
  const [y, m, s, a] = data;
  const deck = (d: unknown) => (Array.isArray(d) ? d.map(unpackV3) : d);
  const alts = a && typeof a === 'object' && !Array.isArray(a) ? Object.fromEntries(Object.entries(a).map(([k, d]) => [k, deck(d)])) : a;
  return { y, m: m === 0 ? undefined : m, s: deck(s), a: alts };
}

function zipV3(story: SharedStory): Uint8Array {
  return zlibSync(new TextEncoder().encode(storyJsonV3(story)), { level: 9, dictionary: dictV3() });
}

/** The text after "#" for a QR link (QR alphanumeric characters). */
export async function encodeStory(story: SharedStory): Promise<string> {
  return PREFIX + toBase43(zipV3(story));
}

/** The text after "#" for a copied link: the same story in fewer characters. */
export async function encodeStoryText(story: SharedStory): Promise<string> {
  return TEXT_PREFIX + toBase64Url(zipV3(story));
}

/** v2 links: named-field JSON, v2 dictionary, base43. Kept so links already sent still open. */
export async function encodeStoryV2(story: SharedStory): Promise<string> {
  const bytes = new TextEncoder().encode(storyJson(story));
  return V2 + toBase43(zlibSync(bytes, { level: 9, dictionary: dictV2() }));
}

/** v1 links: plain deflate, base64url. Kept so links already sent still open. */
export async function encodeStoryV1(story: SharedStory): Promise<string> {
  return V1 + toBase64Url(await deflate(storyJson(story)));
}

async function urlWith(base: string, hash: string): Promise<string> {
  const u = new URL(base);
  u.search = '';
  u.hash = hash;
  return u.toString();
}

/** The link to copy and paste. */
export async function storyUrl(base: string, story: SharedStory): Promise<string> {
  return urlWith(base, await encodeStoryText(story));
}

/** The link for a QR code (written so the QR code stays small). */
export async function qrUrl(base: string, story: SharedStory): Promise<string> {
  return urlWith(base, await encodeStory(story));
}

/** Data bits the largest QR code holds (version 40, low error correction). */
export const QR_BITS = 23648;

/**
 * How a link goes into a QR code: the start as ordinary text, a v2/v3 story part
 * in the denser alphanumeric mode (the QR library finds that split itself;
 * this mirrors it to size the code).
 */
export function qrSegments(url: string): { data: string; mode: 'byte' | 'alphanumeric' }[] {
  const prefix = [PREFIX, V2].find((p) => url.includes(`#${p}`));
  if (!prefix) return [{ data: url, mode: 'byte' }];
  const cut = url.indexOf(`#${prefix}`) + 1 + prefix.length;
  return [
    { data: url.slice(0, cut), mode: 'byte' as const },
    { data: url.slice(cut), mode: 'alphanumeric' as const },
  ];
}

/** Data bits a link needs in a large QR code (mode and length headers included). */
export function qrBits(url: string): number {
  return qrSegments(url).reduce((bits, { data, mode }) => {
    if (mode === 'byte') return bits + 4 + 16 + 8 * new TextEncoder().encode(data).length;
    return bits + 4 + 13 + 11 * Math.floor(data.length / 2) + 6 * (data.length % 2);
  }, 0);
}

/**
 * The link for the QR code. If a long deck with its flip versions would still
 * overflow a QR code, the flip versions are left out: the phone plays the
 * whole deck, it just can't switch versions at the end.
 */
export async function qrStoryUrl(base: string, story: SharedStory): Promise<string> {
  const full = await qrUrl(base, story);
  if (qrBits(full) <= QR_BITS || !story.alts) return full;
  return qrUrl(base, { ...story, alts: {} });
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
    if (!c || !['hours', 'months', 'trend'].includes(c.kind) || !Array.isArray(c.values) || c.values.length > 24) return false;
    if (!c.values.every(isNum) || !isNum(c.highlight)) return false;
    if (c.prev !== undefined && (!Array.isArray(c.prev) || c.prev.length > 12 || !c.prev.every(isNum))) return false;
  }
  if (v.lists !== undefined) {
    if (!Array.isArray(v.lists) || v.lists.length > 2) return false;
    const spark = (x: any) => x === undefined || (Array.isArray(x) && x.length === 2 && x.every(isNum));
    const row = (r: any) => r && typeof r === 'object' && isStr(r.text, 120) && optStr(r.count) && spark(r.spark);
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
  if (v.days !== undefined && !validDayDots(v.days)) return false;
  return true;
}

/** Reads a story from a URL hash ("#s=v3....", "#s=v3u...." or an older v2/v1 one). Returns null for anything invalid. */
export async function decodeStory(hash: string): Promise<SharedStory | null> {
  const h = hash.replace(/^#/, '');
  if (h.length > MAX_HASH) return null;
  try {
    let data: any;
    if (h.startsWith(PREFIX)) data = fromV3(JSON.parse(unzlibCapped(fromBase43(h.slice(PREFIX.length)), dictV3())));
    else if (h.startsWith(TEXT_PREFIX)) data = fromV3(JSON.parse(unzlibCapped(fromBase64Url(h.slice(TEXT_PREFIX.length)), dictV3())));
    else if (h.startsWith(V2)) data = JSON.parse(unzlibCapped(fromBase43(h.slice(V2.length)), dictV2()));
    else if (h.startsWith(V1)) data = JSON.parse(await inflate(fromBase64Url(h.slice(V1.length))));
    else return null;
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
