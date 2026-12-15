// Every possible slide lives here. Each candidate computes its stat, writes its
// own (funny) copy, and scores how interesting it is for *this* chat (0..1).
// pickSlides() then keeps the 5 fixed slides and the 5 best variable ones.

import type { Chat, Msg } from './parse';
import {
  DRY_REPLIES,
  SINGLISH,
  STOPWORDS,
  editDistance,
  emojisIn,
  isLaughOnly,
  laughsIn,
  words,
} from './text';

import { MASCOT_THEME, SLIDE_MASCOT, type Mascot, type Theme } from './mascots';
export type { Mascot, Theme };

export interface Bar {
  label: string;
  value: number;
  display: string;
}

export interface Slide {
  id: string;
  group: string; // used to keep the variable picks varied
  fixed: boolean;
  score: number; // 0..1, how interesting this is for this chat
  theme: Theme;
  mascot: Mascot;
  kicker: string; // small line above the headline
  title: string; // the headline
  big?: string; // a giant number or emoji
  body?: string;
  bars?: Bar[];
  chart?: { kind: 'hours' | 'months'; values: number[]; highlight: number };
  lists?: SlideList[];
}

/** One row of a list: a word or label, and its count or value, always on one line. */
export interface ListRow {
  text: string;
  count?: string;
}

export interface SlideList {
  who: string;
  items: ListRow[];
  ranked?: boolean; // numbered (default) or a plain list
  emoji?: ListRow; // top emoji, shown on its own row outside the ranking
}

// ---------- shared numbers, computed once ----------

const HOUR = 3600;
const NEW_CONVO_GAP = 6 * HOUR; // silence that counts as a fresh conversation
const REPLY_WINDOW = 12 * HOUR; // longer than this isn't a "reply", it's a new convo

export interface Ctx {
  chat: Chat;
  A: string;
  B: string;
  name: (who: number) => string;
  msgs: Msg[];
  text: Msg[]; // text messages only
  count: [number, number];
  wordCount: [number, number];
  wordsBy: [Map<string, number>, Map<string, number>];
  emojiBy: [Map<string, number>, Map<string, number>];
  laughs: [string[], string[]];
  replyTimes: [number[], number[]]; // seconds
  starts: [number, number]; // conversations started
  days: Map<string, number>; // messages per day
  hours: number[];
}

