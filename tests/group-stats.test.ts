import { describe, expect, it } from 'vitest';
import { parseGroupExport, type GroupChat } from '../src/engine/parse';
import { SLIDE_MASCOT } from '../src/engine/mascots';
import { GROUP_CANDIDATES, GROUP_TONE, buildGroupCtx, pickGroupSlides } from '../src/engine/group';
import type { Mode } from '../src/engine/stats';
import { BEN, ME, MEI, THEM, ZED, groupOf, groupYear, msg, service } from './fixtures';

const busy = () => parseGroupExport(groupOf(groupYear()), 2026);
const MODES: Mode[] = ['nice', 'roast', 'mix'];

const pool = (g: GroupChat, mode: Mode = 'nice', me?: number) => {
  const ctx = buildGroupCtx(g, mode, me);
  return new Map(
    GROUP_CANDIDATES.map((c) => c(ctx))
      .filter(Boolean)
      .map((d) => [d!.id, d!]),
  );
};

/** A big public group: `n` members, member i sends n - i messages. */
function crowd(n: number) {
  const out: unknown[] = [];
  for (let i = 0; i < n; i++) {
    const p = { name: `Member ${i}`, id: `u${100 + i}` };
    for (let k = 0; k < n - i; k++) {
      const d = 1 + ((i + k) % 28);
      out.push(
        msg({
          from: p,
          at: `2026-0${1 + (k % 9)}-${String(d).padStart(2, '0')}T${String(8 + (k % 14)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}:00`,
          text: 'HAHA ok',
        }),
      );
    }
  }
  return parseGroupExport(groupOf(out, { type: 'public_supergroup' }), 2026);
}

describe('group decks', () => {
  it('makes a shorter or longer deck when asked, fixed slides still in place', () => {
    for (const variable of [1, 7]) {
      const { slides, pool } = pickGroupSlides(busy(), 'mix', undefined, variable);
      expect(slides).toHaveLength(5 + Math.min(variable, pool.length));
      expect(slides.filter((s) => s.fixed).map((s) => s.id)).toEqual(['g-intro', 'g-yappers', 'clock', 'g-vocab', 'g-finale']);
    }
  });

  it('makes 10 slides with the 5 fixed group slides in place, in every mode', () => {
    for (const m of MODES) {
      const { slides } = pickGroupSlides(busy(), m);
      expect(slides).toHaveLength(10);
      expect(slides.filter((s) => s.fixed).map((s) => s.id)).toEqual(['g-intro', 'g-yappers', 'clock', 'g-vocab', 'g-finale']);
    }
  });

  it('respects the mode', () => {
    for (const s of pickGroupSlides(busy(), 'nice').slides.filter((s) => !s.fixed)) expect(GROUP_TONE[s.id], s.id).not.toBe('roast');
    for (const s of pickGroupSlides(busy(), 'roast').slides.filter((s) => !s.fixed)) expect(GROUP_TONE[s.id], s.id).not.toBe('nice');
  });

  it('gives every story a tone and a mascot', () => {
    for (const id of Object.keys(GROUP_TONE)) expect(SLIDE_MASCOT[id], id).toBeDefined();
    for (const m of MODES) for (const s of pickGroupSlides(busy(), m).pool) expect(GROUP_TONE[s.id], s.id).toBeDefined();
  });

  it('shows everyone on the leaderboard in a small group', () => {
    const yappers = pickGroupSlides(busy(), 'nice').slides[1];
    expect(yappers.bars!.map((b) => b.label)).toEqual(['Kai', 'Sam', 'Mei', 'Ben', 'Zed']);
  });

  it('shows the top 3 only in a big group, and still works with hundreds of members', () => {
    const g = crowd(300);
    expect(g.members).toHaveLength(300);
    for (const m of MODES) {
      const { slides } = pickGroupSlides(g, m);
      for (const s of slides) expect((s.bars ?? []).length).toBeLessThanOrEqual(3);
    }
  });

  it('never quotes messages', () => {
    const raw = [...groupYear(), msg({ from: ME, at: '2026-12-01T10:00:00', text: 'my passport K7654321Z is here?' })];
    for (const m of MODES) {
      const { slides, pool } = pickGroupSlides(parseGroupExport(groupOf(raw), 2026), m);
      expect(JSON.stringify([...slides, ...pool])).not.toContain('K7654321Z');
    }
  });
});

