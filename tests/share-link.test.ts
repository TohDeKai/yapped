import { describe, expect, it } from 'vitest';
import { parseExport } from '../src/engine/parse';
import { pickSlides } from '../src/engine/stats';
import { createHash } from 'node:crypto';
import { ALPHABET, fromBase43, toBase43 } from '../src/base43';
import { DICT } from '../src/share-dict/v2';
import { deflateSync, zlibSync } from 'fflate';
import {
  MAX_JSON,
  PREFIX,
  QR_BITS,
  decodeStory,
  encodeStory,
  storyJson,
  qrBits,
  qrSegments,
  qrStoryUrl,
  storyUrl,
} from '../src/share-link';
import { pickGroupSlides } from '../src/engine/group';
import { parseGroupExport } from '../src/engine/parse';
import { busyYear, exportOf, groupOf, groupYear } from './fixtures';

const story = () => ({ year: 2026, slides: pickSlides(parseExport(exportOf(busyYear()), 2026)).slides });

describe('base43', () => {
  it('round-trips any bytes, odd lengths included', () => {
    for (const n of [0, 1, 2, 3, 7, 256]) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 97 + n) & 0xff);
      expect(fromBase43(toBase43(bytes))).toEqual(bytes);
    }
    expect(toBase43(Uint8Array.from([0xff, 0xff, 0xff]))).toMatch(new RegExp(`^[${ALPHABET.replace(/[-\]\\^]/g, '\\$&')}]+$`));
  });

  it('uses 3 characters for every 2 bytes', () => {
    expect(toBase43(new Uint8Array(100))).toHaveLength(150);
    expect(toBase43(new Uint8Array(101))).toHaveLength(152);
  });

  it('rejects text it could not have made', () => {
    expect(() => fromBase43('abc')).toThrow();
    expect(() => fromBase43('A')).toThrow();
    expect(() => fromBase43(':::')).toThrow(); // more than 0xffff
  });
});