const secs = (m: Msg) => m.ts.getTime() / 1000;
const bump = <K>(m: Map<K, number>, k: K, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
const topOf = <K>(m: Map<K, number>, n = 1) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function buildCtx(chat: Chat): Ctx {
  const [A, B] = chat.people;
  const ctx: Ctx = {
    chat,
    A,
    B,
    name: (w) => chat.people[w],
    msgs: chat.msgs,
    text: chat.msgs.filter((m) => m.kind === 'text'),
    count: [0, 0],
    wordCount: [0, 0],
    wordsBy: [new Map(), new Map()],
    emojiBy: [new Map(), new Map()],
    laughs: [[], []],
    replyTimes: [[], []],
    starts: [0, 0],
    days: new Map(),
    hours: new Array(24).fill(0),
  };
  let prev: Msg | undefined;
  for (const m of chat.msgs) {
    ctx.count[m.who]++;
    bump(ctx.days, m.day);
    ctx.hours[m.hour]++;
    const ws = words(m.text);
    ctx.wordCount[m.who] += ws.length;
    for (const w of ws) bump(ctx.wordsBy[m.who], w);
    for (const e of emojisIn(m.text)) bump(ctx.emojiBy[m.who], e);
    ctx.laughs[m.who].push(...laughsIn(m.text));
    if (!prev || secs(m) - secs(prev) >= NEW_CONVO_GAP) ctx.starts[m.who]++;
    else if (prev.who !== m.who && secs(m) - secs(prev) < REPLY_WINDOW)
      ctx.replyTimes[m.who].push(secs(m) - secs(prev));
    prev = m;
  }
  return ctx;
}

// ---------- formatting ----------

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
/** "once", "2 times", "1,200 times". */
export const times = (n: number) => (Math.round(n) === 1 ? 'once' : `${fmt(n)} times`);
const pct = (a: number, total: number) => Math.round((100 * a) / Math.max(total, 1));

export function fmtDuration(s: number): string {
  if (s < 60) return `${Math.round(s)} sec`;
  if (s < HOUR) return `${Math.round(s / 60)} min`;
  if (s < 48 * HOUR) {
    const h = Math.floor(s / HOUR);
    const m = Math.round((s % HOUR) / 60);
    return m ? `${h} h ${m} min` : `${h} h`;
  }
  return `${Math.round(s / (24 * HOUR))} days`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const fmtDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const fmtHour = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

/** 0 when equal, 1 when completely one-sided. */
const imbalance = (a: number, b: number) => Math.abs(a - b) / Math.max(a + b, 1);
/** Grows quickly towards 1; `k` is the value that gives about 0.63. */
const sat = (x: number, k: number) => 1 - Math.exp(-x / k);
const leader = (v: [number, number]) => (v[0] >= v[1] ? 0 : 1);

function duel(ctx: Ctx, v: [number, number], display = (n: number) => fmt(n)): Bar[] {
  return [0, 1].map((w) => ({ label: ctx.name(w), value: v[w], display: display(v[w]) }));
}

function countWhere(ctx: Ctx, pred: (m: Msg) => boolean): [number, number] {
  const c: [number, number] = [0, 0];
  for (const m of ctx.msgs) if (pred(m)) c[m.who]++;
  return c;
}

// ---------- the 5 fixed slides ----------

function intro(ctx: Ctx): Draft {
  const total = ctx.count[0] + ctx.count[1];
  const w = ctx.wordCount[0] + ctx.wordCount[1];
  const novels = w / 90000;
  const size =
    novels >= 1
      ? `That's about ${novels.toFixed(1)} novels of pure yap.`
      : `That's about ${Math.max(1, Math.round(w / 250))} pages of pure yap.`;
  return {
    id: 'intro',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: `${ctx.A} × ${ctx.B} · ${ctx.chat.year} Yapped`,
    big: fmt(total),
    title: 'messages sent this year',
    body: `${fmt(w)} words across ${ctx.days.size} days. ${size}`,
  };
}

function yapper(ctx: Ctx): Draft {
  const total = ctx.count[0] + ctx.count[1];
  const top = leader(ctx.count);
  const share = pct(ctx.count[top], total);
  const wshare = pct(ctx.wordCount[top], ctx.wordCount[0] + ctx.wordCount[1]);
  const title =
    share >= 60
      ? `${ctx.name(top)} is carrying this chat`
      : share >= 53
        ? `${ctx.name(top)} yaps a little more`
        : 'A perfectly balanced yap';
  return {
    id: 'yapper',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: 'Who talks more?',
    title,
    body: `${ctx.name(top)} sent ${share}% of the messages and ${wshare}% of the words.`,
    bars: duel(ctx, ctx.count),
  };
}

function clock(ctx: Ctx): Draft {
  const peak = ctx.hours.indexOf(Math.max(...ctx.hours));
  const [label, quip] =
    peak < 5
      ? ['3am Menaces', 'Nothing good is said after 2am. You said a lot.']
      : peak < 11
        ? ['Early Birds', 'Texting before brushing teeth. Respect.']
        : peak < 17
          ? ['Office Hours Gossips', 'Your bosses would like a word.']
          : peak < 22
            ? ['Prime Time Yappers', 'Dinner, then straight to the group chat of two.']
            : ['Midnight Philosophers', 'Deep talks, bad sleep.'];
  return {
    id: 'clock',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: 'When you two text',
    title: `You're ${label}`,
    body: `Your busiest hour was ${fmtHour(peak)}. ${quip}`,
    chart: { kind: 'hours', values: ctx.hours, highlight: peak },
  };
}

function vocab(ctx: Ctx): Draft {
  const lists = [0, 1].map((w) => {
    const items = topOf(
      new Map([...ctx.wordsBy[w]].filter(([k]) => k.length > 1 && !STOPWORDS.has(k) && !/^\d+$/.test(k))),
      3,
    ).map(([text, n]) => ({ text, count: `${fmt(n)}×` }));
    const [em] = topOf(ctx.emojiBy[w], 1);
    return { who: ctx.name(w), items, ...(em ? { emoji: { text: em[0], count: `${fmt(em[1])}×` } } : {}) };
  });
  return {
    id: 'vocab',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: 'Your top words',
    title: 'Your vocabulary, ranked',
    lists,
  };
}

interface Archetype {
  name: string;
  line: string;
  score: number;
}

function finale(ctx: Ctx, picked: Slide[]): Draft {
  const total = ctx.msgs.length;
  const textTotal = Math.max(ctx.text.length, 1);
  const night = sum(ctx.hours.slice(0, 5)) / total;
  const laughRate = (ctx.laughs[0].length + ctx.laughs[1].length) / textTotal;
  const love = sum(countWhere(ctx, (m) => LOVE.test(m.text))) / textTotal;
  const reply = median([...ctx.replyTimes[0], ...ctx.replyTimes[1]]);
  const stickers = ctx.msgs.filter((m) => m.kind === 'sticker').length / total;
  const logistics = sum(countWhere(ctx, (m) => LOGISTICS.test(m.text))) / textTotal;

  const types: Archetype[] = [
    { name: 'The Midnight Philosophers', line: 'Sleep is a suggestion.', score: night * 4 },
    { name: 'The Comedy Duo', line: 'Half your messages are just laughing. Iconic.', score: laughRate * 2.2 },
    { name: 'The Lovebirds', line: 'Disgustingly cute. Get a room (you probably have one).', score: love * 25 },
    { name: 'The Speedrunners', line: 'Replies so fast it should be illegal.', score: isNaN(reply) ? 0 : sat(90 / reply, 1) },
    { name: 'The Podcast & The Listener', line: 'One talks, one listens. It works.', score: imbalance(...ctx.count) * 2.2 },
    { name: 'The Sticker Gremlins', line: 'Words are optional.', score: stickers * 6 },
    { name: 'The Logistics Department', line: '"Where are you?" "Reaching." Repeat 300 times.', score: logistics * 6 },
  ];
  const best = types.sort((a, b) => b.score - a.score)[0];
  const duo = best.score > 0.3 ? best : { name: 'The Chaotic Neutrals', line: 'Impossible to categorise. Just like your chat.', score: 0 };

  return {
    id: 'finale',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: `${ctx.A} × ${ctx.B} · ${ctx.chat.year}`,
    title: duo.name,
    body: duo.line,
    lists: [
      {
        who: 'Your year',
        ranked: false,
        items: [
          { text: 'messages', count: fmt(total) },
          { text: 'days talking', count: fmt(ctx.days.size) },
          ...picked.filter((s) => !s.fixed && s.big).slice(0, 2).map((s) => ({ text: s.kicker, count: s.big! })),
        ],
      },
    ],
  };
}

// ---------- the variable pool ----------

const LOVE = /\b(?:i\s*)?(?:love|luv|lub)\s*(?:you|u|ya|yu)\b|\bily+\b|\bmiss(?:ing)?\s*(?:you|u|ya)\b|<3|❤|🥰|😘|💕|💖/i;
const SORRY = /\b(?:sorry|sry|soz|sorryy+|paiseh|my bad|apologi[sz]e)\b/i;
const GOODNIGHT = /\b(?:gn|gnight|good\s*night|nite|night\s*night|sleep well|sweet dreams|nightz?)\b|😴|💤/i;
const LOGISTICS = /\b(?:where|wru|when|reach(?:ing|ed)?|reach|meet|otw|omw|booked?|bus|mrt|grab|queue|time|now|alr|leaving|coming|cmg|arrive[d]?)\b/i;

/** A slide before its mascot and colour are assigned. */
type Draft = Omit<Slide, 'theme' | 'mascot'>;
type Candidate = (ctx: Ctx) => Draft | null;

const firstTexter: Candidate = (ctx) => {
  const [a, b] = ctx.starts;
  if (a + b < 5) return null;
  const top = leader(ctx.starts);
  const share = pct(ctx.starts[top], a + b);
  return {
    id: 'first-texter', group: 'effort', fixed: false, score: 0.25 + imbalance(a, b) * 1.2,
    kicker: 'Who texts first?',
    big: `${share}%`,
    title: share >= 60 ? `${ctx.name(top)} always makes the first move` : 'You take turns starting it',
    body: share >= 60
      ? `${ctx.name(top)} opened ${share}% of your conversations. ${ctx.name(1 - top)}, would it kill you?`
      : `${ctx.name(top)} opened ${share}% of your conversations. Healthy. Suspiciously healthy.`,
    bars: duel(ctx, ctx.starts),
  };
};

const doubleTexter: Candidate = (ctx) => {
  const best = [0, 0];
  const bursts: [number[], number[]] = [[], []];
  let run = 1;
  for (let i = 1; i <= ctx.msgs.length; i++) {
    const m = ctx.msgs[i];
    const prev = ctx.msgs[i - 1];
    if (m && m.who === prev.who) run++;
    else {
      bursts[prev.who].push(run);
      best[prev.who] = Math.max(best[prev.who], run);
      run = 1;
    }
  }
  const avg = [0, 1].map((w) => sum(bursts[w]) / Math.max(bursts[w].length, 1)) as [number, number];
  const top = leader([best[0], best[1]]);
  if (best[top] < 4) return null;
  return {
    id: 'double-texter', group: 'style', fixed: false, score: 0.2 + sat(best[top] - 3, 8) * 0.6 + imbalance(avg[0], avg[1]) * 0.6,
    kicker: 'Double text champion',
    big: `${best[top]}`,
    title: `${ctx.name(top)} once sent ${best[top]} messages in a row`,
    body: `On average ${ctx.name(top)} sends ${avg[top].toFixed(1)} texts before letting anyone reply.`,
    bars: duel(ctx, avg, (n) => `${n.toFixed(1)} per turn`),
  };
};

const replySpeed: Candidate = (ctx) => {
  const med = [median(ctx.replyTimes[0]), median(ctx.replyTimes[1])];
  if (ctx.replyTimes[0].length < 5 || ctx.replyTimes[1].length < 5) return null;
  const fast = med[0] <= med[1] ? 0 : 1;
  const slow = 1 - fast;
  const ratio = med[slow] / Math.max(med[fast], 1);
  return {
    id: 'reply-speed', group: 'effort', fixed: false, score: 0.2 + sat(ratio - 1, 3) * 0.8,
    kicker: 'Reply speed',
    big: fmtDuration(med[fast]),
    title: ratio >= 2 ? `${ctx.name(fast)} replies ${ratio.toFixed(1)}× faster` : 'Equally quick on the draw',
    body: `${ctx.name(fast)} usually replies in ${fmtDuration(med[fast])}. ${ctx.name(slow)} takes ${fmtDuration(med[slow])}${ratio >= 2 ? '. Busy, or just playing it cool?' : '.'}`,
    bars: duel(ctx, med as [number, number], fmtDuration),
  };
};

const leftOnRead: Candidate = (ctx) => {
  // The question that waited longest for an answer. Count-only: never quote it.
  let best: { q: Msg; next: Msg; wait: number } | null = null;
  for (let i = 0; i < ctx.msgs.length - 1; i++) {
    const q = ctx.msgs[i];
    const next = ctx.msgs[i + 1];
    if (next.who === q.who || !q.text.trim().endsWith('?')) continue;
    const wait = secs(next) - secs(q);
    if (wait < 7 * 24 * HOUR && (!best || wait > best.wait)) best = { q, next, wait };
  }
  if (!best || best.wait < 2 * HOUR) return null;
  return {
    id: 'left-on-read', group: 'effort', fixed: false,
    score: 0.3 + sat(best.wait / HOUR, 24) * 0.6,
    kicker: 'Left on read',
    big: fmtDuration(best.wait),
    title: `${ctx.name(best.q.who)} asked a question and waited ${fmtDuration(best.wait)} for an answer`,
    body: `${ctx.name(best.next.who)} finally replied on ${fmtDay(best.next.day)}. Lepak much?`,
  };
};

const essayist: Candidate = (ctx) => {
  // The longest message of the year, by word count. Count-only: never quote it.
  let longest: { who: number; n: number } | null = null;
  for (const m of ctx.text) {
    const n = words(m.text).length;
    if (!longest || n > longest.n) longest = { who: m.who, n };
  }
  if (!longest || longest.n < 15) return null;
  const avg = [0, 1].map((w) => ctx.wordCount[w] / Math.max(ctx.count[w], 1)) as [number, number];
  return {
    id: 'essayist', group: 'style', fixed: false,
    score: 0.15 + sat(longest.n, 60) * 0.4 + imbalance(...avg) * 0.6,
    kicker: 'The essay of the year',
    big: `${fmt(longest.n)} words`,
    title: `${ctx.name(longest.who)} sent the longest message of the year`,
    body: 'In a chat app. Ever heard of a voice note?',
    bars: duel(ctx, avg, (n) => `${n.toFixed(1)} words/msg`),
  };
};

const laughMeter: Candidate = (ctx) => {
  const n: [number, number] = [ctx.laughs[0].length, ctx.laughs[1].length];
  if (n[0] + n[1] < 5) return null;
  const all = [0, 1].flatMap((w) => ctx.laughs[w].map((l) => ({ w, l })));
  const longest = all.sort((a, b) => b.l.length - a.l.length)[0];
  const top = leader(n);
  const rate = (n[0] + n[1]) / Math.max(ctx.text.length, 1);
  return {
    id: 'laugh-meter', group: 'humour', fixed: false, score: 0.3 + sat(rate, 0.15) * 0.5 + imbalance(...n) * 0.3,
    kicker: 'The laugh-o-meter',
    big: fmt(n[0] + n[1]),
    title: `${ctx.name(top)} laughed ${times(n[top])}`,
    body: `Longest laugh: ${[...longest.l].length} letters, by ${ctx.name(longest.w)}. ${[...longest.l].length >= 12 ? 'Someone was not okay.' : 'Wah, so restrained.'}`,
    bars: duel(ctx, n),
  };
};

const dryTexter: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => DRY_REPLIES.has(m.text.trim().toLowerCase().replace(/[.!]+$/, '')));
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  const rate = c[top] / Math.max(ctx.count[top], 1);
  return {
    id: 'dry-texter', group: 'humour', fixed: false, score: 0.2 + sat(rate, 0.08) * 0.5 + imbalance(...c) * 0.4,
    kicker: 'Dry texter award',
    big: fmt(c[top]),
    title: `${ctx.name(top)} replied "ok" (or similar) ${times(c[top])}`,
    body: `That's ${pct(c[top], ctx.count[top])}% of everything ${ctx.name(top)} sent. Riveting stuff.`,
    bars: duel(ctx, c),
  };
};

