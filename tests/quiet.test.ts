// Quiet chats (a few hundred messages a year) get a warm-up story instead of thin stats.
import { describe, expect, it } from 'vitest';
import { pickGroupSlides } from '../src/engine/group';
import { parseExport, parseGroupExport } from '../src/engine/parse';
import { QUIET_MESSAGES, QUIET_MIN_SCORE } from '../src/engine/quiet';
import { pickSlides } from '../src/engine/stats';
import { BEN, MEI, ME, THEM, busyYear, exportOf, groupOf, groupYear, msg } from './fixtures';

/** `n` messages over a few days in March: a quiet chat. */
function quietYear(n = 30, people = [ME, THEM]) {
  const lines = ['hi', 'gn', 'ok see you', 'haha nice', 'where are you', 'gn', 'lunch?', 'sure'];
  return Array.from({ length: n }, (_, i) =>
    msg({
      from: people[i % people.length],
      at: `2026-03-${String(10 + (i % 3)).padStart(2, '0')}T${String(9 + (i % 12)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00`,
      text: lines[i % lines.length],
    }),
  );
}

const quiet = () => parseExport(exportOf(quietYear()), 2026);
const busy = () => parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);

describe('quiet duo chats', () => {
  it('open with a warm-up story that says to yap more next year', () => {
    for (const mode of ['nice', 'roast', 'mix'] as const) {
      const { slides } = pickSlides(quiet(), mode);
      expect(slides[1].id, mode).toBe('warm-up');
      expect(slides[1].big).toBe('3 days');
      expect(slides[1].body).toContain('2027');
    }
  });

  it('drop the "new friend" story, which the warm-up replaces', () => {
    expect(pickSlides(quiet(), 'nice', 15).slides.map((s) => s.id)).not.toContain('yoy');
  });

  it('only keep strong stories, so the deck is shorter rather than padded', () => {
    const { slides } = pickSlides(quiet(), 'mix', 15);
    for (const s of slides) if (!s.fixed && s.id !== 'warm-up') expect(s.score, s.id).toBeGreaterThanOrEqual(QUIET_MIN_SCORE);
  });

  it('end on the Starter Pack', () => {
    const nice = pickSlides(quiet(), 'nice').slides.at(-1)!;
    expect(nice.title).toBe('The Starter Pack');
    expect(pickSlides(quiet(), 'roast').slides.at(-1)!.title).toBe('Diagnosis: Starter Pack');
  });

  it('only list top words used at least 3 times, else "still warming up"', () => {
    const vocab = pickSlides(quiet(), 'nice').slides.find((s) => s.id === 'vocab')!;
    for (const l of vocab.lists!) {
      const counts = l.items.filter((r) => r.count).map((r) => Number.parseInt(r.count!, 10));
      for (const c of counts) expect(c).toBeGreaterThanOrEqual(3);
      if (!counts.length) expect(l.items).toEqual([{ text: 'still warming up' }]);
    }
    const lonely = parseExport(exportOf([...quietYear(4), msg({ from: THEM, at: '2026-04-01T10:00:00', text: 'hello' })]), 2026);
    const lists = pickSlides(lonely, 'nice').slides.find((s) => s.id === 'vocab')!.lists!;
    expect(lists.every((l) => l.ranked === false && l.items[0].text === 'still warming up')).toBe(true);
  });

  it('say "1 page", not "1 pages"', () => {
    expect(pickSlides(quiet(), 'nice').slides[0].body).toMatch(/About 1 page of/);
  });

  it('leave busy chats alone', () => {
    expect(busy().msgs.length).toBeGreaterThanOrEqual(QUIET_MESSAGES);
    const { slides } = pickSlides(busy(), 'nice');
    expect(slides.map((s) => s.id)).not.toContain('warm-up');
    expect(slides.at(-1)!.title).not.toContain('Starter Pack');
  });
});

describe('quiet group chats', () => {
  const quietGroup = () => parseGroupExport(groupOf(quietYear(30, [ME, THEM, MEI, BEN])), 2026);

  it('get the warm-up story and the Starter Pack too', () => {
    const { slides } = pickGroupSlides(quietGroup(), 'roast');
    expect(slides[1].id).toBe('g-warm-up');
    expect(slides.at(-1)!.title).toBe('Diagnosis: Starter Pack');
  });

  it('leave busy groups alone', () => {
    const { slides } = pickGroupSlides(parseGroupExport(groupOf(groupYear()), 2026), 'nice');
    expect(slides.map((s) => s.id)).not.toContain('g-warm-up');
  });
});

describe('quiet copy', () => {
  const words = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  it('keeps titles to 8 words and bodies to 10', () => {
    for (const mode of ['nice', 'roast'] as const)
      for (const s of pickSlides(quiet(), mode).slides.filter((x) => ['warm-up', 'finale'].includes(x.id))) {
        expect(words(s.title), s.title).toBeLessThanOrEqual(8);
        expect(words(s.body ?? ''), s.body).toBeLessThanOrEqual(10);
      }
  });
});

it('keeps the warm-up days off the receipt (days talking is already there)', () => {
  const receipt = pickSlides(quiet(), 'nice')
    .slides.at(-1)!
    .lists![0].items.map((r) => r.text);
  expect(receipt).toContain('days talking');
  expect(receipt).not.toContain('Warm-up year');
});
