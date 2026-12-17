// Straight double quotes render as two closing quotes (”ok”) in the slide
// fonts, so story copy uses curly ones.
import { describe, expect, it } from 'vitest';
import { rickAndMorty, smithFamily } from '../src/about/demo-chats';
import { pickGroupSlides } from '../src/engine/group';
import { parseExport, parseGroupExport } from '../src/engine/parse';
import { pickSlides, type Slide } from '../src/engine/stats';

const text = (s: Slide) =>
  [s.kicker, s.title, s.big, s.body, ...(s.bars ?? []).map((b) => b.label), ...(s.lists ?? []).flatMap((l) => l.items.map((r) => r.text))]
    .filter(Boolean)
    .join(' ');

describe('story copy quotes', () => {
  it('never uses straight double quotes', () => {
    for (const mode of ['nice', 'roast'] as const) {
      const duo = pickSlides(parseExport(rickAndMorty(), 2026), mode, 15);
      const group = pickGroupSlides(parseGroupExport(smithFamily(), 2026), mode, 0, 15);
      for (const s of [...duo.pool, ...duo.slides, ...group.pool, ...group.slides]) expect(text(s), s.id).not.toContain('"');
    }
  });
});