const singlish: Candidate = (ctx) => {
  const by: [Map<string, number>, Map<string, number>] = [new Map(), new Map()];
  for (const m of ctx.text) for (const w of words(m.text)) if (SINGLISH.has(w)) bump(by[m.who], w);
  const c: [number, number] = [sum([...by[0].values()]), sum([...by[1].values()])];
  if (c[0] + c[1] < 8) return null;
  const all = new Map<string, number>();
  for (const w of [0, 1]) for (const [k, v] of by[w]) bump(all, k, v);
  const [fav, favN] = topOf(all, 1)[0];
  const top = leader(c);
  return {
    id: 'singlish', group: 'humour', fixed: false, score: 0.25 + sat((c[0] + c[1]) / Math.max(ctx.text.length, 1), 0.1) * 0.6,
    kicker: 'Singlish meter',
    big: `"${fav}"`,
    title: `You said "${fav}" ${times(favN)}`,
    body: `${ctx.name(top)} is the more Singlish one, with ${fmt(c[top])} lahs, lehs and alrs.`,
    bars: duel(ctx, c),
  };
};

const counter = (
  id: string, group: string, re: RegExp, min: number,
  kicker: string, copy: (ctx: Ctx, c: [number, number], top: number) => [string, string],
): Candidate => (ctx) => {
  const c = countWhere(ctx, (m) => re.test(m.text));
  if (c[0] + c[1] < min) return null;
  const top = leader(c);
  const [title, body] = copy(ctx, c, top);
  return {
    id, group, fixed: false,
    score: 0.25 + sat(c[0] + c[1], min * 6) * 0.4 + imbalance(...c) * 0.4,
    kicker, big: fmt(c[0] + c[1]), title, body, bars: duel(ctx, c),
  };
};

