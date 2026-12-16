import { describe, expect, it } from 'vitest';
import { parseExport } from '../src/engine/parse';
import { SLIDE_MASCOT } from '../src/engine/mascots';
import { CANDIDATES, TONE, buildCtx, pickSlides, type Mode } from '../src/engine/stats';
import { ME, THEM, busyYear, exportOf, msg } from './fixtures';

/** `perDay` alternating messages a day, every day from 1 Jan for `days` days. */
function steady(year: number, perDay: number, days = 150, from = ME) {
  const out: unknown[] = [];
  for (let d = 0; d < days; d++) {
    const day = new Date(Date.UTC(year, 0, 1 + d)).toISOString().slice(0, 10);
    for (let i = 0; i < perDay; i++) {
      const who = i % 2 ? (from === ME ? THEM : ME) : from;
      out.push(
        msg({
          from: who,
          at: `${day}T${String(10 + Math.floor(i / 6)).padStart(2, '0')}:${String((i * 9) % 60).padStart(2, '0')}:00`,
          text: 'hello there friend',
        }),
      );
    }
  }
  return out;
}

const twoYears = (prevPerDay: number, nowPerDay: number) =>
  parseExport(exportOf([...steady(2025, prevPerDay), ...steady(2026, nowPerDay)]), 2026);

const yoyOf = (chat: ReturnType<typeof twoYears>, mode: Mode = 'roast') =>
  CANDIDATES.map((c) => c(buildCtx(chat, mode))).find((d) => d?.id === 'yoy');

describe('tones', () => {
  it('gives every candidate story a tone', () => {
    const ctx = buildCtx(parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026));
    for (const d of CANDIDATES.map((c) => c(ctx))) if (d) expect(TONE[d.id], d.id).toBeDefined();
  });

  it('gives every story a brand mascot', () => {
    for (const id of Object.keys(TONE)) expect(SLIDE_MASCOT[id], id).toBeDefined();
  });

  it('drops typo of the year and files the apology tracker under roast', () => {
    expect(TONE['typo-king']).toBeUndefined();
    expect(TONE.sorry).toBe('roast');
  });
});

describe('modes', () => {
  const chat = () => parseExport(exportOf([...busyYear(2025), ...busyYear(2026)]), 2026);

  it('nice mode only uses nice stories', () => {
    const { slides, mode } = pickSlides(chat(), 'nice');
    expect(mode).toBe('nice');
    for (const s of slides.filter((s) => !s.fixed)) expect(TONE[s.id], s.id).not.toBe('roast');
  });

  it('roast mode only uses roast stories', () => {
    const { slides } = pickSlides(chat(), 'roast');
    for (const s of slides.filter((s) => !s.fixed)) expect(TONE[s.id], s.id).not.toBe('nice');
  });

  it('mix mode uses both', () => {
    const tones = pickSlides(chat(), 'mix')
      .slides.filter((s) => !s.fixed)
      .map((s) => TONE[s.id]);
    expect(tones.filter((t) => t === 'roast').length).toBeGreaterThanOrEqual(2);
    expect(tones.filter((t) => t === 'nice').length).toBeGreaterThanOrEqual(1);
  });

  it('defaults to nice and keeps 10 slides in every mode', () => {
    expect(pickSlides(chat()).mode).toBe('nice');
    for (const m of ['nice', 'roast', 'mix'] as Mode[]) expect(pickSlides(chat(), m).slides).toHaveLength(10);
  });

  it('roast and mix end on a diagnosis, nice ends on a duo type', () => {
    expect(pickSlides(chat(), 'roast').slides.at(-1)!.title).toMatch(/^Diagnosis: /);
    expect(pickSlides(chat(), 'mix').slides.at(-1)!.title).toMatch(/^Diagnosis: /);
    expect(pickSlides(chat(), 'nice').slides.at(-1)!.title).toMatch(/^The /);
  });

  it('who talks more gets roast copy in roast mode', () => {
    const lopsided = parseExport(exportOf([...steady(2026, 4), ...steady(2026, 4).filter((_, i) => i % 2 === 0)]), 2026);
    expect(pickSlides(lopsided, 'roast').slides[1].title).toMatch(/carrying this friendship/);
    expect(pickSlides(lopsided, 'nice').slides[1].title).not.toMatch(/carrying/);
  });
});

