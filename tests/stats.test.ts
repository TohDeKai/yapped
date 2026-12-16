import { describe, expect, it } from 'vitest';
import { parseExport } from '../src/engine/parse';
import { SLIDE_MASCOT } from '../src/engine/mascots';
import {
  CANDIDATES,
  DEFAULT_STORIES,
  FIXED_STORIES,
  MAX_STORIES,
  MIN_STORIES,
  buildCtx,
  fmtDuration,
  median,
  pickSlides,
  quotaFor,
  times,
} from '../src/engine/stats';
import { STOPWORDS } from '../src/engine/text';
import { ME, THEM, busyYear, exportOf, msg } from './fixtures';

const busy = () => parseExport(exportOf(busyYear()), 2026);

describe('helpers', () => {
  it('formats durations', () => {
    expect(fmtDuration(42)).toBe('42 sec');
    expect(fmtDuration(600)).toBe('10 min');
    expect(fmtDuration(3 * 3600 + 5 * 60)).toBe('3 h 5 min');
    expect(fmtDuration(5 * 86400)).toBe('5 days');
  });

  it('says "once" instead of "1 times"', () => {
    expect(times(1)).toBe('once');
    expect(times(2)).toBe('2 times');
    expect(times(1200)).toBe('1,200 times');
  });

  it('takes the median', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
  });
});

describe('buildCtx', () => {
  it('counts conversations started and reply times', () => {
    const chat = parseExport(
      exportOf([
        msg({ from: ME, at: '2026-01-01T09:00:00' }),
        msg({ from: THEM, at: '2026-01-01T09:02:00' }),
        msg({ from: THEM, at: '2026-01-02T09:00:00' }), // new conversation, after a 24 h gap
        msg({ from: ME, at: '2026-01-02T09:10:00' }),
      ]),
      2026,
    );
    const ctx = buildCtx(chat);
    expect(ctx.starts).toEqual([1, 1]);
    expect(ctx.replyTimes[1]).toEqual([120]);
    expect(ctx.replyTimes[0]).toEqual([600]);
  });
});

describe('pickSlides', () => {
  it('makes 10 slides: intro first, finale last, 5 fixed', () => {
    const { slides } = pickSlides(busy());
    expect(slides).toHaveLength(10);
    expect(slides[0].id).toBe('intro');
    expect(slides.at(-1)!.id).toBe('finale');
    expect(slides.filter((s) => s.fixed).map((s) => s.id)).toEqual(['intro', 'yapper', 'clock', 'vocab', 'finale']);
  });

  it('keeps the variable picks varied: at most 2 per group', () => {
    const { slides } = pickSlides(busy());
    const groups = slides.filter((s) => !s.fixed).map((s) => s.group);
    for (const g of new Set(groups)) expect(groups.filter((x) => x === g).length).toBeLessThanOrEqual(2);
  });

  it('picks the highest scoring candidates', () => {
    const { slides, pool } = pickSlides(busy());
    const picked = slides.filter((s) => !s.fixed);
    const worstPicked = Math.min(...picked.map((s) => s.score));
    const best = pool[0];
    expect(picked).toContainEqual(expect.objectContaining({ id: best.id }));
    expect(worstPicked).toBeGreaterThan(0);
  });

  it('never puts two slides of the same colour next to each other', () => {
    const { slides } = pickSlides(busy());
    for (let i = 1; i < slides.length; i++) expect(slides[i].theme).not.toBe(slides[i - 1].theme);
  });

  it('gives every slide its brand mascot', () => {
    const { slides } = pickSlides(busy());
    for (const s of slides) {
      if (s.id === 'clock') expect(['owl', 'kopi']).toContain(s.mascot);
      else if (s.id === 'yoy' || s.id === 'what-changed')
        continue; // the mascot follows the verdict
      else expect(s.mascot).toBe(SLIDE_MASCOT[s.id]);
    }
  });

  it('uses the owl for a night-time chat', () => {
    const night = [
      ...Array.from({ length: 20 }, (_, i) =>
        msg({ from: i % 2 ? ME : THEM, at: `2026-05-0${1 + (i % 5)}T02:${String(10 + i).padStart(2, '0')}:00` }),
      ),
    ];
    const clock = pickSlides(parseExport(exportOf(night), 2026)).slides.find((s) => s.id === 'clock')!;
    expect(clock.mascot).toBe('owl');
  });

  it('still works for a tiny chat, with fewer variable slides', () => {
    const tiny = parseExport(
      exportOf([msg({ from: ME, at: '2026-01-01T10:00:00' }), msg({ from: THEM, at: '2026-01-01T10:01:00' })]),
      2026,
    );
    const { slides } = pickSlides(tiny);
    expect(slides.length).toBeGreaterThanOrEqual(5);
    expect(slides.length).toBeLessThanOrEqual(10);
  });
});

