// "Watch on your phone": packs the finished slides (names, numbers and copy,
// never messages) into the part of the URL after the #. Browsers never send
// that part to a server, so the chat still never leaves the device.
//
// Anyone can craft a link, so decoding validates every field before use.
//
// v2 (current): zlib (deflate + checksum) with a shared dictionary of the app's usual story copy
// (src/share-dict), written in QR alphanumeric characters (src/base43.ts), so
// the QR code is about a quarter of the v1 size. v1 links still open.

import { Unzlib, zlibSync } from 'fflate';
import { fromBase43, toBase43 } from './base43';
import { validDayDots } from './engine/layouts';
import { MASCOT_THEME, type Mascot, type Theme } from './engine/mascots';
import { MAX_STORIES, type Mode, type Slide } from './engine/stats';
import { DICT as DICT_V2 } from './share-dict/v2';

const V1 = 's=v1.';
/** Everything before the QR-alphanumeric part of a link. */
export const PREFIX = 's=v2.';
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

/** v2 payloads: zlib with the frozen dictionary, fed in small pieces so the size cap bites early. */
function unzlibCapped(bytes: Uint8Array): string {
  const out = collector();
  let done = false;
  const z = new Unzlib({ dictionary: dict() }, (chunk, final) => {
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

let dictBytes: Uint8Array | undefined;
const dict = () => (dictBytes ??= new TextEncoder().encode(DICT_V2));

/** The story as the JSON a link carries (also what the dictionary is built from). */
export function storyJson(story: SharedStory): string {
  const alts = Object.fromEntries(Object.entries(story.alts ?? {}).map(([m, deck]) => [m, deck!.map(pack)]));
  return JSON.stringify({ y: story.year, s: story.slides.map(pack), m: story.mode, a: alts });
}

/** The text after "#" for a story link. */
export async function encodeStory(story: SharedStory): Promise<string> {
  const bytes = new TextEncoder().encode(storyJson(story));
  return PREFIX + toBase43(zlibSync(bytes, { level: 9, dictionary: dict() }));
}

/** v1 links: plain deflate, base64url. Kept so links already sent still open. */
export async function encodeStoryV1(story: SharedStory): Promise<string> {
  return V1 + toBase64Url(await deflate(storyJson(story)));
}

export async function storyUrl(base: string, story: SharedStory): Promise<string> {
  const u = new URL(base);
  u.search = '';
  u.hash = await encodeStory(story);
  return u.toString();
}

/** Data bits the largest QR code holds (version 40, low error correction). */
export const QR_BITS = 23648;

/**
 * How a link goes into a QR code: the start as ordinary text, a v2 story part
 * in the denser alphanumeric mode (the QR library finds that split itself;
 * this mirrors it to size the code).
 */
export function qrSegments(url: string): { data: string; mode: 'byte' | 'alphanumeric' }[] {
  const at = url.indexOf(`#${PREFIX}`);
  if (at < 0) return [{ data: url, mode: 'byte' }];
  const cut = at + 1 + PREFIX.length;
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
  const full = await storyUrl(base, story);
  if (qrBits(full) <= QR_BITS || !story.alts) return full;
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

/** Reads a story from a URL hash ("#s=v2...." or an older "#s=v1...."). Returns null for anything invalid. */
export async function decodeStory(hash: string): Promise<SharedStory | null> {
  const h = hash.replace(/^#/, '');
  if (h.length > MAX_HASH) return null;
  try {
    let text: string;
    if (h.startsWith(PREFIX)) text = unzlibCapped(fromBase43(h.slice(PREFIX.length)));
    else if (h.startsWith(V1)) text = await inflate(fromBase64Url(h.slice(V1.length)));
    else return null;
    const data = JSON.parse(text);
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
