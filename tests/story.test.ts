import { describe, expect, it } from 'vitest';
import { Story } from '../src/ui/story';

const ids = ['intro', 'yapper', 'a', 'b', 'clock', 'finale'];
const slides = ids.map((id) => ({ id, fixed: ['intro', 'yapper', 'clock', 'finale'].includes(id) }));

describe('Story', () => {
  it('starts on the first slide with nothing hidden', () => {
    const s = new Story(slides);
    expect(s.index).toBe(0);
    expect(s.visible.map((x) => x.id)).toEqual(ids);
    expect(s.atEnd).toBe(false);
  });

  it('moves forward and back, and reaches the end screen after the last slide', () => {
    const s = new Story(slides);
    s.next();
    expect(s.current!.id).toBe('yapper');
    s.prev();
    s.prev();
    expect(s.index).toBe(0);
    for (let i = 0; i < 6; i++) s.next();
    expect(s.atEnd).toBe(true);
    expect(s.current).toBeNull();
    s.prev();
    expect(s.current!.id).toBe('finale');
  });

  it('hides a slide and keeps the place sensible', () => {
    const s = new Story(slides);
    s.goTo(2);
    s.hide('a');
    expect(s.visible.map((x) => x.id)).not.toContain('a');
    expect(s.current!.id).toBe('b');
    expect(s.hidden.map((x) => x.id)).toEqual(['a']);
  });

  it('never hides the intro or finale', () => {
    const s = new Story(slides);
    expect(s.canHide('intro')).toBe(false);
    expect(s.canHide('finale')).toBe(false);
    s.hide('intro');
    expect(s.visible[0].id).toBe('intro');
  });

  it('brings a hidden slide back in its original place', () => {
    const s = new Story(slides);
    s.hide('a');
    s.hide('yapper');
    s.unhide('a');
    expect(s.visible.map((x) => x.id)).toEqual(['intro', 'a', 'b', 'clock', 'finale']);
  });

  it('still plays when every hideable slide is hidden', () => {
    const s = new Story(slides);
    for (const id of ids) s.hide(id);
    expect(s.visible.map((x) => x.id)).toEqual(['intro', 'finale']);
  });

  it('restarts from the top', () => {
    const s = new Story(slides);
    s.goTo(4);
    s.restart();
    expect(s.index).toBe(0);
  });
});