const loveCounter = counter('love', 'affection', LOVE, 4, 'Love counter', (ctx, c, top) => [
  `${fmt(c[0] + c[1])} "love you"s and "miss you"s`,
  imbalance(...c) > 0.25 ? `${ctx.name(top)} says it more. ${ctx.name(1 - top)}, your move.` : 'Evenly matched. Gross. Cute. Gross.',
]);
const sorryCounter = counter('sorry', 'affection', SORRY, 4, 'Apology tracker', (ctx, c, top) => [
  `${ctx.name(top)} said sorry ${times(c[top])}`,
  `${ctx.name(1 - top)} only managed ${fmt(c[1 - top])}. Who's really in the wrong here?`,
]);
const goodnight = counter('goodnight', 'affection', GOODNIGHT, 5, 'Goodnights', (ctx, c, top) => [
  `${fmt(c[0] + c[1])} goodnights`,
  `${ctx.name(top)} tucks this chat in most nights.`,
]);
const logistics = counter('logistics', 'humour', LOGISTICS, 15, 'Logistics department', (ctx, c, top) => [
  `"Where are you?" and friends: ${times(c[0] + c[1])}`,
  `${ctx.name(top)} is the unofficial project manager of this friendship.`,
]);

const streak: Candidate = (ctx) => {
  const days = [...ctx.days.keys()].sort();
  let best = 1, run = 1, end = days[0];
  for (let i = 1; i < days.length; i++) {
    const gap = (Date.parse(days[i]) - Date.parse(days[i - 1])) / 86400000;
    run = gap === 1 ? run + 1 : 1;
    if (run > best) { best = run; end = days[i]; }
  }
  if (best < 3) return null;
  const start = new Date(Date.parse(end) - (best - 1) * 86400000).toISOString().slice(0, 10);
  return {
    id: 'streak', group: 'time', fixed: false, score: 0.2 + sat(best, 20) * 0.7,
    kicker: 'Longest streak',
    big: `${best} days`,
    title: 'in a row without missing a day',
    body: `From ${fmtDay(start)} to ${fmtDay(end)}. Snapchat could never.`,
  };
};

