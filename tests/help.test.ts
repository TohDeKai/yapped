// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { HELP, renderHelp, TELEGRAM_DESKTOP_URL } from '../src/ui/help';
import { renderLanding } from '../src/ui/screens';

const text = () => renderHelp().textContent ?? '';

describe('help page', () => {
  it('covers the export traps and the phone question', () => {
    const t = text();
    expect(t).toContain('JSON and HTML both work');
    expect(t).toContain('export folder');
    expect(t).toMatch(/untick photos, videos/i);
    expect(t).toContain('1 Jan 2025');
    expect(t).toContain('Mac App Store');
    expect(t).toMatch(/phone/i);
  });

  it('tells Mac App Store users to turn off encryption, then delete the folder', () => {
    const item = JSON.stringify(HELP.find((h) => h.id === 'help-mac')!.a);
    expect(item).toMatch(/Encrypt Export/);
    expect(item).toMatch(/delete the folder/);
    expect(TELEGRAM_DESKTOP_URL).toBe('https://desktop.telegram.org/');
  });

  it('links to Telegram Desktop in a new tab, and to r/Yapped', () => {
    const page = renderHelp();
    const tg = page.querySelector(`a[href="${TELEGRAM_DESKTOP_URL}"]`) as HTMLAnchorElement;
    expect(tg.target).toBe('_blank');
    expect(tg.rel).toContain('noopener');
    expect(page.querySelector('a[href*="reddit.com/r/Yapped"]')).not.toBeNull();
  });

  it('gives each item a unique id', () => {
    expect(new Set(HELP.map((h) => h.id)).size).toBe(HELP.length);
  });

  it('is linked from the header, the export steps and any error', () => {
    const desk = renderLanding({ phone: false, error: 'That file isn’t valid JSON.' }, {} as never);
    const links = [...desk.querySelectorAll('a[href="#help"]')];
    expect(links.some((a) => a.closest('.site-nav'))).toBe(true);
    expect(links.some((a) => a.classList.contains('help-link'))).toBe(true);
    expect(links.some((a) => a.closest('.error'))).toBe(true);
    const clean = renderLanding({ phone: false }, {} as never);
    expect(clean.querySelector('.error a')).toBeNull();
  });
});

describe('help loops', () => {
  it('shows the video loops, muted and looping, with a still as the poster and alt text', () => {
    const vids = [...renderHelp().querySelectorAll('video')] as HTMLVideoElement[];
    expect(vids.map((v) => v.getAttribute('src'))).toEqual(['/help/mac-unencrypted.mp4', '/help/slow-export.mp4']);
    expect(vids.map((v) => [v.width, v.height])).toEqual([
      [600, 1106],
      [600, 711],
    ]);
    for (const v of vids) {
      expect(v.muted && v.loop && v.autoplay && v.playsInline).toBe(true);
      expect(v.getAttribute('poster')).toMatch(/\.png$/);
      expect(v.getAttribute('aria-label')!.length).toBeGreaterThan(20);
    }
  });

  it('shows stills instead when the reader asks for less motion', () => {
    const was = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('reduce') })) as never;
    try {
      const page = renderHelp();
      expect(page.querySelector('video')).toBeNull();
      expect([...page.querySelectorAll('img.help-clip')].map((i) => (i as HTMLImageElement).alt.length > 20)).toEqual([true, true]);
    } finally {
      window.matchMedia = was;
    }
  });
});
