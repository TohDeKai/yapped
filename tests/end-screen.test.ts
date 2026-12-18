// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import type { Slide } from '../src/engine/stats';
import { renderEndScreen } from '../src/ui/end-screen';

const slide = (id: string, fixed = false): Slide => ({
  id,
  group: 'g',
  fixed,
  score: 1,
  theme: 'mint',
  mascot: 'yappy',
  kicker: id,
  title: id,
});

const handlers = () => ({
  onShare: vi.fn(),
  onHide: vi.fn(),
  onUnhide: vi.fn(),
  onSaveAll: vi.fn(),
  onReplay: vi.fn(),
  onNewChat: vi.fn(),
});

describe('end screen', () => {
  const visible = [slide('intro', true), slide('a'), slide('finale', true)];
  const hidden = [slide('b')];

  it('shows a thumbnail for every slide in the story, then the hidden ones', () => {
    const el = renderEndScreen({ visible, hidden, year: 2026, canHide: (id) => !['intro', 'finale'].includes(id) }, handlers());
    expect(el.querySelectorAll('.thumb:not(.is-hidden)')).toHaveLength(3);
    expect(el.querySelectorAll('.thumb.is-hidden')).toHaveLength(1);
  });

  it('only offers Hide where a slide can be hidden', () => {
    const el = renderEndScreen({ visible, hidden, year: 2026, canHide: (id) => !['intro', 'finale'].includes(id) }, handlers());
    const hideButtons = [...el.querySelectorAll('button')].filter((b) => b.textContent === 'Hide');
    expect(hideButtons).toHaveLength(1);
  });

  it('wires up share, hide, unhide and the main actions', () => {
    const h = handlers();
    const el = renderEndScreen({ visible, hidden, year: 2026, canHide: (id) => id === 'a' }, h);
    const click = (label: string, n = 0) =>
      ([...el.querySelectorAll('button')].filter((b) => b.textContent === label)[n] as HTMLButtonElement).click();
    click('Share', 1);
    expect(h.onShare).toHaveBeenCalledWith(visible[1], 1);
    click('Hide');
    expect(h.onHide).toHaveBeenCalledWith('a');
    click('Unhide');
    expect(h.onUnhide).toHaveBeenCalledWith('b');
    click('Save all');
    click('Watch again');
    click('New chat');
    expect(h.onSaveAll).toHaveBeenCalled();
    expect(h.onReplay).toHaveBeenCalled();
    expect(h.onNewChat).toHaveBeenCalled();
  });

  it('asks for feedback with a link to r/Yapped', () => {
    const root = renderEndScreen({ visible, hidden, year: 2026, canHide: () => true }, handlers());
    const a = root.querySelector<HTMLAnchorElement>('.end-feedback a')!;
    expect(root.querySelector('.end-feedback')!.textContent).toMatch(/Any feedback\?/);
    expect(a.href).toBe('https://www.reddit.com/r/Yapped/');
    expect(a.querySelector('.reddit-icon svg')).not.toBeNull();
  });
});
