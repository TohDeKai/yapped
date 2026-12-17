import { describe, expect, it, vi } from 'vitest';
import { createNav } from '../src/nav';

// A fake History that behaves like the browser's: push drops forward entries.
function fakeHistory(url = '/') {
  const entries: { state: unknown; url: string }[] = [{ state: null, url }];
  let at = 0;
  return {
    get state() {
      return entries[at].state;
    },
    get url() {
      return entries[at].url;
    },
    get length() {
      return entries.length;
    },
    pushState(state: unknown, _t: string, u?: string) {
      entries.splice(at + 1);
      entries.push({ state, url: u ?? entries[at].url });
      at++;
    },
    replaceState(state: unknown, _t: string, u?: string) {
      entries[at] = { state, url: u ?? entries[at].url };
    },
    /** Moves like the Back/Forward buttons and returns the new entry's state (what popstate carries). */
    go(n: number) {
      at += n;
      return entries[at].state;
    },
  };
}

describe('in-app history', () => {
  it('Back from a step goes to the step before, not off the site', () => {
    const h = fakeHistory();
    const nav = createNav(h);
    const shown: string[] = [];
    nav.home(() => void shown.push('landing'));
    nav.push(() => void shown.push('modes'));
    nav.push(() => void shown.push('handoff'));
    expect(h.length).toBe(3);

    expect(nav.pop(h.go(-1))).toBe(true);
    expect(nav.pop(h.go(-1))).toBe(false); // the landing page is read from the URL again
    expect(shown).toEqual(['landing', 'modes', 'handoff', 'modes']);
  });

  it('Forward works too, until a new step replaces it', () => {
    const h = fakeHistory();
    const nav = createNav(h);
    const shown: string[] = [];
    nav.home(() => void shown.push('landing'));
    nav.push(() => void shown.push('modes'));
    nav.push(() => void shown.push('handoff'));
    nav.pop(h.go(-1));
    expect(nav.pop(h.go(1))).toBe(true);
    expect(shown.at(-1)).toBe('handoff');

    nav.pop(h.go(-1));
    nav.push(() => void shown.push('story'));
    expect(h.length).toBe(3);
    expect(nav.pop(h.go(-1))).toBe(true);
    expect(shown.at(-1)).toBe('modes');
  });

  it('stops the screen being left (timers, key listeners)', () => {
    const h = fakeHistory();
    const nav = createNav(h);
    const stop = vi.fn();
    nav.home(() => {});
    nav.push(() => stop);
    expect(stop).not.toHaveBeenCalled();
    nav.push(() => {});
    expect(stop).toHaveBeenCalledTimes(1);
    nav.pop(h.go(-1)); // back to the screen with a stop: it starts again
    nav.pop(h.go(-1));
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('home replaces the entry it is on, or adds one when coming from a step', () => {
    const h = fakeHistory('/#s=v2.abc');
    const nav = createNav(h);
    nav.home(() => {}, '/');
    expect(h.length).toBe(1);
    expect(h.url).toBe('/');
    nav.push(() => {});
    nav.home(() => {}, '/');
    expect(h.length).toBe(3);
  });

  it('a step left over from before a reload is read from the URL', () => {
    const h = fakeHistory();
    const nav = createNav(h);
    expect(nav.pop({ yapped: 2 })).toBe(false);
    expect(nav.pop(null)).toBe(false);
  });
});
