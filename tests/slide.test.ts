// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import type { Slide } from '../src/engine/stats';
import { H, SAFE, W, renderSlide } from '../src/ui/slide';

const base: Slide = {
  id: 'stickers', // a classic-layout story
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

  it('keeps the content clear of TikTok and Instagram overlays', () => {
    // Roughly what TikTok covers on a 1080×1920 post: tabs on top, buttons on the right, caption at the bottom.
    expect(SAFE.y).toBeGreaterThanOrEqual(140);
    expect(SAFE.x).toBeGreaterThanOrEqual(60);
    expect(SAFE.x + W * SAFE.k).toBeLessThanOrEqual(W - 140);
    expect(SAFE.y + H * SAFE.k).toBeLessThanOrEqual(H - 380);
    const root = renderSlide(base, 0, 2026);
    const inner = root.querySelector<HTMLElement>(':scope > .slide')!;
    expect(inner.style.transform).toBe(`translate(${SAFE.x}px, ${SAFE.y}px) scale(${SAFE.k})`);
    expect(root.classList).toContain('theme-pink'); // so the background still runs edge to edge
  });

  it('paints versus halves edge to edge behind the shrunk slide', () => {
    const vs = renderSlide({ ...base, id: 'reply-speed' }, 0, 2026);
    const bleeds = [...vs.querySelectorAll<HTMLElement>(':scope > .vs-bleed')];
    expect(bleeds).toHaveLength(2);
    expect(bleeds[0]!.className).toBe(`vs-bleed ${vs.querySelector('.vs-a')!.classList[2]}`);
    expect(bleeds[1]!.className).toBe(`vs-bleed ${vs.querySelector('.vs-b')!.classList[2]}`);
  });

  it('carries the brand footer without a hashtag', () => {
    const text = renderSlide(base, 0, 2026).querySelector('.footer')!.textContent!;
    expect(text).toContain('yapped.');
    expect(text).not.toContain('#');
  });

  it('points people at the site by its bare domain', () => {
    const cta = renderSlide(base, 0, 2026).querySelector('.footer .cta')!.textContent!;
    expect(cta).toBe('yapped2026.lol');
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

describe('list slides', () => {
  const vocab: Slide = {
    ...base,
    id: 'vocab',
    bars: undefined,
    body: undefined,
    lists: [
      {
        who: 'Kai',
        items: [
          { text: 'yall', count: '42' },
          { text: 'thanks', count: '7' },
        ],
        emoji: { text: '😭', count: '12' },
      },
      { who: 'Sam', items: [{ text: 'hahahahahahahahaha', count: '3' }] },
    ],
  };

  it('puts each word and its count in the same row', () => {
    const rows = renderSlide(vocab, 0, 2026).querySelectorAll('.list ol > li');
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector('.li-text')!.textContent).toBe('yall');
    expect(rows[0].querySelector('.li-count')!.textContent).toBe('42');
  });

  it('shows the top emoji as an unnumbered row, outside the ranking', () => {
    const el = renderSlide(vocab, 0, 2026);
    expect(el.querySelector('.list ol')!.textContent).not.toContain('😭');
    expect(el.querySelector('.list .li-emoji')!.textContent).toContain('😭');
  });

  it('shrinks a list with a long word instead of breaking the word', () => {
    const [kai, sam] = [...renderSlide(vocab, 0, 2026).querySelectorAll<HTMLElement>('.list ol')];
    expect(parseFloat(sam.style.fontSize)).toBeLessThan(parseFloat(kai.style.fontSize));
  });

  it('renders an unranked list without numbers', () => {
    const el = renderSlide(
      { ...vocab, lists: [{ who: 'Your year', ranked: false, items: [{ text: 'messages', count: '157' }] }] },
      0,
      2026,
    );
    expect(el.querySelector('.list ol')).toBeNull();
    expect(el.querySelector('.list ul > li')!.textContent).toBe('157messages');
  });
});
