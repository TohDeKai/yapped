import { describe, expect, it } from 'vitest';
import { daysOn, layoutOf } from '../src/engine/layouts';
import type { Slide } from '../src/engine/stats';
import {
  duplicate,
  makeDots,
  move,
  namesIn,
  parseDeck,
  parseNumbers,
  remove,
  rename,
  seedDeck,
  templates,
  type Deck,
} from '../src/demo/deck';

const slide = (over: Partial<Slide> = {}): Slide => ({
  id: 'yapper',
  group: 'fixed',
  fixed: true,
  score: 1,
  theme: 'mint',
  mascot: 'yappy',
  kicker: 'Who talks more?',
  title: 'Rick carried this chat, not Ricky',
  bars: [
    { label: 'Rick', value: 3, display: '3' },
    { label: 'Morty', value: 1, display: '1' },
  ],
  ...over,
});

const deck = (...slides: Slide[]): Deck => ({ year: 2026, slides });

describe('demo deck', () => {
  it('starts from a full sample deck', () => {
    const d = seedDeck();
    expect(d.slides.length).toBeGreaterThanOrEqual(5);
    expect(parseDeck(JSON.stringify(d))).not.toBeNull();
  });

  it('offers every story as a template, duo and group', () => {
    const t = templates();
    expect(t.some((x) => x.slide.id === 'yapper')).toBe(true);
    expect(t.some((x) => x.slide.id.startsWith('g-'))).toBe(true);
    expect(new Set(t.map((x) => x.key)).size).toBe(t.length);
  });

  it('moves, duplicates and removes cards without touching the original', () => {
    const a = slide({ kicker: 'a' });
    const b = slide({ kicker: 'b' });
    const d = deck(a, b);
    expect(move(d, 0, 1).slides.map((s) => s.kicker)).toEqual(['b', 'a']);
    expect(move(d, 0, -1)).toBe(d);
    const dup = duplicate(d, 0);
    expect(dup.slides.map((s) => s.kicker)).toEqual(['a', 'a', 'b']);
    expect(dup.slides[1]).not.toBe(a);
    expect(remove(d, 0).slides).toEqual([b]);
    expect(d.slides).toEqual([a, b]);
  });

  it('renames whole words everywhere, and can swap two names', () => {
    const d = deck(slide({ lists: [{ who: 'Morty', items: [{ text: 'Rick', count: '2×' }] }], who: 'Rick' }));
    const r = rename(d, [
      ['Rick', 'Kai'],
      ['Morty', 'Sam'],
    ]).slides[0]!;
    expect(r.title).toBe('Kai carried this chat, not Ricky');
    expect(r.bars!.map((b) => b.label)).toEqual(['Kai', 'Sam']);
    expect(r.lists![0]!.who).toBe('Sam');
    expect(r.who).toBe('Kai');
    expect(r.id).toBe('yapper');
    const swapped = rename(d, [
      ['Rick', 'Morty'],
      ['Morty', 'Rick'],
    ]).slides[0]!;
    expect(swapped.bars!.map((b) => b.label)).toEqual(['Morty', 'Rick']);
  });

  it('suggests the names on the cards', () => {
    expect(namesIn(deck(slide(), slide()))).toEqual(['Rick', 'Morty']);
  });

  it('reads number lists', () => {
    expect(parseNumbers('1, 2 3,x')).toEqual([1, 2, 3, 0]);
  });

  it('makes day dots with the right count, a lit run and a dark gap', () => {
    const d = makeDots({ len: 300, active: 200, hi: [10, 40], gap: [100, 120] }, 2026);
    const on = daysOn(d);
    expect(d.len).toBe(300);
    expect(on.filter(Boolean).length).toBe(200);
    expect(on.slice(10, 41).every(Boolean)).toBe(true);
    expect(on.slice(100, 121).some(Boolean)).toBe(false);
    expect(d.hi).toEqual([10, 40]);
    expect(d.gap).toEqual([100, 120]);
    expect(layoutOf(slide({ id: 'streak', bars: undefined, days: d }))).toBe('dots');
  });

  it('rejects files that are not decks', () => {
    expect(parseDeck('nope')).toBeNull();
    expect(parseDeck(JSON.stringify({ year: 2026, slides: [{ id: 'x' }] }))).toBeNull();
    expect(parseDeck(JSON.stringify(deck(slide({ mascot: 'nobody' as Slide['mascot'] }))))).toBeNull();
  });
});