describe('story links (watch on your phone)', () => {
  it('carries the trend graph and the before/after pairs', async () => {
    const base = story().slides[0];
    const slides = [
      { ...base, id: 'yoy', chart: { kind: 'trend' as const, values: [5, 9, 12], prev: [10, 8, 4], highlight: -1 } },
      {
        ...base,
        id: 'what-changed',
        lists: [
          { who: '2025 → 2026', ranked: false, items: [{ text: 'more messages', count: '↑ 32%', spark: [100, 132] as [number, number] }] },
        ],
      },
    ];
    const back = await decodeStory(await encodeStory({ year: 2026, slides }));
    expect(back!.slides[0].chart).toEqual(slides[0].chart);
    expect(back!.slides[1].lists).toEqual(slides[1].lists);
  });

  it('carries a 20-story deck', async () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const slides = pickSlides(chat, 'mix', 15).slides;
    expect(slides).toHaveLength(20);
    const back = await decodeStory(await encodeStory({ year: 2026, slides }));
    expect(back!.slides).toHaveLength(20);
  });

  it('keeps the flip versions in the QR link while they fit', async () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const story = {
      year: 2026,
      mode: 'mix' as const,
      slides: pickSlides(chat, 'mix').slides,
      alts: { nice: pickSlides(chat, 'nice').slides },
    };
    const back = await decodeStory(new URL(await qrStoryUrl('https://yapped.example/', story)).hash);
    expect(back!.alts?.nice).toHaveLength(10);
  });

  it('fits a 20-story deck with both flip versions in one QR code', async () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const deck = (m: 'nice' | 'roast' | 'mix') => pickSlides(chat, m, 15).slides;
    const story = { year: 2026, mode: 'mix' as const, slides: deck('mix'), alts: { nice: deck('nice'), roast: deck('roast') } };
    const url = await qrStoryUrl('https://yapped.example/', story);
    expect(qrBits(url)).toBeLessThanOrEqual(QR_BITS);
    const back = await decodeStory(new URL(url).hash);
    expect(back!.slides).toHaveLength(20);
    expect(back!.alts?.nice).toHaveLength(deck('nice').length);
    expect(back!.alts?.roast).toHaveLength(deck('roast').length);
  });

  it('still drops the flip versions from the QR link if they would overflow it', async () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const slides = pickSlides(chat, 'mix', 15).slides;
    // Junk copy that no dictionary helps with, to force the overflow.
    const junk = () => Array.from({ length: 280 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
    const noisy = () => slides.map((s) => ({ ...s, body: junk() }));
    const story = { year: 2026, mode: 'mix' as const, slides, alts: { nice: noisy(), roast: noisy() } };
    expect(qrBits(await storyUrl('https://yapped.example/', story))).toBeGreaterThan(QR_BITS);
    const url = await qrStoryUrl('https://yapped.example/', story);
    expect(qrBits(url)).toBeLessThanOrEqual(QR_BITS);
    const back = await decodeStory(new URL(url).hash);
    expect(back!.slides).toHaveLength(20);
    expect(back!.alts?.nice).toBeUndefined();
  });

  it('writes the story in QR alphanumeric characters only', async () => {
    const hash = await encodeStory(story());
    expect(hash.startsWith(PREFIX)).toBe(true);
    expect(hash.slice(PREFIX.length)).toMatch(/^[0-9A-Z*+\-./:]+$/);
    const segs = qrSegments(`https://yapped.example/#${hash}`);
    expect(segs.map((s) => s.mode)).toEqual(['byte', 'alphanumeric']);
    expect(segs[0].data).toBe('https://yapped.example/#s=v2.');
  });

  it('makes links much shorter than v1 did', async () => {
    // A 10-story v1 link for this chat was 2,144 characters.
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const s = { year: 2026, mode: 'mix' as const, slides: pickSlides(chat, 'mix').slides, alts: { nice: pickSlides(chat, 'nice').slides } };
    expect(qrBits(await storyUrl('https://yapped.example/', s))).toBeLessThan(2144 * 8 * 0.5);
  });

  it('still opens v1 links sent before v2', async () => {
    const v1 =
      's=v1.FcyxCsIwFEDRXyl3foNWcXi_4CAoDiIOsY31UZOWJoKl9N8l4x3uWZjRelMfhITeF6xFsZinAeFlP9-iefp6Ib998CjBYkYILjVDRpndOM4IvTW9n1Bup-u5KiZCtvwp09FZ5WJbXVxAeFqHspV6ty81tHNxfUqu84n1IQSUaI1HcOiyrn8';
    const back = await decodeStory(`#${v1}`);
    expect(back).toMatchObject({ year: 2026, mode: 'nice' });
    expect(back!.slides[0]).toMatchObject({ id: 'intro', title: 'Kai and Sam', big: '1,234' });
  });

  it('never changes the v2 dictionary, so v2 links keep opening', () => {
    expect(createHash('sha256').update(DICT).digest('hex').slice(0, 16)).toBe('4519e47a2a062f6a');
  });

  it('rejects links with characters outside the alphabet or a broken payload', async () => {
    const hash = await encodeStory(story());
    expect(await decodeStory(`#${hash.slice(0, -3)}a${hash.slice(-2)}`)).toBeNull();
    expect(await decodeStory(`#${hash.slice(0, 40)}`)).toBeNull();
    expect(await decodeStory(`#${PREFIX}${'0'.repeat(20000)}`)).toBeNull();
  });

  it('rejects links that would unpack to far more than any real story', async () => {
    // A tiny link can deflate to megabytes of valid JSON; stop before reading it all.
    const real = storyJson(story());
    expect(await decodeStory(await encodeStory(story()))).not.toBeNull();
    const json = new TextEncoder().encode(`${real.slice(0, -1)},"pad":"${' '.repeat(5_000_000)}"}`);
    const v2 = PREFIX + toBase43(zlibSync(json, { level: 9, dictionary: new TextEncoder().encode(DICT) }));
    expect(v2.length).toBeLessThan(16000);
    expect(await decodeStory(`#${v2}`)).toBeNull();
    const raw = deflateSync(json, { level: 9 });
    const v1 = `s=v1.${Buffer.from(raw).toString('base64url')}`;
    expect(await decodeStory(`#${v1}`)).toBeNull();
    expect(MAX_JSON).toBeLessThan(json.length);
  });

  it('opens the largest real story, every flip deck included', async () => {
    const chat = parseExport(exportOf(busyYear()), 2026);
    const deck = (m: 'nice' | 'roast' | 'mix') => pickSlides(chat, m, 15).slides;
    const s = { year: 2026, mode: 'mix' as const, slides: deck('mix'), alts: { nice: deck('nice'), roast: deck('roast') } };
    expect(await decodeStory(await encodeStory(s))).not.toBeNull();
  });

  it('round-trips the slides through the link', async () => {
    const s = story();
    const back = await decodeStory(await encodeStory(s));
    expect(back).not.toBeNull();
    expect(back!.year).toBe(2026);
    expect(back!.slides.map((x) => x.id)).toEqual(s.slides.map((x) => x.id));
    const yapper = (x: typeof s.slides) => x.find((y) => y.id === 'yapper')!;
    expect(yapper(back!.slides)).toMatchObject({
      title: yapper(s.slides).title,
      bars: yapper(s.slides).bars,
      mascot: yapper(s.slides).mascot,
    });
    const vocab = (x: typeof s.slides) => x.find((y) => y.id === 'vocab')!.lists;
    expect(vocab(back!.slides)).toEqual(vocab(s.slides));
  });

  it('puts the story after the #, so it is never sent to the server', async () => {
    const url = await storyUrl('https://yapped.example/', story());
    const u = new URL(url);
    expect(u.search).toBe('');
    expect(u.hash.startsWith('#s=')).toBe(true);
  });

  it('stays short enough for a QR code', async () => {
    const url = await storyUrl('https://yapped.example/', story());
    expect(url.length).toBeLessThan(2300);
  });

  it('carries the mode and the flipped decks, and still fits a QR code', async () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const s = {
      year: 2026,
      mode: 'nice' as const,
      slides: pickSlides(chat, 'nice').slides,
      alts: { roast: pickSlides(chat, 'roast').slides },
    };
    const url = await storyUrl('https://yapped.example/', s);
    expect(url.length).toBeLessThan(2900);
    const back = (await decodeStory(new URL(url).hash))!;
    expect(back.mode).toBe('nice');
    expect(back.alts!.roast!.map((x) => x.id)).toEqual(s.alts.roast.map((x) => x.id));
    expect(back.alts!.mix).toBeUndefined();
  });

  it('reads old links that have no mode', async () => {
    const back = (await decodeStory(await encodeStory(story())))!;
    expect(back.mode).toBeUndefined();
    expect(back.alts).toEqual({});
  });

  it('rejects a crafted flipped deck', async () => {
    const s = story();
    const bad = { ...s, mode: 'nice' as const, alts: { roast: s.slides.map((x) => ({ ...x, theme: 'evil' as never })) } };
    expect(await decodeStory(await encodeStory(bad))).toBeNull();
  });

  it('carries group decks with 5-person leaderboards', async () => {
    const g = parseGroupExport(groupOf(groupYear()), 2026);
    const s = {
      year: 2026,
      mode: 'roast' as const,
      slides: pickGroupSlides(g, 'roast').slides,
      alts: { nice: pickGroupSlides(g, 'nice').slides },
    };
    expect(s.slides[1].bars).toHaveLength(5);
    const back = (await decodeStory(await encodeStory(s)))!;
    expect(back).not.toBeNull();
    expect(back.slides[1].bars).toEqual(s.slides[1].bars);
  });

  it('ignores links that are broken, tampered with or from another version', async () => {
    const good = await encodeStory(story());
    expect(await decodeStory('')).toBeNull();
    expect(await decodeStory('#nothing')).toBeNull();
    expect(await decodeStory(good.replace('v2.', 'v9.'))).toBeNull();
    expect(await decodeStory(good.slice(0, -10) + 'AAAAAAAAAA')).toBeNull();
  });

  it('rejects a crafted story with unknown colours or mascots', async () => {
    const s = story();
    const bad = { ...s, slides: s.slides.map((x, i) => (i === 0 ? { ...x, theme: 'url(javascript:x)' as never } : x)) };
    expect(await decodeStory(await encodeStory(bad))).toBeNull();
    const bad2 = { ...s, slides: s.slides.map((x, i) => (i === 0 ? { ...x, mascot: '../../etc' as never } : x)) };
    expect(await decodeStory(await encodeStory(bad2))).toBeNull();
  });
});
