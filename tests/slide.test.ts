// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Slide } from '../src/engine/stats';
import { H, W, renderSlide } from '../src/ui/slide';

const base: Slide = {
  id: 'yapper',
  group: 'fixed',
  fixed: true,
  score: 1,
  theme: 'pink',
  mascot: 'yappy',
  kicker: 'Who talks more?',
  title: 'Sam is carrying this chat',
  body: 'Roast goes here.',
  bars: [
    { label: 'Kai', value: 10, display: '10' },
    { label: 'Sam', value: 30, display: '30' },
  ],
};

describe('renderSlide', () => {
  it('is exactly Instagram Story size', () => {
    const el = renderSlide(base, 0, 2026);
    expect(el.style.width).toBe(`${W}px`);
    expect(el.style.height).toBe(`${H}px`);
    expect([W, H]).toEqual([1080, 1920]);
  });

  it('carries the brand footer and hashtag', () => {
    const text = renderSlide(base, 0, 2026).querySelector('.footer')!.textContent!;
    expect(text).toContain('yapped.');
    expect(text).toContain('#Yapped2026');
    expect(text).toContain('Make yours');
  });

  it('shows the slide mascot as an inline SVG', () => {
    const svg = renderSlide(base, 0, 2026).querySelector('.mascot svg')!;
    expect(svg.getAttribute('aria-label')).toBe('Yappy');
    expect(svg.querySelector('metadata')).toBeNull();
  });

  it('treats names and copy as text, never as HTML', () => {
    const evil = { ...base, title: '<img src=x onerror=alert(1)>', bars: [{ label: '<b>Kai</b>', value: 1, display: '1' }] };
    const el = renderSlide(evil, 0, 2026);
    expect(el.querySelector('img')).toBeNull();
    expect(el.querySelector('.bar-label b')).toBeNull();
    expect(el.querySelector('.title')!.textContent).toBe('<img src=x onerror=alert(1)>');
  });
});
