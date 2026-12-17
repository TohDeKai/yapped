// Quiet chats: a few hundred messages a year is too little for most stories
// to mean much. They get a "warm-up year" story near the start, only their
// strongest stories, and the Starter Pack as their finale.

import type { Mascot } from './mascots';

/** Fewer messages than this in the year makes a chat quiet. */
export const QUIET_MESSAGES = 500;
/** Weaker stories than this are left out of a quiet chat's deck. */
export const QUIET_MIN_SCORE = 0.4;

/**
 * Few messages and nothing to compare with last year. (A quiet chat that has
 * a last year still gets the year-over-year stories instead.)
 */
export const isQuiet = (ctx: { msgs: unknown[]; closeness?: unknown }) => ctx.msgs.length < QUIET_MESSAGES && !ctx.closeness;

/** The warm-up story. `id` is 'warm-up' for 1-on-1 chats, 'g-warm-up' for groups. */
export function warmUp(id: 'warm-up' | 'g-warm-up', days: number, year: number, roast: boolean) {
  return {
    id,
    group: 'warm-up',
    fixed: false,
    score: 1,
    mascot: 'chick' as Mascot,
    kicker: 'Warm-up year',
    big: `${days} ${days === 1 ? 'day' : 'days'}`,
    title: roast ? 'of yapping. This chat needs a pulse.' : 'of yapping. Just getting started.',
    body: roast ? `Yap more in ${year + 1}. Then we’ll talk.` : `Yap more in ${year + 1}. We’ll have receipts.`,
  };
}

/** The finale's title and line for a quiet chat. */
export function starterPack(year: number, roast: boolean): { title: string; body: string } {
  return roast
    ? { title: 'Diagnosis: Starter Pack', body: `Barely a pulse. Prescription: yap more in ${year + 1}.` }
    : { title: 'The Starter Pack', body: `Cute start. More yap needed in ${year + 1}.` };
}

/** Top-words rows: only words used at least 3 times, else a "still warming up" row. */
export const MIN_WORD_USES = 3;
export function wordRows(top: [string, number][], fmt: (n: number) => string) {
  const items = top.filter(([, n]) => n >= MIN_WORD_USES).map(([text, n]) => ({ text, count: `${fmt(n)}×` }));
  return items.length ? { items } : { items: [{ text: 'still warming up' }], ranked: false };
}
