// Every story Yapped can tell, filled in from the made-up Rick and Morty chats.
// Runs the real stats engine, so new stories appear here without extra work.

import { parseExport, parseGroupExport } from '../engine/parse';
import { pickGroupSlides } from '../engine/group';
import { pickSlides, type Mode, type Slide, type Wrapped } from '../engine/stats';
import { rickAndMorty, smithFamily } from './demo-chats';

export const GALLERY_YEAR = 2026;

export type GalleryKind = 'duo' | 'group';

/** Fixed stories in deck order, then the rest: nice, either, roast. */
const ORDER: Record<string, number> = { nice: 1, both: 2, roast: 3 };

export interface GalleryCard {
  slide: Slide;
  /** Which deck it shows up in: every deck, or nice / roast / either. */
  label: string;
}

const FINALES = new Set(['finale', 'g-finale']);

function labelOf(s: Slide, mode: Mode): string {
  if (FINALES.has(s.id)) return mode === 'roast' ? 'Last slide, roast' : 'Last slide, nice';
  if (s.fixed) return 'In every deck';
  return { nice: 'Nice', roast: 'Roast', both: 'Nice or roast' }[s.tone ?? 'both'];
}

function collect(decks: Wrapped[]): GalleryCard[] {
  const byKey = new Map<string, GalleryCard>();
  const add = (s: Slide, mode: Mode) => {
    // The nice and roast decks end on different finales: show both.
    const key = FINALES.has(s.id) ? `${s.id}-${mode}` : s.id;
    if (!byKey.has(key)) byKey.set(key, { slide: s, label: labelOf(s, mode) });
  };
  for (const d of decks) {
    for (const s of d.slides) if (s.fixed) add(s, d.mode);
    for (const s of d.pool) add(s, d.mode);
  }
  const fixed = decks[0].slides.filter((s) => s.fixed).map((s) => s.id);
  const rank = (c: GalleryCard) => (c.slide.fixed ? 0 : (ORDER[c.slide.tone ?? 'both'] ?? 2));
  return [...byKey.values()].sort((a, b) => {
    if (a.slide.fixed && b.slide.fixed) return fixed.indexOf(a.slide.id) - fixed.indexOf(b.slide.id);
    return rank(a) - rank(b);
  });
}

/**
 * One card per story id. The nice deck goes first, so a story that reads both
 * ways shows its nice copy. A chat with no last year is added only for the
 * stories that need one (like "new this year").
 */
export function gallery(kind: GalleryKind): GalleryCard[] {
  const modes: Mode[] = ['nice', 'roast'];
  if (kind === 'duo') {
    const decks = [true, false].flatMap((lastYear) => {
      const chat = parseExport(rickAndMorty(lastYear), GALLERY_YEAR);
      return modes.map((m) => pickSlides(chat, m));
    });
    return collect(decks);
  }
  const decks = [true, false].flatMap((lastYear) => {
    const chat = parseGroupExport(smithFamily(lastYear), GALLERY_YEAR);
    const morty = chat.members.indexOf('Morty');
    return modes.map((m) => pickGroupSlides(chat, m, morty));
  });
  return collect(decks);
}