const coldWar: Candidate = (ctx) => {
  let best = { gap: 0, from: '', to: '' };
  for (let i = 1; i < ctx.msgs.length; i++) {
    const gap = secs(ctx.msgs[i]) - secs(ctx.msgs[i - 1]);
    if (gap > best.gap) best = { gap, from: ctx.msgs[i - 1].day, to: ctx.msgs[i].day };
  }
  const days = best.gap / 86400;
  if (days < 3) return null;
  const breaker = ctx.msgs.find((m) => m.day === best.to)!;
  return {
    id: 'cold-war', group: 'time', fixed: false, score: 0.25 + sat(days, 30) * 0.6,
    kicker: 'The great silence',
    big: `${Math.round(days)} days`,
    title: 'of total radio silence',
    body: `From ${fmtDay(best.from)} to ${fmtDay(best.to)}. ${ctx.name(breaker.who)} broke it first.`,
  };
};

const chaosDay: Candidate = (ctx) => {
  const [day, n] = topOf(ctx.days, 1)[0];
  const avg = ctx.msgs.length / ctx.days.size;
  if (n < 20) return null;
  const dayWords = new Map<string, number>();
  for (const m of ctx.msgs) if (m.day === day) for (const w of words(m.text)) if (!STOPWORDS.has(w) && w.length > 2) bump(dayWords, w);
  const clue = topOf(dayWords, 1)[0]?.[0];
  return {
    id: 'chaos-day', group: 'time', fixed: false, score: 0.25 + sat(n / avg - 1, 4) * 0.7,
    kicker: 'Most chaotic day',
    big: fmtDay(day),
    title: `${fmt(n)} messages in one day`,
    body: `That's ${(n / avg).toFixed(1)}× your usual. ${clue ? `Clue: you kept saying "${clue}".` : 'What happened?'}`,
  };
};

