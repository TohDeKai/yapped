// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { scrub, tracks } from '../src/analytics';

describe('page analytics (Vercel Web Analytics)', () => {
  it('counts the landing and About pages', () => {
    expect(tracks('')).toBe(true);
    expect(tracks('#about')).toBe(true);
  });

  it('never loads on a story link, whose # carries names and stats', () => {
    expect(tracks('#s=v2.ABC')).toBe(false);
    expect(tracks('#s=v1.abc')).toBe(false);
  });

  it('drops any view of a story link and strips the # from the rest', () => {
    expect(scrub({ type: 'pageview', url: 'https://yapped2026.lol/#s=v2.ABC' })).toBeNull();
    expect(scrub({ type: 'pageview', url: 'https://yapped2026.lol/#about' })).toEqual({
      type: 'pageview',
      url: 'https://yapped2026.lol/',
    });
    expect(scrub({ type: 'pageview', url: 'https://yapped2026.lol/' })?.url).toBe('https://yapped2026.lol/');
  });
});