describe('friends no more (year over year)', () => {
  it('compares the same dates in both years, so an unfinished year is fair', () => {
    // 2025 runs all year, 2026 stops after 150 days at the same daily rate.
    const chat = parseExport(exportOf([...steady(2025, 6, 365), ...steady(2026, 6)]), 2026);
    expect(yoyOf(chat)!.title).toBe('Still here. Somehow.');
  });

  it.each([
    [6, 12, 'Clingy much?', 'Upgraded to besties'],
    [10, 10, 'Still here. Somehow.', 'Still going strong'],
    [10, 6, 'Drifting apart…', 'A quieter year, same duo'],
    [10, 4, 'FRIENDS NO MORE?!', 'Different seasons, same friends'],
  ])('%i → %i a day: "%s" (roast) / "%s" (nice)', (a, b, roast, nice) => {
    expect(yoyOf(twoYears(a, b), 'roast')!.title).toBe(roast);
    expect(yoyOf(twoYears(a, b), 'nice')!.title).toBe(nice);
  });

  it('shows the two years as bars and picks a mascot to match', () => {
    const d = yoyOf(twoYears(10, 4))!;
    expect(d.bars!.map((b) => b.label)).toEqual(['2025', '2026']);
    expect(d.big).toBe('-60%');
    expect(d.mascot).toBe('ghost');
  });

  it('is a new friend when the chat started this year', () => {
    const chat = parseExport(exportOf(steady(2026, 6)), 2026);
    expect(yoyOf(chat)!.title).toBe('New friend unlocked');
  });

  it('is always in the deck when it exists', () => {
    for (const m of ['nice', 'roast', 'mix'] as Mode[]) expect(pickSlides(twoYears(10, 4), m).slides.map((s) => s.id)).toContain('yoy');
  });

  it('roasts who drifted and who got slower', () => {
    const prev = steady(2025, 10);
    // 2026: Sam barely talks and takes ages to reply.
    const now: unknown[] = [];
    for (let d = 0; d < 150; d++) {
      const day = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
      for (let i = 0; i < 6; i++) now.push(msg({ from: ME, at: `${day}T09:0${i}:00` }));
      now.push(msg({ from: THEM, at: `${day}T13:00:00` }));
    }
    const ctx = buildCtx(parseExport(exportOf([...prev, ...now]), 2026), 'roast');
    const ids = CANDIDATES.map((c) => c(ctx))
      .filter(Boolean)
      .map((d) => d!.id);
    expect(ids).toContain('who-drifted');
    expect(ids).toContain('reply-then-now');
  });
});

describe('reply speed, then vs now', () => {
  it('skips a slowdown that is still under 2 minutes', () => {
    const fast = (year: number, gap: number) =>
      Array.from({ length: 40 }, (_, i) => [
        msg({
          from: ME,
          at: `${year}-02-${String(1 + (i % 28)).padStart(2, '0')}T${String(8 + Math.floor(i / 28)).padStart(2, '0')}:00:00`,
        }),
        msg({
          from: THEM,
          at: `${year}-02-${String(1 + (i % 28)).padStart(2, '0')}T${String(8 + Math.floor(i / 28)).padStart(2, '0')}:00:${String(gap).padStart(2, '0')}`,
        }),
      ]).flat();
    const ctx = buildCtx(parseExport(exportOf([...fast(2025, 7), ...fast(2026, 14)]), 2026), 'roast');
    expect(CANDIDATES.map((c) => c(ctx)).find((d) => d?.id === 'reply-then-now')).toBeUndefined();
  });
});