describe('group stories', () => {
  it('finds the lurker', () => {
    expect(pool(busy(), 'roast').get('g-lurker')!.title).toBe('messages from Zed all year');
    expect(pool(busy(), 'roast').get('g-lurker')!.body).toContain('Are you even here?');
    expect(pool(busy(), 'nice').get('g-lurker')!.body).toContain('The quiet one.');
  });

  it('marks you on leaderboards and says where you rank when you pick yourself', () => {
    const g = busy();
    const me = g.members.indexOf('Mei');
    const { slides } = pickGroupSlides(g, 'nice', me);
    expect(slides[1].bars!.find((b) => b.label.startsWith('Mei'))!.label).toBe('Mei (you)');
    expect(slides[1].body).toBe("You're #3 of 5.");
  });

  it('has no rank line when you skip the step', () => {
    expect(pickGroupSlides(busy(), 'nice').slides[1].body).not.toMatch(/^You're/);
  });

  it('counts renames and people leaving', () => {
    const g = parseGroupExport(
      groupOf([
        ...groupYear(),
        service(MEI, '2026-05-02T10:00:00', 'edit_group_title', { title: 'a' }),
        service(MEI, '2026-05-03T10:00:00', 'edit_group_title', { title: 'b' }),
        service(MEI, '2026-05-04T10:00:00', 'edit_group_title', { title: 'c' }),
        service(BEN, '2026-06-01T10:00:00', 'remove_members', { members: ['Ben'] }),
        service(ZED, '2026-06-02T10:00:00', 'remove_members', { members: ['Zed'] }),
      ]),
      2026,
    );
    expect(pool(g, 'roast').get('g-renamed')!.big).toBe('3');
    const c = pool(g, 'roast').get('g-comings')!;
    expect([c.big, c.title]).toEqual(['2', 'people left this year']);
  });

  it('finds the duo who talk to each other most', () => {
    const raw: unknown[] = [...groupYear()];
    for (let d = 1; d <= 28; d++)
      for (let i = 0; i < 30; i++)
        raw.push(
          msg({
            from: i % 2 ? BEN : ZED,
            at: `2026-11-${String(d).padStart(2, '0')}T03:${String(10 + i).padStart(2, '0')}:00`,
            text: 'ya',
          }),
        );
    const duo = pool(parseGroupExport(groupOf(raw), 2026), 'roast').get('g-duo')!;
    expect(duo.title).toMatch(/^(Ben and Zed|Zed and Ben): get a DM$/);
  });

  it('year over year: "RIP" when the group went quiet, and it is always in the deck', () => {
    const g = parseGroupExport(groupOf([...groupYear(2025, 150), ...groupYear(2026, 30)]), 2026);
    // Same dates: 2026 has the first 60 days; 2025 had them too, so compare that window.
    expect(pool(g, 'roast').get('g-yoy')).toBeDefined();
    for (const m of MODES) expect(pickGroupSlides(g, m).slides.map((s) => s.id)).toContain('g-yoy');
  });

  it('year over year tiers', () => {
    const quiet = [...groupYear(2025, 150), ...groupYear(2026, 150).filter((_, i) => i % 5 === 0)];
    const q = (m: 'nice' | 'roast') => pool(parseGroupExport(groupOf(quiet), 2026), m).get('g-yoy')!;
    expect(q('roast').title).toBe('RIP');
    expect(q('nice').title).toBe('Growing apart');
    expect(q('nice').mascot).toBe('ice');
    expect(q('nice').kicker).toBe('2025 vs 2026 · closeness');
    const same = [...groupYear(2025, 150), ...groupYear(2026, 150)];
    expect(pool(parseGroupExport(groupOf(same), 2026), 'nice').get('g-yoy')!.title).toBe('Thriving');
    const busier = [...groupYear(2025, 150).filter((_, i) => i % 3 === 0), ...groupYear(2026, 150)];
    expect(pool(parseGroupExport(groupOf(busier), 2026), 'nice').get('g-yoy')!.title).toBe('Growing closer');
    expect(pool(parseGroupExport(groupOf(busier), 2026), 'nice').get('g-yoy')!.mascot).toBe('magnet');
  });

  it('year over year opens the deck, right after the intro', () => {
    const quiet = [...groupYear(2025, 150), ...groupYear(2026, 150).filter((_, i) => i % 5 === 0)];
    for (const m of MODES) expect(pickGroupSlides(parseGroupExport(groupOf(quiet), 2026), m).slides[1].id).toBe('g-yoy');
  });

  it('who went MIA and the rising star', () => {
    // 2025: Sam talks a lot. 2026: Sam is nearly gone, Zed takes over.
    const y25 = groupYear(2025, 150).map((m: any) => (m.from === 'Zed' ? { ...m, from: THEM.name, from_id: THEM.id } : m));
    const y26 = groupYear(2026, 150).map((m: any) => (m.from === 'Sam' ? { ...m, from: ZED.name, from_id: ZED.id } : m));
    y26.push(msg({ from: THEM, at: '2026-05-01T10:00:00' }));
    const g = parseGroupExport(groupOf([...y25, ...y26]), 2026);
    expect(pool(g, 'roast').get('g-mia')!.title).toBe('Sam went quiet this year');
    expect(pool(g, 'nice').get('g-rising')!.body).toMatch(/^From \d+% of the chat to \d+%\.$/);
  });
});

describe('group pottymouth', () => {
  it('crowns the group potty mouth and censors the favourite word', () => {
    const extra = Array.from({ length: 12 }, (_, i) =>
      msg({ from: BEN, at: `2026-11-${String(i + 1).padStart(2, '0')}T10:00:00`, text: 'knn why so late' }),
    );
    const g = parseGroupExport(groupOf([...groupYear(), ...extra]), 2026);
    const s = pool(g, 'roast').get('g-pottymouth')!;
    expect(s.big).toBe('“k**”');
    expect(s.title).toBe('Ben swore 12 times');
  });
});
