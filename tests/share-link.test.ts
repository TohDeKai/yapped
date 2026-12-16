import { describe, expect, it } from 'vitest';
import { parseExport } from '../src/engine/parse';
import { pickSlides } from '../src/engine/stats';
import { QR_MAX, decodeStory, encodeStory, qrStoryUrl, storyUrl } from '../src/share-link';
import { pickGroupSlides } from '../src/engine/group';
import { parseGroupExport } from '../src/engine/parse';
import { busyYear, exportOf, groupOf, groupYear } from './fixtures';

const story = () => ({ year: 2026, slides: pickSlides(parseExport(exportOf(busyYear()), 2026)).slides });

describe('story links (watch on your phone)', () => {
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

  it('drops the flip versions from the QR link when a long deck would overflow it', async () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const deck = (m: 'nice' | 'roast' | 'mix') => pickSlides(chat, m, 15).slides;
    const story = { year: 2026, mode: 'mix' as const, slides: deck('mix'), alts: { nice: deck('nice'), roast: deck('roast') } };
    expect((await storyUrl('https://yapped.example/', story)).length).toBeGreaterThan(QR_MAX);
    const url = await qrStoryUrl('https://yapped.example/', story);
    expect(url.length).toBeLessThanOrEqual(QR_MAX);
    const back = await decodeStory(new URL(url).hash);
    expect(back!.slides).toHaveLength(20);
    expect(back!.alts?.nice).toBeUndefined();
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
    expect(await decodeStory(good.replace('v1.', 'v9.'))).toBeNull();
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