const peakMonth: Candidate = (ctx) => {
  const months = new Array(12).fill(0);
  for (const m of ctx.msgs) months[m.month]++;
  const active = months.filter((n) => n > 0).length;
  if (active < 4) return null;
  const peak = months.indexOf(Math.max(...months));
  const avg = sum(months) / active;
  return {
    id: 'peak-month', group: 'time', fixed: false, score: 0.15 + sat(months[peak] / avg - 1, 2) * 0.6,
    kicker: 'Peak month',
    big: MONTHS[peak],
    title: 'was your era',
    body: `${fmt(months[peak])} messages, ${(months[peak] / avg).toFixed(1)}× a normal month.`,
    chart: { kind: 'months', values: months, highlight: peak },
  };
};

const nightOwl: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => m.hour < 5);
  const share = (c[0] + c[1]) / ctx.msgs.length;
  if (c[0] + c[1] < 10) return null;
  const top = leader(c);
  return {
    id: 'night-owl', group: 'time', fixed: false, score: 0.2 + sat(share, 0.1) * 0.7,
    kicker: 'After midnight',
    big: fmt(c[0] + c[1]),
    title: `${fmt(c[0] + c[1])} messages between midnight and 5am`,
    body: `${ctx.name(top)} is the main culprit. Go to sleep.`,
    bars: duel(ctx, c),
  };
};

const weekend: Candidate = (ctx) => {
  const byDay = new Array(7).fill(0);
  for (const m of ctx.msgs) byDay[m.weekday]++;
  const peak = byDay.indexOf(Math.max(...byDay));
  const avg = sum(byDay) / 7;
  if (ctx.msgs.length < 50) return null;
  return {
    id: 'weekday', group: 'time', fixed: false, score: 0.1 + sat(byDay[peak] / avg - 1, 0.8) * 0.5,
    kicker: 'Favourite day',
    big: DAYS[peak],
    title: 'is when you two come alive',
    body: `${pct(byDay[peak], ctx.msgs.length)}% of all your messages land on a ${DAYS[peak]}.`,
  };
};

const calls: Candidate = (ctx) => {
  const cs = ctx.chat.calls;
  if (cs.length < 2) return null;
  const n: [number, number] = [0, 0];
  for (const c of cs) n[c.who]++;
  const total = sum(cs.map((c) => c.duration));
  const pocket = cs.filter((c) => c.duration > 0 && c.duration < 15).length;
  const missed = cs.filter((c) => c.duration === 0).length;
  const top = leader(n);
  const extra = pocket >= 2
    ? `${pocket} calls lasted under 15 seconds. Butt dials or "I'm downstairs"?`
    : missed >= 2 ? `${missed} calls went unanswered.` : '';
  return {
    id: 'calls', group: 'media', fixed: false, score: 0.2 + sat(cs.length, 15) * 0.4 + imbalance(...n) * 0.3 + (pocket >= 2 ? 0.15 : 0),
    kicker: 'Call log',
    big: fmtDuration(total),
    title: `${cs.length} calls, ${fmtDuration(total)} on the phone`,
    body: `${ctx.name(top)} called ${times(n[top])}. ${extra}`.trim(),
    bars: duel(ctx, n),
  };
};

const hearts: Candidate = (ctx) => {
  const given: [number, number] = [0, 0];
  const emo = new Map<string, number>();
  for (const m of ctx.msgs) for (const r of m.reactions) { given[r.by]++; bump(emo, r.emoji); }
  if (given[0] + given[1] < 5) return null;
  const top = leader(given);
  const fav = topOf(emo, 1)[0][0];
  return {
    id: 'reactions', group: 'affection', fixed: false, score: 0.2 + sat(given[0] + given[1], 40) * 0.4 + imbalance(...given) * 0.4,
    kicker: 'Reactions',
    big: fav,
    title: `${ctx.name(top)} reacted ${times(given[top])}`,
    body: `${ctx.name(1 - top)} gave back ${fmt(given[1 - top])}. Favourite reaction: ${fav}.`,
    bars: duel(ctx, given),
  };
};

const perfectionist: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => m.edited);
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  return {
    id: 'perfectionist', group: 'style', fixed: false, score: 0.15 + imbalance(...c) * 0.6 + sat(c[0] + c[1], 50) * 0.2,
    kicker: 'The perfectionist',
    big: fmt(c[top]),
    title: `${ctx.name(top)} edited ${fmt(c[top])} messages`,
    body: `We saw the typos anyway.`,
    bars: duel(ctx, c),
  };
};

