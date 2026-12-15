import { describe, expect, it } from 'vitest';
import { parseExport } from '../src/engine/parse';
import { pickSlides } from '../src/engine/stats';
import { decodeStory, encodeStory, storyUrl } from '../src/share-link';
import { busyYear, exportOf } from './fixtures';

const story = () => ({ year: 2026, slides: pickSlides(parseExport(exportOf(busyYear()), 2026)).slides });

describe('story links (watch on your phone)', () => {
  it('round-trips the slides through the link', async () => {
    const s = story();
    const back = await decodeStory(await encodeStory(s));
    expect(back).not.toBeNull();
    expect(back!.year).toBe(2026);
    expect(back!.slides.map((x) => x.id)).toEqual(s.slides.map((x) => x.id));
    expect(back!.slides[1]).toMatchObject({ title: s.slides[1].title, bars: s.slides[1].bars, mascot: s.slides[1].mascot });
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
