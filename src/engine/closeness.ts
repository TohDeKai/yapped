// "Growing closer" or "growing apart": compares the same dates last year and
// this year on a few signals, and blends them into one closeness score.
// Shared by 1:1 chats and groups.

import type { Msg } from './parse';

const NEW_CONVO_GAP = 6 * 3600;

export type SignalKey = 'messages' | 'days' | 'replies' | 'balance' | 'people' | 'night';

export interface Signal {
  key: SignalKey;
  /** Last year's value (same dates). */
  before: number;
  /** This year's value. */
  after: number;
  /** Positive = closer. now/then - 1 (then/now - 1 for reply time), so +0.3 is "30% more". */
  change: number;
}

export interface Closeness {
  /** Weighted mean of each signal's change, each capped to ±100%. Messages count double. */
  score: number;
  signals: Signal[];
}

/** Below this, last year is too thin to compare against. */
export const MIN_PREV = 20;
/** And this year needs a month of dates to compare. */
export const MIN_DAYS = 30;
/** A score within ±10% reads as "same same". */
export const STEADY = 0.1;
/** Past ±30% it's a big swing: clingy, or friends no more. */
export const STRONG = 0.3;

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const ratio = (now: number, then: number) => now / Math.max(then, 1e-9) - 1;

function replyGaps(msgs: Msg[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < msgs.length; i++) {
    const gap = (msgs[i].ts.getTime() - msgs[i - 1].ts.getTime()) / 1000;
    if (msgs[i].who !== msgs[i - 1].who && gap < NEW_CONVO_GAP) out.push(gap);
  }
  return out;
}

/** 1 when everyone starts as many conversations, down to 0 when one person starts them all. */
function evenness(msgs: Msg[], n: number): { value: number; starts: number } {
  const starts = new Array(n).fill(0);
  let total = 0;
  msgs.forEach((m, i) => {
    const before = msgs[i - 1];
    if (!before || (m.ts.getTime() - before.ts.getTime()) / 1000 >= NEW_CONVO_GAP) {
      starts[m.who]++;
      total++;
    }
  });
  if (n < 2 || total === 0) return { value: 0, starts: total };
  const top = Math.max(...starts) / total;
  return { value: (1 - top) / (1 - 1 / n), starts: total };
}

/** People who said anything worth counting: at least 3 messages and 1% of the chat. */
function talkers(msgs: Msg[], n: number): number {
  const c = new Array(n).fill(0);
  for (const m of msgs) c[m.who]++;
  const min = Math.max(3, msgs.length * 0.01);
  return c.filter((x) => x >= min).length;
}

const lateNight = (msgs: Msg[]) => msgs.filter((m) => m.hour < 5).length;

/**
 * Compare `prev` (last year, same dates) with `now`. `n` is the number of
 * people: 2 compares who starts conversations, more compares how many talk.
 * Null when there isn't enough of last year to compare.
 */
export function closeness(prev: Msg[], now: Msg[], n: number, minPrev = MIN_PREV): Closeness | null {
  if (prev.length < minPrev || now.length === 0) return null;
  const last = now.at(-1)!.day;
  const dayOfYear = (Date.parse(`${last}T00:00:00Z`) - Date.parse(`${last.slice(0, 4)}-01-01T00:00:00Z`)) / 864e5 + 1;
  if (dayOfYear < MIN_DAYS) return null;

  const signals: Signal[] = [];
  const add = (key: SignalKey, then: number, nowV: number, change = ratio(nowV, then)) =>
    signals.push({ key, before: then, after: nowV, change });

  add('messages', prev.length, now.length);
  add('days', new Set(prev.map((m) => m.day)).size, new Set(now.map((m) => m.day)).size);

  const [gThen, gNow] = [replyGaps(prev), replyGaps(now)];
  if (gThen.length >= 5 && gNow.length >= 5) {
    const [then, nowV] = [median(gThen), median(gNow)];
    // Faster replies are closer, and 7 sec → 14 sec isn't a real change.
    add('replies', then, nowV, ratio(Math.max(then, 60), Math.max(nowV, 60)));
  }

  if (n === 2) {
    const [then, nowV] = [evenness(prev, 2), evenness(now, 2)];
    if (then.starts >= 5 && nowV.starts >= 5)
      add('balance', then.value, nowV.value, ratio(Math.max(nowV.value, 0.1), Math.max(then.value, 0.1)));
  } else {
    add('people', talkers(prev, n), talkers(now, n));
  }

  const [nThen, nNow] = [lateNight(prev), lateNight(now)];
  if (Math.max(nThen, nNow) >= 10) add('night', nThen, nNow, ratio(Math.max(nNow, 10), Math.max(nThen, 10)));

  let total = 0;
  let weights = 0;
  for (const s of signals) {
    const w = s.key === 'messages' ? 2 : 1;
    total += w * Math.max(-1, Math.min(1, s.change));
    weights += w;
  }
  return { score: total / weights, signals };
}

export type Verdict = 'closer' | 'steady' | 'apart';
export const verdictOf = (score: number): Verdict => (score >= STEADY ? 'closer' : score <= -STEADY ? 'apart' : 'steady');

/** "↑ 32%", "↓ 20%", "↑ 2.5×" once it more than doubles, "↑ 10×+" past that. */
export function arrow(change: number): string {
  const up = change >= 0;
  if (change >= 9) return '↑ 10×+';
  if (change >= 1) return `↑ ${(change + 1).toFixed(1).replace(/\.0$/, '')}×`;
  return `${up ? '↑' : '↓'} ${Math.abs(Math.round(change * 100))}%`;
}

const PHRASES: Record<SignalKey, [string, string]> = {
  messages: ['more messages', 'fewer messages'],
  days: ['more days talking', 'fewer days talking'],
  replies: ['faster replies', 'slower replies'],
  balance: ['more even effort', 'less even effort'],
  people: ['more people talking', 'fewer people talking'],
  night: ['more late-night yaps', 'fewer late-night yaps'],
};

/** Bar heights for last year and this year, longer = closer (so reply time is flipped). */
function spark(s: Signal): [number, number] {
  const r = (x: number) => Math.round(x * 1000) / 1000;
  if (s.key !== 'replies') return [r(s.before), r(s.after)];
  return [r(1 / Math.max(s.before, 60)), r(1 / Math.max(s.after, 60))];
}

/** One row of the "what changed" list, biggest moves first. A flat signal (under 5%) is left out. */
export function changeRows(c: Closeness, max = 5): { text: string; count: string; spark: [number, number] }[] {
  return c.signals
    .filter((s) => Math.abs(s.change) >= 0.05)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, max)
    .map((s) => ({ count: arrow(s.change), text: PHRASES[s.key][s.change >= 0 ? 0 : 1], spark: spark(s) }));
}