const typoKing: Candidate = (ctx) => {
  const fixes: { who: number }[] = [];
  for (let i = 1; i < ctx.msgs.length; i++) {
    const m = ctx.msgs[i];
    const p = ctx.msgs[i - 1];
    if (m.who !== p.who || secs(m) - secs(p) > 30 || m.kind !== 'text') continue;
    const fix = m.text.trim().replace(/^\*+|\*+$/g, '').toLowerCase();
    if (!/^[\p{L}']{2,15}$/u.test(fix)) continue;
    const wrong = words(p.text).find((w) => w !== fix && w.length >= 2 && editDistance(w, fix) <= Math.min(2, fix.length - 1));
    if (wrong) fixes.push({ who: m.who });
  }
  if (fixes.length < 1) return null;
  const c: [number, number] = [0, 0];
  for (const f of fixes) c[f.who]++;
  const top = leader(c);
  return {
    id: 'typo-king', group: 'style', fixed: false, score: 0.25 + sat(fixes.length, 10) * 0.5,
    kicker: 'Typo of the year',
    big: fmt(fixes.length),
    title: `${ctx.name(top)} corrected their own typos ${times(c[top])}`,
    body: `Fast fingers, slow accuracy.`,
  };
};

const media = (
  id: string, kind: Msg['kind'], min: number, kicker: string,
  copy: (ctx: Ctx, c: [number, number], top: number, dur: number, extra: string) => [string, string, string],
): Candidate => (ctx) => {
  const items = ctx.msgs.filter((m) => m.kind === kind);
  if (items.length < min) return null;
  const c: [number, number] = [0, 0];
  const emo = new Map<string, number>();
  for (const m of items) { c[m.who]++; if (m.stickerEmoji) bump(emo, m.stickerEmoji); }
  const dur = sum(items.map((m) => m.duration ?? 0));
  const top = leader(c);
  const [big, title, body] = copy(ctx, c, top, dur, topOf(emo, 1)[0]?.[0] ?? '');
  return {
    id, group: 'media', fixed: false,
    score: 0.2 + sat(items.length / ctx.msgs.length, 0.06) * 0.5 + imbalance(...c) * 0.3,
    kicker, big, title, body, bars: duel(ctx, c),
  };
};

const stickers = media('stickers', 'sticker', 5, 'Sticker personality', (ctx, c, top, _d, fav) => [
  fav || '🃏',
  `${fmt(c[0] + c[1])} stickers sent`,
  `${ctx.name(top)} sent ${fmt(c[top])} of them.${fav ? ` Most used: ${fav}.` : ''} Words are overrated.`,
]);
const voiceNotes = media('voice-notes', 'voice', 3, 'Voice notes', (ctx, c, top, dur) => [
  fmtDuration(dur),
  `${fmtDuration(dur)} of voice notes`,
  `${ctx.name(top)} sent ${fmt(c[top])}. Podcast when?`,
]);
const videoNotes = media('video-notes', 'video_note', 3, 'Video bubbles', (ctx, c, top, dur) => [
  fmt(c[0] + c[1]),
  `${fmt(c[0] + c[1])} video bubbles`,
  `${fmtDuration(dur)} of faces. ${ctx.name(top)} is the main character.`,
]);
const photos = media('photos', 'photo', 10, 'Camera roll', (ctx, c, top) => [
  fmt(c[0] + c[1]),
  `${fmt(c[0] + c[1])} photos shared`,
  `${ctx.name(top)} is the designated photographer.`,
]);

const capsLock: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => {
    const t = m.text.trim();
    return /\p{Lu}{3,}/u.test(t) && t === t.toUpperCase() && /\p{L}/u.test(t) && !isLaughOnly(t);
  });
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  return {
    id: 'caps-lock', group: 'style', fixed: false, score: 0.15 + imbalance(...c) * 0.5 + sat(c[0] + c[1], 40) * 0.3,
    kicker: 'Indoor voice: off',
    big: 'WHY ARE WE YELLING',
    title: `${ctx.name(top)} sent ${fmt(c[top])} messages in ALL CAPS`,
    bars: duel(ctx, c),
  };
};

const questions: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => m.text.includes('?'));
  if (c[0] + c[1] < 10) return null;
  const top = leader(c);
  return {
    id: 'questions', group: 'effort', fixed: false, score: 0.1 + imbalance(...c) * 0.8,
    kicker: 'The interviewer',
    big: `${fmt(c[top])}?`,
    title: `${ctx.name(top)} asked ${fmt(c[top])} questions`,
    body: `${ctx.name(1 - top)} asked ${fmt(c[1 - top])}. One of you is curious, one of you is answering.`,
    bars: duel(ctx, c),
  };
};

