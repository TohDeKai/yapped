// Copy rules for every story: short enough to read in a glance.
import { describe, expect, it } from 'vitest';
import { rickAndMorty, smithFamily } from '../src/about/demo-chats';
import { pickGroupSlides } from '../src/engine/group';
import { parseExport, parseGroupExport } from '../src/engine/parse';
import { CANDIDATES, FIXED_SLIDES, buildCtx, pickSlides, type Mode } from '../src/engine/stats';
import { busyYear, exportOf } from './fixtures';

const MAX_TITLE = 8;
const MAX_BODY = 10;
const wordCount = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

function duoSlides(raw: unknown, mode: Mode) {
  const chat = parseExport(raw, 2026);
  const ctx = buildCtx(chat, mode);
  const all = [...Object.values(FIXED_SLIDES).map((f) => f(ctx)), ...CANDIDATES.map((c) => c(ctx)).filter((d) => d !== null)];
  return [...all, ...pickSlides(chat, mode, 15).slides];
}
function groupSlides(raw: unknown, mode: Mode) {
  const chat = parseGroupExport(raw, 2026);
  return [...pickGroupSlides(chat, mode, 0, 15).pool, ...pickGroupSlides(chat, mode, 0, 15).slides];
}

const decks: [string, () => unknown, 'duo' | 'group'][] = [
  ['Rick and Morty', () => rickAndMorty(), 'duo'],
  ['busy test chat', () => exportOf([...busyYear(2025), ...busyYear(2026)]), 'duo'],
  ['Smith family', () => smithFamily(), 'group'],
];

describe('story copy', () => {
  for (const [name, raw, kind] of decks)
    for (const mode of ['nice', 'roast'] as const)
      it(`${name}, ${mode}: titles up to ${MAX_TITLE} words, bodies up to ${MAX_BODY}`, () => {
        const slides = kind === 'duo' ? duoSlides(raw(), mode) : groupSlides(raw(), mode);
        expect(slides.length).toBeGreaterThan(10);
        const long = slides
          .flatMap((s) => [
            wordCount(s.title) > MAX_TITLE ? `${s.id} title: ${s.title}` : '',
            s.body && wordCount(s.body) > MAX_BODY ? `${s.id} body: ${s.body}` : '',
          ])
          .filter(Boolean);
        expect([...new Set(long)]).toEqual([]);
      });

  it('the big number and the title never say the same number', () => {
    for (const [, raw, kind] of decks)
      for (const mode of ['nice', 'roast'] as const) {
        const slides = kind === 'duo' ? duoSlides(raw(), mode) : groupSlides(raw(), mode);
        for (const s of slides) if (s.big && /\d/.test(s.big)) expect(s.title, s.id).not.toContain(s.big);
      }
  });
});
