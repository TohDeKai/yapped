import { describe, expect, it } from 'vitest';
import { arrow, changeRows, closeness, verdictOf } from '../src/engine/closeness';
import type { Msg } from '../src/engine/parse';

/** A message from `who` on `day` at `time` (HH:MM:SS), local = UTC. */
function m(who: number, day: string, time = '10:00:00'): Msg {
  const ts = new Date(`${day}T${time}Z`);
  return {
    id: 0,
    who,
    ts,
    day,
    hour: ts.getUTCHours(),
    minute: ts.getUTCMinutes(),
    weekday: ts.getUTCDay(),
    month: ts.getUTCMonth(),
    text: 'hi',
    kind: 'text',
    edited: false,
    forwarded: false,
    reactions: [],
  };
}

const dayOf = (year: number, d: number) => new Date(Date.UTC(year, 0, 1 + d)).toISOString().slice(0, 10);

/** Every `every` days for 100 days: a back-and-forth of `n` messages, `gap` seconds apart. */
function chat(year: number, { every = 1, n = 4, gap = 120, starter = (_d: number): number => 0, hour = 10 } = {}): Msg[] {
  const out: Msg[] = [];
  for (let d = 0; d < 100; d += every) {
    const s = starter(d);
    for (let i = 0; i < n; i++) {
      const t = hour * 3600 + i * gap;
      const time = `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
      out.push(m(i % 2 ? 1 - s : s, dayOf(year, d), time));
    }
  }
  return out;
}

describe('closeness score', () => {
  it('is zero when nothing changed', () => {
    const c = closeness(chat(2025), chat(2026), 2)!;
    expect(c.score).toBe(0);
    expect(c.signals.map((s) => s.key)).toEqual(['messages', 'days', 'replies', 'balance']);
  });

  it('needs enough of last year, and a month of this year', () => {
    expect(closeness(chat(2025).slice(0, 19), chat(2026), 2)).toBeNull();
    expect(
      closeness(
        chat(2025),
        chat(2026).filter((x) => x.day < '2026-01-20'),
        2,
      ),
    ).toBeNull();
  });

  it('counts more messages, more days and faster replies as closer', () => {
    const c = closeness(chat(2025, { every: 2, gap: 600 }), chat(2026, { gap: 120 }), 2)!;
    const by = Object.fromEntries(c.signals.map((s) => [s.key, s.change]));
    expect(by.messages).toBeCloseTo(1);
    expect(by.days).toBeCloseTo(1);
    expect(by.replies).toBeCloseTo(4); // 10 min → 2 min
    expect(c.score).toBeCloseTo(0.8); // capped at +100% each, who starts stayed even (0)
    expect(verdictOf(c.score)).toBe('closer');
  });

  it('does not count seconds-fast replies getting slightly slower', () => {
    const c = closeness(chat(2025, { gap: 7 }), chat(2026, { gap: 14 }), 2)!;
    expect(c.signals.find((s) => s.key === 'replies')!.change).toBe(0);
  });

  it('counts a one-sided year as drifting apart', () => {
    const c = closeness(chat(2025, { starter: (d) => d % 2 }), chat(2026), 2)!;
    expect(c.signals.find((s) => s.key === 'balance')!.change).toBeCloseTo(-0.9);
    expect(verdictOf(c.score)).toBe('apart');
  });

  it('adds late nights once there are some', () => {
    const c = closeness(chat(2025), chat(2026, { hour: 1 }), 2)!;
    expect(c.signals.find((s) => s.key === 'night')!.after).toBe(400);
  });

  it('counts how many people talk in a group', () => {
    const group = (n: number) => chat(2026).map((x, i) => ({ ...x, who: i % n }));
    const c = closeness(chat(2025), group(4), 4)!;
    expect(c.signals.find((s) => s.key === 'people')).toMatchObject({ before: 2, after: 4, change: 1 });
  });
});

describe('what changed', () => {
  it('shows arrows, and × once it more than doubles', () => {
    expect(arrow(0.32)).toBe('↑ 32%');
    expect(arrow(-0.2)).toBe('↓ 20%');
    expect(arrow(1.5)).toBe('↑ 2.5×');
    expect(arrow(1)).toBe('↑ 2×');
    expect(arrow(399)).toBe('↑ 10×+');
  });

  it('lists the biggest moves first and leaves out flat ones', () => {
    const c = closeness(chat(2025, { every: 2, gap: 600 }), chat(2026, { gap: 120, hour: 1 }), 2)!;
    const rows = changeRows(c);
    expect(rows[0]).toMatchObject({ count: '↑ 10×+', text: 'more late-night yaps' }); // 0 → 400, floored at 10
    expect(rows[1]).toMatchObject({ count: '↑ 5×', text: 'faster replies' });
    expect(rows.map((r) => r.text)).not.toContain('more even effort');
  });

  it('gives each row a before/after pair, longer = closer', () => {
    const c = closeness(chat(2025, { every: 2, gap: 600 }), chat(2026, { gap: 120 }), 2)!;
    const rows = changeRows(c);
    expect(rows.find((r) => r.text === 'more messages')!.spark).toEqual([200, 400]);
    const [then, now] = rows.find((r) => r.text === 'faster replies')!.spark;
    expect(now).toBeGreaterThan(then); // 10 min → 2 min: this year's bar is longer
  });

  it('says what dropped', () => {
    const c = closeness(chat(2026), chat(2025, { every: 2 }), 2)!;
    expect(changeRows(c).map((r) => r.text)).toEqual(['fewer messages', 'fewer days talking']);
  });

  it('never pairs a down arrow with "more" (no "↓ 19% more one-sided")', () => {
    const c = {
      score: -0.2,
      signals: (['messages', 'days', 'replies', 'balance', 'people', 'night'] as const).map((key) => ({
        key,
        before: 1,
        after: 1,
        change: -0.2,
      })),
    };
    for (const r of changeRows(c as Parameters<typeof changeRows>[0], 9)) {
      expect(r.count.startsWith('↓')).toBe(true);
      expect(r.text).not.toMatch(/^(more|faster)\b/);
    }
  });
});