describe('new stories', () => {
  const pool = (raw: unknown[], mode: Mode = 'nice') => {
    const ctx = buildCtx(parseExport(exportOf(raw), 2026), mode);
    return new Map(
      CANDIDATES.map((c) => c(ctx))
        .filter(Boolean)
        .map((d) => [d!.id, d!]),
    );
  };

  it('day one: counts the days since your first message ever', () => {
    const p = pool([msg({ from: ME, at: '2024-01-01T10:00:00' }), ...steady(2026, 4)]);
    expect(p.get('day-one')!.big).toMatch(/^\d[\d,]* days$/);
    expect(p.get('day-one')!.body).toMatch(/1 January 2024/);
  });

  it('conversation killer: who sends the last message before a long silence', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 20; d++) {
      const day = `2026-03-${String(d).padStart(2, '0')}`;
      raw.push(msg({ from: ME, at: `${day}T10:00:00` }), msg({ from: THEM, at: `${day}T10:01:00` }));
    }
    expect(pool(raw).get('convo-killer')!.title).toMatch(/^Sam ended/);
  });

  it('seen-zoned: questions that never got an answer within 12 hours', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 8; d++) {
      const day = `2026-04-0${d}`.replace(/-0(\d\d)$/, '-$1');
      raw.push(msg({ from: ME, at: `2026-04-${String(d).padStart(2, '0')}T08:00:00`, text: 'dinner later?' }));
      raw.push(msg({ from: THEM, at: `2026-04-${String(d).padStart(2, '0')}T22:00:00`, text: 'oh' }));
      void day;
    }
    expect(pool(raw).get('seen-zoned')!.title).toMatch(/^Kai had 8 questions left hanging/);
  });

  it('one-sided goodnights: goodnights that got nothing back', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 6; d++) {
      const day = `2026-05-${String(d).padStart(2, '0')}`;
      raw.push(msg({ from: THEM, at: `${day}T20:00:00`, text: 'eat already?' }));
      raw.push(msg({ from: ME, at: `${day}T23:00:00`, text: 'gn' }));
    }
    expect(pool(raw).get('one-sided-gn')!.title).toMatch(/^Kai said goodnight 6 times/);
  });

  it('goodnight streak: nights in a row with a goodnight', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 5; d++) {
      const day = `2026-05-${String(d).padStart(2, '0')}`;
      raw.push(msg({ from: ME, at: `${day}T23:00:00`, text: 'gn' }), msg({ from: THEM, at: `${day}T23:01:00`, text: 'night night' }));
    }
    expect(pool(raw).get('goodnight-streak')!.big).toBe('5 nights');
  });

  it('ghost month: the quietest month', () => {
    const raw = steady(2026, 6, 200).filter((m) => !(m as { date: string }).date.startsWith('2026-04'));
    raw.push(msg({ from: ME, at: '2026-04-10T10:00:00' }));
    const g = pool(raw, 'roast').get('ghost-month')!;
    expect(g.title).toBe('Where were you in April?');
    expect(g.chart!.highlight).toBe(3);
  });

  it('effort gap: one writes paragraphs, the other single words', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 30; d++) {
      const day = `2026-06-${String(d).padStart(2, '0')}`;
      raw.push(msg({ from: ME, at: `${day}T10:00:00`, text: 'so today I went to the market and bought some fruit for us' }));
      raw.push(msg({ from: THEM, at: `${day}T10:05:00`, text: 'nice' }));
    }
    expect(pool(raw, 'roast').get('effort-gap')!.title).toMatch(/^Kai writes \d+(\.\d)?× more per message/);
  });

  it('always there, best day and simp meter show up on a busy chat', () => {
    const p = pool([...busyYear(2026)], 'nice');
    expect(p.has('always-there')).toBe(true);
    expect(p.has('best-day')).toBe(true);
    const r = pool([...steady(2026, 3)], 'roast');
    expect(r.get('simp')?.title ?? '').toMatch(/simp|Nobody/);
  });
});