const signatureWord: Candidate = (ctx) => {
  // A word one person uses a lot and the other almost never does.
  const sig = [0, 1].map((w) => {
    const mine = ctx.wordsBy[w], theirs = ctx.wordsBy[1 - w];
    let best: [string, number, number] | null = null;
    for (const [k, n] of mine) {
      if (n < 4 || k.length < 2 || STOPWORDS.has(k) || /^\d+$/.test(k)) continue;
      const lift = (n + 1) / ((theirs.get(k) ?? 0) + 1);
      if (!best || lift > best[2]) best = [k, n, lift];
    }
    return best;
  });
  if (!sig[0] || !sig[1]) return null;
  return {
    id: 'signature', group: 'humour', fixed: false, score: 0.2 + sat(Math.min(sig[0][2], sig[1][2]) - 1, 4) * 0.6,
    kicker: 'Signature words',
    title: "Words that are basically your names",
    lists: [0, 1].map((w) => ({ who: ctx.name(w), items: [{ text: sig[w]![0], count: `${fmt(sig[w]![1])}×` }] })),
  };
};

const forwards: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => m.forwarded);
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  return {
    id: 'forwards', group: 'media', fixed: false, score: 0.15 + imbalance(...c) * 0.5 + sat(c[0] + c[1], 30) * 0.3,
    kicker: 'Forward thinking',
    big: fmt(c[0] + c[1]),
    title: `${fmt(c[0] + c[1])} forwarded messages`,
    body: `${ctx.name(top)} forwards everything. Memes, CVs, chain messages, the lot.`,
    bars: duel(ctx, c),
  };
};

const replyThreader: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => m.replyTo != null);
  if (c[0] + c[1] < 10) return null;
  const top = leader(c);
  return {
    id: 'threader', group: 'style', fixed: false, score: 0.1 + imbalance(...c) * 0.6,
    kicker: 'Swipe to reply',
    big: fmt(c[top]),
    title: `${ctx.name(top)} quote-replied ${times(c[top])}`,
    body: `Keeping the chat organised, one swipe at a time.`,
    bars: duel(ctx, c),
  };
};

export const FIXED_SLIDES = { intro, yapper, clock, vocab };

export const CANDIDATES: Candidate[] = [
  firstTexter, doubleTexter, replySpeed, leftOnRead, essayist, laughMeter, dryTexter, singlish,
  loveCounter, sorryCounter, goodnight, logistics, streak, coldWar, chaosDay, peakMonth, nightOwl,
  weekend, calls, hearts, perfectionist, typoKing, stickers, voiceNotes, videoNotes, photos,
  capsLock, questions, signatureWord, forwards, replyThreader,
];

export interface Wrapped {
  slides: Slide[]; // in display order
  pool: Slide[]; // every candidate that had enough data, best first
}

/** 5 fixed slides + the `variable` most interesting others, max 2 per group. */
export function pickSlides(chat: Chat, variable = 5): Wrapped {
  const ctx = buildCtx(chat);
  const pool = CANDIDATES.map((c) => c(ctx))
    .filter((d): d is Draft => d !== null)
    .map((d) => dress(ctx, { ...d, score: Math.min(1, Math.max(0, d.score)) }))
    .sort((a, b) => b.score - a.score);

  const picked: Slide[] = [];
  const perGroup = new Map<string, number>();
  for (const s of pool) {
    if (picked.length >= variable) break;
    if ((perGroup.get(s.group) ?? 0) >= 2) continue;
    picked.push(s);
    bump(perGroup, s.group);
  }
  // Fill up if group limits left gaps.
  for (const s of pool) if (picked.length < variable && !picked.includes(s)) picked.push(s);

  const v = picked;
  const slides = [
    dress(ctx, intro(ctx)),
    dress(ctx, yapper(ctx)),
    ...v.slice(0, 2),
    dress(ctx, clock(ctx)),
    ...v.slice(2, 4),
    dress(ctx, vocab(ctx)),
    ...v.slice(4),
    dress(ctx, finale(ctx, v)),
  ];
  return { slides: spreadThemes(slides), pool };
}

const THEMES: Theme[] = ['mint', 'blue', 'pink', 'kaya', 'chilli', 'purple', 'midnight'];

/** Give a slide its mascot (brand board mapping) and the colour that goes with it. */
function dress(ctx: Ctx, d: Draft): Slide {
  let mascot: Mascot = SLIDE_MASCOT[d.id] ?? 'kopi';
  if (d.id === 'clock') {
    const peak = ctx.hours.indexOf(Math.max(...ctx.hours));
    mascot = peak < 5 || peak >= 22 ? 'owl' : 'kopi';
  }
  return { ...d, mascot, theme: MASCOT_THEME[mascot] };
}

/** Never show two slides of the same colour back to back. */
function spreadThemes(slides: Slide[]): Slide[] {
  return slides.map((s, i, all) => {
    const prev = i > 0 ? all[i - 1].theme : undefined;
    if (s.theme !== prev) return s;
    const next = all[i + 1]?.theme;
    const theme = THEMES.find((t) => t !== prev && t !== next)!;
    all[i] = { ...s, theme };
    return all[i];
  });
}