describe('deck length', () => {
  it('makes as many stories as asked, from 6 to 20, when the chat has enough', () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    for (const total of [MIN_STORIES, 8, DEFAULT_STORIES, 14]) {
      const { slides } = pickSlides(chat, 'mix', total - FIXED_STORIES);
      expect(slides, String(total)).toHaveLength(total);
      expect(slides[0].id).toBe('intro');
      expect(slides.at(-1)!.id).toBe('finale');
      expect(slides.filter((s) => s.fixed)).toHaveLength(FIXED_STORIES);
    }
  });

  it('defaults to 10 and caps the range at 6 to 20', () => {
    expect([MIN_STORIES, DEFAULT_STORIES, MAX_STORIES]).toEqual([6, 10, 20]);
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    expect(pickSlides(chat, 'mix', 99).slides.length).toBeLessThanOrEqual(MAX_STORIES);
    expect(pickSlides(chat, 'mix', 0).slides.length).toBeGreaterThanOrEqual(MIN_STORIES);
  });

  it('stops at what the chat has when asked for more', () => {
    const { slides, pool } = pickSlides(busy(), 'nice', MAX_STORIES - FIXED_STORIES);
    expect(slides.length).toBe(Math.min(MAX_STORIES, FIXED_STORIES + pool.length));
    expect(new Set(slides.map((s) => s.id)).size).toBe(slides.length);
  });

  it('spreads the extra stories between the fixed ones', () => {
    const chat = parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);
    const ids = pickSlides(chat, 'mix', 9)
      .slides.map((s) => (s.fixed ? s.id : '.'))
      .join(' ');
    // Year over year leads, right after the intro; the rest are spread out.
    expect(ids).toBe('intro . yapper . . . clock . . . vocab . . finale');
  });

  it('keeps the mix split at about 40% sweet, 60% savage', () => {
    expect(quotaFor('mix', 5)).toEqual({ nice: 2, roast: 3 });
    expect(quotaFor('mix', 10)).toEqual({ nice: 4, roast: 6 });
    expect(quotaFor('nice', 12)).toEqual({ nice: 12, roast: 0 });
    expect(quotaFor('roast', 1)).toEqual({ nice: 0, roast: 1 });
  });
});

describe('privacy: slides never quote real messages', () => {
  const secret = 'Name: Test Person Passport No: K7654321Z DOB: 01/01/2000 this is a long private message right here';
  const question = 'are you free on the secret date we talked about?';

  const chat = () =>
    parseExport(
      exportOf([
        ...busyYear(),
        msg({ from: ME, at: '2026-12-20T10:00:00', text: secret }),
        msg({ from: THEM, at: '2026-12-21T09:00:00', text: question }),
        msg({ from: ME, at: '2026-12-22T09:00:00', text: 'yes' }),
      ]),
      2026,
    );

  it('keeps message text out of every candidate slide, in every mode', () => {
    const decks = (['nice', 'roast', 'mix'] as const).map((m) => pickSlides(chat(), m));
    const all = JSON.stringify(decks.flatMap((d) => [...d.pool, ...d.slides]));
    expect(all).not.toContain('K7654321Z');
    expect(all).not.toContain('secret date');
  });

  it('has no quote field on any slide', () => {
    const { pool } = pickSlides(chat());
    for (const s of pool) expect(s).not.toHaveProperty('quote');
  });

  it('reports "left on read" and "essay" as counts', () => {
    const { pool } = pickSlides(chat(), 'roast');
    const lor = pool.find((s) => s.id === 'left-on-read');
    const essay = pool.find((s) => s.id === 'essayist');
    expect(lor?.big).toMatch(/h|days/);
    expect(essay?.big).toMatch(/\d+ words/);
  });
});

describe('list slides', () => {
  it('top words: each row is a word with its count, the emoji sits on its own row', () => {
    const { slides } = pickSlides(busy());
    const vocab = slides.find((s) => s.id === 'vocab')!;
    for (const l of vocab.lists!) {
      expect(l.items.length).toBeGreaterThan(0);
      for (const it of l.items) {
        expect(it.text).toMatch(/^[\p{L}\p{N}]+$/u);
        expect(it.count).toMatch(/^[\d,]+×$/);
      }
      if (l.emoji) expect(l.items.map((i) => i.text)).not.toContain(l.emoji.text);
    }
  });

  it('signature words: the word and its count share one row, and it is never a filler word', () => {
    const chat = parseExport(
      exportOf([
        ...Array.from({ length: 6 }, (_, i) => msg({ from: ME, at: `2026-02-0${i + 1}T10:00:00`, text: 'for the shiok' })),
        ...Array.from({ length: 6 }, (_, i) => msg({ from: THEM, at: `2026-02-0${i + 1}T10:05:00`, text: 'and the bojio' })),
      ]),
      2026,
    );
    const ctx = buildCtx(chat);
    const sig = CANDIDATES.map((c) => c(ctx)).find((d) => d?.id === 'signature')!;
    expect(sig).toBeTruthy();
    expect(sig.lists!.map((l) => l.items)).toEqual([[{ text: 'shiok', count: '6×' }], [{ text: 'bojio', count: '6×' }]]);
    for (const l of sig.lists!) for (const it of l.items) expect(STOPWORDS.has(it.text)).toBe(false);
  });

  it('finale: the year in review is an unranked list of label and value rows', () => {
    const { slides } = pickSlides(busy());
    const [year] = slides.at(-1)!.lists!;
    expect(year.ranked).toBe(false);
    expect(year.items[0]).toEqual({ text: 'messages', count: expect.stringMatching(/^[\d,]+$/) });
    for (const it of year.items) expect(it.count).toBeTruthy();
  });
});

describe('pottymouth', () => {
  const chat = () =>
    parseExport(
      exportOf([
        ...busyYear(),
        ...Array.from({ length: 6 }, (_, i) => msg({ from: THEM, at: `2026-11-0${i + 1}T10:00:00`, text: 'wah fk la the queue so long' })),
        msg({ from: ME, at: '2026-11-08T10:00:00', text: 'shit' }),
      ]),
      2026,
    );

  it('counts swears, names the worst offender and shows the favourite word censored', () => {
    const s = pickSlides(chat(), 'roast').pool.find((x) => x.id === 'pottymouth')!;
    expect(s.big).toBe('"f***"');
    expect(s.title).toBe('Sam swore 6 times');
    expect(s.mascot).toBe('pottymouth');
    expect(JSON.stringify(s)).not.toContain('queue');
  });

  it('skips the slide when nobody swears', () => {
    expect(pickSlides(busy(), 'mix').pool.some((x) => x.id === 'pottymouth')).toBe(false);
  });
});
