// Every possible slide lives here. Each candidate computes its stat, writes its
// own (funny) copy, and scores how interesting it is for *this* chat (0..1).
// pickSlides() then keeps the 5 fixed slides and the 5 best variable ones for
// the chosen mode: nice (Sayang), roast, or a mix of both.

import type { Chat, Msg } from './parse';
import { DRY_REPLIES, SINGLISH, STOPWORDS, emojisIn, isLaughOnly, laughsIn, swearsIn, censor, words, wordRows } from './text';

import { type DayDots, dayDots, orderVersus, spreadLayouts } from './layouts';
import { MASCOT_THEME, SLIDE_MASCOT, type Mascot, type Theme } from './mascots';
import { type Closeness, MIN_PREV, STEADY, STRONG, type Verdict, changeRows, closeness, verdictOf } from './closeness';
import { QUIET_MIN_SCORE, isQuiet, starterPack, warmUp } from './quiet';

export type { Mascot, Theme };

export interface Bar {
  label: string;
  value: number;
  display: string;
}

/** nice = Sayang mode, roast = roast mode, mix = some of each. */
export type Mode = 'nice' | 'roast' | 'mix';
/** Which modes a story fits. "both" stories can carry different copy per mode. */
export type Tone = 'nice' | 'roast' | 'both';

export interface Slide {
  id: string;
  group: string; // used to keep the variable picks varied
  fixed: boolean;
  tone?: Tone; // set on variable stories
  score: number; // 0..1, how interesting this is for this chat
  theme: Theme;
  mascot: Mascot;
  kicker: string; // small line above the headline
  title: string; // the headline
  big?: string; // a giant number or emoji
  /** The one person this story crowns: the finale's receipt names them instead of the number. */
  who?: string;
  body?: string;
  bars?: Bar[];
  /** hours / months: one series, `highlight` marks a bar. trend: this year (`values`) over last year (`prev`), by month. */
  chart?: { kind: 'hours' | 'months' | 'trend'; values: number[]; highlight: number; prev?: number[] };
  lists?: SlideList[];
  /** Which days of the year had messages, for the day-dots layout. */
  days?: DayDots;
}

/** One row of a list: a word or label, and its count or value, always on one line. */
export interface ListRow {
  text: string;
  count?: string;
  /** Last year vs this year, drawn as a tiny pair of bars. */
  spark?: [number, number];
}

export interface SlideList {
  who: string;
  items: ListRow[];
  ranked?: boolean; // numbered (default) or a plain list
  emoji?: ListRow; // top emoji, shown on its own row outside the ranking
}

// ---------- shared numbers, computed once ----------

export const HOUR = 3600;
export const NEW_CONVO_GAP = 6 * HOUR; // silence that counts as a fresh conversation
const REPLY_WINDOW = 12 * HOUR; // longer than this isn't a "reply", it's a new convo

export interface Ctx {
  chat: Chat;
  A: string;
  B: string;
  name: (who: number) => string;
  /** Which copy to write: mix mode uses the roast copy. */
  roast: boolean;
  msgs: Msg[];
  /** Last year's messages, cut at the same day of the year as this year's last message. */
  prev: Msg[];
  prevReplyTimes: [number[], number[]];
  /** 2025 vs 2026 on the same dates, or null without enough of last year. */
  closeness: Closeness | null;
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

export const secs = (m: Msg) => m.ts.getTime() / 1000;
export const bump = <K>(m: Map<K, number>, k: K, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
export const topOf = <K>(m: Map<K, number>, n = 1) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function buildCtx(chat: Chat, mode: Mode = 'nice'): Ctx {
  const [A, B] = chat.people;
  const ctx: Ctx = {
    chat,
    A,
    B,
    name: (w) => chat.people[w],
    roast: mode !== 'nice',
    msgs: chat.msgs,
    prev: sameDates(chat),
    prevReplyTimes: [[], []],
    closeness: null,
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
    else if (prev.who !== m.who && secs(m) - secs(prev) < REPLY_WINDOW) ctx.replyTimes[m.who].push(secs(m) - secs(prev));
    prev = m;
  }
  ctx.prevReplyTimes = replyTimesOf(ctx.prev);
  ctx.closeness = closeness(ctx.prev, ctx.msgs, 2);
  return ctx;
}

/** Last year, up to the same day of the year as this year's last message. */
function sameDates(chat: Chat): Msg[] {
  const last = chat.msgs.at(-1)?.day.slice(5) ?? '12-31';
  return chat.prev.filter((m) => m.day.slice(5) <= last);
}

function replyTimesOf(msgs: Msg[]): [number[], number[]] {
  const out: [number[], number[]] = [[], []];
  for (let i = 1; i < msgs.length; i++) {
    const gap = secs(msgs[i]) - secs(msgs[i - 1]);
    if (msgs[i].who !== msgs[i - 1].who && gap < NEW_CONVO_GAP) out[msgs[i].who].push(gap);
  }
  return out;
}

// ---------- formatting ----------

export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
/** "once", "2 times", "1,200 times". */
export const times = (n: number) => (Math.round(n) === 1 ? 'once' : `${fmt(n)} times`);
export const pct = (a: number, total: number) => Math.round((100 * a) / Math.max(total, 1));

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

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
export const fmtDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
const fmtHour = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;

/** 0 when equal, 1 when completely one-sided. */
export const imbalance = (a: number, b: number) => Math.abs(a - b) / Math.max(a + b, 1);
/** Grows quickly towards 1; `k` is the value that gives about 0.63. */
export const sat = (x: number, k: number) => 1 - Math.exp(-x / k);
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

function pagesOf(words: number): string {
  const pages = Math.max(1, Math.round(words / 250));
  return `About ${pages} ${pages === 1 ? 'page' : 'pages'} of pure yap.`;
}

function intro(ctx: Ctx): Draft {
  const total = ctx.count[0] + ctx.count[1];
  const w = ctx.wordCount[0] + ctx.wordCount[1];
  const novels = w / 90000;
  const size = novels >= 1 ? `About ${novels.toFixed(1)} novels of pure yap.` : pagesOf(w);
  return {
    id: 'intro',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: `${ctx.A} × ${ctx.B} · ${ctx.chat.year} Yapped`,
    big: fmt(total),
    title: 'messages sent this year',
    body: `${fmt(w)} words. ${size}`,
  };
}

function yapper(ctx: Ctx): Draft {
  const total = ctx.count[0] + ctx.count[1];
  const top = leader(ctx.count);
  const share = pct(ctx.count[top], total);
  const wshare = pct(ctx.wordCount[top], ctx.wordCount[0] + ctx.wordCount[1]);
  const title = ctx.roast
    ? share >= 55
      ? `${ctx.name(top)} is carrying this friendship`
      : 'Perfectly balanced. Equally guilty.'
    : share >= 60
      ? `${ctx.name(top)} brings the yap`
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
    body:
      ctx.roast && share >= 55
        ? `${share}% of messages, ${wshare}% of words. ${ctx.name(1 - top)}, contribute.`
        : `${share}% of the messages, ${wshare}% of the words.`,
    bars: duel(ctx, ctx.count),
  };
}

export function clock(ctx: Pick<Ctx, 'hours'>, kicker = 'When you two text'): Draft {
  const peak = ctx.hours.indexOf(Math.max(...ctx.hours));
  const [label, quip] =
    peak < 5
      ? ['3am Menaces', 'Nothing good happens after 2am.']
      : peak < 11
        ? ['Early Birds', 'Texting before brushing teeth. Respect.']
        : peak < 17
          ? ['Office Hours Gossips', 'Your bosses would like a word.']
          : peak < 22
            ? ['Prime Time Yappers', 'Dinner, then straight to the chat.']
            : ['Midnight Philosophers', 'Deep talks, bad sleep.'];
  return {
    id: 'clock',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker,
    title: `You're ${label}`,
    body: `Peak: ${fmtHour(peak)}. ${quip}`,
    chart: { kind: 'hours', values: ctx.hours, highlight: peak },
  };
}

function vocab(ctx: Ctx): Draft {
  const lists = [0, 1].map((w) => {
    const top = topOf(new Map([...ctx.wordsBy[w]].filter(([k]) => k.length > 1 && !STOPWORDS.has(k) && !/^\d+$/.test(k))), 3);
    const [em] = topOf(ctx.emojiBy[w], 1);
    return { who: ctx.name(w), ...wordRows(top, fmt), ...(em ? { emoji: { text: em[0], count: `${fmt(em[1])}×` } } : {}) };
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

function duoFinale(ctx: Ctx, picked: Slide[]): Draft {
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
    { name: 'The Speedrunners', line: 'Replies so fast it should be illegal.', score: Number.isNaN(reply) ? 0 : sat(90 / reply, 1) },
    { name: 'The Podcast & The Listener', line: 'One talks, one listens. It works.', score: imbalance(...ctx.count) * 2.2 },
    { name: 'The Sticker Gremlins', line: 'Words are optional.', score: stickers * 6 },
    { name: 'The Logistics Department', line: '“Where are you?” “Reaching.” Repeat 300 times.', score: logistics * 6 },
  ];
  const best = types.sort((a, b) => b.score - a.score)[0];
  const duo = best.score > 0.3 ? best : { name: 'The Chaotic Neutrals', line: 'Impossible to categorise. Just like your chat.', score: 0 };
  const quiet = isQuiet(ctx) ? starterPack(ctx.chat.year, false) : undefined;

  return {
    id: 'finale',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: `${ctx.A} × ${ctx.B} · ${ctx.chat.year}`,
    title: quiet?.title ?? duo.name,
    body: quiet?.body ?? duo.line,
    lists: [
      {
        who: 'Your year',
        ranked: false,
        items: [
          { text: 'messages', count: fmt(total) },
          { text: 'days talking', count: fmt(ctx.days.size) },
          ...picked
            .filter((s) => !s.fixed && s.big && s.group !== 'warm-up') // its days are already on the receipt
            .slice(0, RECEIPT_PICKS)
            .map((s) => ({ text: s.kicker, count: s.who ?? s.big! })),
        ],
      },
    ],
  };
}

/** Stories whose numbers make it onto the finale's receipt. */
export const RECEIPT_PICKS = 4;

function recap(ctx: Ctx, picked: Slide[]): SlideList {
  return {
    who: 'Your year',
    ranked: false,
    items: [
      { text: 'messages', count: fmt(ctx.msgs.length) },
      { text: 'days talking', count: fmt(ctx.days.size) },
      ...picked
        .filter((s) => !s.fixed && s.big && s.group !== 'warm-up') // its days are already on the receipt
        .slice(0, RECEIPT_PICKS)
        .map((s) => ({ text: s.kicker, count: s.who ?? s.big! })),
    ],
  };
}

/** Roast and mix decks end on a diagnosis built from the chat's worst habits. */
function roastFinale(ctx: Ctx, picked: Slide[]): Draft {
  const total = ctx.msgs.length;
  const textTotal = Math.max(ctx.text.length, 1);
  const dry =
    sum(
      countWhere(ctx, (m) =>
        DRY_REPLIES.has(
          m.text
            .trim()
            .toLowerCase()
            .replace(/[.!]+$/, ''),
        ),
      ),
    ) / textTotal;
  const reply = median([...ctx.replyTimes[0], ...ctx.replyTimes[1]]);
  const night = sum(ctx.hours.slice(0, 5)) / total;
  const perDay = total / Math.max(ctx.days.size, 1);
  const logistics = sum(countWhere(ctx, (m) => LOGISTICS.test(m.text))) / textTotal;
  let silence = 0;
  for (let i = 1; i < ctx.msgs.length; i++) silence = Math.max(silence, secs(ctx.msgs[i]) - secs(ctx.msgs[i - 1]));
  const drop = ctx.prev.length >= 20 ? Math.max(0, 1 - total / ctx.prev.length) : 0;

  const types: Archetype[] = [
    {
      name: 'Situationship',
      line: 'One of you is more invested. Prescription: text first.',
      score: (imbalance(...ctx.starts) + imbalance(...ctx.count)) * 1.5,
    },
    {
      name: 'Dry spell',
      line: 'So many “ok”s. Prescription: use more than two letters.',
      score: dry * 8 + (Number.isNaN(reply) ? 0 : sat(reply / HOUR, 2) * 0.5),
    },
    {
      name: 'Ghosting arc',
      line: `${drop > 0 ? 'Long silences, fading numbers' : 'Long silences, then acting like nothing happened'}. Prescription: reply faster.`,
      score: sat(silence / 86400, 30) * 0.8 + drop * 1.5,
    },
    { name: 'Codependent', line: 'Texting at 3am, every night. Prescription: sleep. Separately.', score: night * 5 },
    { name: 'Chronically online', line: `${fmt(perDay)} messages a day. Prescription: log off and touch grass.`, score: sat(perDay, 150) },
    {
      name: 'Glorified calendar',
      line: 'All “where are you”. Prescription: talk about anything else.',
      score: logistics * 5,
    },
  ];
  const best = types.sort((a, b) => b.score - a.score)[0];
  const dx =
    best.score > 0.3
      ? best
      : { name: 'Annoyingly healthy', line: 'We looked hard. Nothing to roast. Prescription: none, sadly.', score: 0 };
  const quiet = isQuiet(ctx) ? starterPack(ctx.chat.year, true) : undefined;
  return {
    id: 'finale',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: `${ctx.A} × ${ctx.B} · ${ctx.chat.year}`,
    title: quiet?.title ?? `Diagnosis: ${dx.name}`,
    body: quiet?.body ?? dx.line,
    lists: [recap(ctx, picked)],
  };
}

// ---------- the variable pool ----------

export const LOVE = /\b(?:i\s*)?(?:love|luv|lub)\s*(?:you|u|ya|yu)\b|\bily+\b|\bmiss(?:ing)?\s*(?:you|u|ya)\b|<3|❤|🥰|😘|💕|💖/i;
const SORRY = /\b(?:sorry|sry|soz|sorryy+|paiseh|my bad|apologi[sz]e)\b/i;
export const GOODNIGHT = /\b(?:gn|gnight|good\s*night|nite|night\s*night|sleep well|sweet dreams|nightz?)\b|😴|💤/i;
export const LOGISTICS =
  /\b(?:where|wru|when|reach(?:ing|ed)?|reach|meet|otw|omw|booked?|bus|mrt|grab|queue|time|now|alr|leaving|coming|cmg|arrive[d]?)\b/i;

/** A slide before its mascot and colour are assigned. */
export type Draft = Omit<Slide, 'theme' | 'mascot' | 'tone'> & { mascot?: Mascot };
type Candidate = (ctx: Ctx) => Draft | null;

const firstTexter: Candidate = (ctx) => {
  const [a, b] = ctx.starts;
  if (a + b < 5) return null;
  const top = leader(ctx.starts);
  const share = pct(ctx.starts[top], a + b);
  return {
    id: 'first-texter',
    who: share >= 60 ? ctx.name(top) : undefined,
    group: 'effort',
    fixed: false,
    score: 0.25 + imbalance(a, b) * 1.2,
    kicker: 'Who texts first?',
    big: `${share}%`,
    title: share >= 60 ? `${ctx.name(top)} always reaches out first` : 'You take turns starting it',
    body: share >= 60 ? 'Someone is always thinking of you.' : 'Healthy. Suspiciously healthy.',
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
    id: 'double-texter',
    who: ctx.name(top),
    group: 'style',
    fixed: false,
    score: 0.2 + sat(best[top] - 3, 8) * 0.6 + imbalance(avg[0], avg[1]) * 0.6,
    kicker: 'Double text champion',
    big: `${best[top]}`,
    title: `messages in a row from ${ctx.name(top)}`,
    body: ctx.roast ? 'Let them reply lah.' : 'Had a lot to say, okay?',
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
    id: 'reply-speed',
    who: ratio >= 2 ? ctx.name(fast) : undefined,
    group: 'effort',
    fixed: false,
    score: 0.2 + sat(ratio - 1, 3) * 0.8,
    kicker: 'Reply speed',
    big: fmtDuration(med[fast]),
    title: ratio >= 2 ? `${ctx.name(fast)} replies ${ratio.toFixed(1)}× faster` : 'Equally quick on the draw',
    body: `${ctx.name(slow)} takes ${fmtDuration(med[slow])}.${ratio >= 2 && ctx.roast ? ' Busy, or playing it cool?' : ''}`,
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
    id: 'left-on-read',
    who: ctx.name(best.q.who),
    group: 'effort',
    fixed: false,
    score: 0.3 + sat(best.wait / HOUR, 24) * 0.6,
    kicker: 'Left on read',
    big: fmtDuration(best.wait),
    title: `${ctx.name(best.q.who)}'s question waited this long for a reply`,
    body: `${ctx.name(best.next.who)} finally answered on ${fmtDay(best.next.day)}. Lepak much?`,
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
    id: 'essayist',
    who: ctx.name(longest.who),
    group: 'style',
    fixed: false,
    score: 0.15 + sat(longest.n, 60) * 0.4 + imbalance(...avg) * 0.6,
    kicker: 'Essay of the year',
    big: `${fmt(longest.n)} words`,
    title: `${ctx.name(longest.who)} sent the longest message of the year`,
    body: ctx.roast ? 'In a chat app. Ever heard of a voice note?' : 'Some things deserve more than “ok”.',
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
    id: 'laugh-meter',
    who: ctx.name(top),
    group: 'humour',
    fixed: false,
    score: 0.3 + sat(rate, 0.15) * 0.5 + imbalance(...n) * 0.3,
    kicker: 'The laugh-o-meter',
    big: fmt(n[top]),
    title: `times ${ctx.name(top)} laughed this year`,
    body: `Longest laugh: ${[...longest.l].length} letters, by ${ctx.name(longest.w)}. ${[...longest.l].length >= 12 ? 'Someone was not okay.' : 'Wah, so restrained.'}`,
    bars: duel(ctx, n),
  };
};

const dryTexter: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) =>
    DRY_REPLIES.has(
      m.text
        .trim()
        .toLowerCase()
        .replace(/[.!]+$/, ''),
    ),
  );
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  const rate = c[top] / Math.max(ctx.count[top], 1);
  return {
    id: 'dry-texter',
    who: ctx.name(top),
    group: 'humour',
    fixed: false,
    score: 0.2 + sat(rate, 0.08) * 0.5 + imbalance(...c) * 0.4,
    kicker: 'Dry texter award',
    big: fmt(c[top]),
    title: `times ${ctx.name(top)} just said “ok”`,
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
    id: 'singlish',
    group: 'humour',
    fixed: false,
    score: 0.25 + sat((c[0] + c[1]) / Math.max(ctx.text.length, 1), 0.1) * 0.6,
    kicker: 'Singlish meter',
    big: `“${fav}”`,
    title: `You said “${fav}” ${times(favN)}`,
    body: `${ctx.name(top)} out-lah'd ${ctx.name(1 - top)}.`,
    bars: duel(ctx, c),
  };
};

const pottymouth: Candidate = (ctx) => {
  const c: [number, number] = [0, 0];
  const fav = new Map<string, number>();
  for (const m of ctx.text)
    for (const w of swearsIn(m.text)) {
      c[m.who]++;
      bump(fav, w);
    }
  if (c[0] + c[1] < 5) return null;
  const [word, favN] = topOf(fav, 1)[0];
  const top = leader(c);
  return {
    id: 'pottymouth',
    who: ctx.name(top),
    group: 'humour',
    fixed: false,
    score: 0.25 + sat(c[0] + c[1], 60) * 0.4 + imbalance(...c) * 0.3,
    kicker: 'Pottymouth',
    big: `“${censor(word)}”`,
    title: `${ctx.name(top)} swore ${times(c[top])}`,
    body: `“${censor(word)}” alone: ${times(favN)}. ` + (ctx.roast ? 'Your mothers would be proud.' : 'Colourful, lah.'),
    bars: duel(ctx, c),
  };
};

const counter =
  (
    id: string,
    group: string,
    re: RegExp,
    min: number,
    kicker: string,
    copy: (ctx: Ctx, c: [number, number], top: number) => [string, string],
    big: 'total' | 'top' = 'total',
  ): Candidate =>
  (ctx) => {
    const c = countWhere(ctx, (m) => re.test(m.text));
    if (c[0] + c[1] < min) return null;
    const top = leader(c);
    const [title, body] = copy(ctx, c, top);
    return {
      id,
      group,
      fixed: false,
      score: 0.25 + sat(c[0] + c[1], min * 6) * 0.4 + imbalance(...c) * 0.4,
      kicker,
      big: fmt(big === 'top' ? c[top] : c[0] + c[1]),
      who: big === 'top' ? ctx.name(top) : undefined,
      title,
      body,
      bars: duel(ctx, c),
    };
  };

const loveCounter = counter('love', 'affection', LOVE, 4, 'Love counter', (ctx, c, top) => [
  '“love you”s and “miss you”s',
  imbalance(...c) > 0.25 ? `${ctx.name(top)} says it more. ${ctx.name(1 - top)}, your move.` : 'Evenly matched. Gross. Cute. Gross.',
]);
const sorryCounter = counter(
  'sorry',
  'affection',
  SORRY,
  4,
  'Apology tracker',
  (ctx, c, top) => [`times ${ctx.name(top)} said sorry`, `${ctx.name(1 - top)}: ${fmt(c[1 - top])}. Who's really in the wrong?`],
  'top',
);
/** Most nights in a row with a goodnight from either of you. */
function goodnightStreak(ctx: Ctx): number {
  const nights = [...new Set(ctx.msgs.filter((m) => GOODNIGHT.test(m.text)).map((m) => m.day))].sort();
  let best = nights.length ? 1 : 0,
    run = 1;
  for (let i = 1; i < nights.length; i++) {
    run = (Date.parse(nights[i]) - Date.parse(nights[i - 1])) / 86400000 === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return best;
}
const goodnight = counter('goodnight', 'affection', GOODNIGHT, 5, 'Goodnights', (ctx, c, top) => {
  const run = goodnightStreak(ctx);
  return [
    imbalance(...c) > 0.2 ? `goodnights, mostly from ${ctx.name(top)}` : 'goodnights, sent both ways',
    run >= 7 ? `Once ${run} nights in a row. Adorable.` : `${ctx.name(1 - top)}, say it back sometimes.`,
  ];
});
const logistics = counter('logistics', 'humour', LOGISTICS, 15, 'Logistics department', (ctx, _c, top) => [
  '“where are you”s and “otw”s',
  ctx.roast ? `${ctx.name(top)} only texts when they need something.` : `${ctx.name(top)} is this friendship's project manager.`,
]);

const streak: Candidate = (ctx) => {
  const days = [...ctx.days.keys()].sort();
  let best = 1,
    run = 1,
    end = days[0];
  for (let i = 1; i < days.length; i++) {
    const gap = (Date.parse(days[i]) - Date.parse(days[i - 1])) / 86400000;
    run = gap === 1 ? run + 1 : 1;
    if (run > best) {
      best = run;
      end = days[i];
    }
  }
  if (best < 3) return null;
  const start = new Date(Date.parse(end) - (best - 1) * 86400000).toISOString().slice(0, 10);
  return {
    id: 'streak',
    group: 'time',
    fixed: false,
    score: 0.2 + sat(best, 20) * 0.7,
    kicker: 'Longest streak',
    big: `${best} days`,
    title: 'in a row without missing a day',
    body: `From ${fmtDay(start)} to ${fmtDay(end)}. Snapchat could never.`,
    days: dayDots(ctx.days.keys(), ctx.chat.year, [start, end]),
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
    id: 'cold-war',
    group: 'time',
    fixed: false,
    score: 0.25 + sat(days, 30) * 0.6,
    kicker: 'The great silence',
    big: `${Math.round(days)} days`,
    title: 'of total radio silence',
    body: `From ${fmtDay(best.from)} to ${fmtDay(best.to)}. ${ctx.name(breaker.who)} broke it first.`,
    days: dayDots(ctx.days.keys(), ctx.chat.year, undefined, silentDays(best.from, best.to)),
  };
};

/** The days strictly between two message days: the silence itself. */
export function silentDays(from: string, to: string): [string, string] {
  const day = (t: number) => new Date(t).toISOString().slice(0, 10);
  return [day(Date.parse(from) + 86400000), day(Date.parse(to) - 86400000)];
}

const chaosDay: Candidate = (ctx) => {
  const [day, n] = topOf(ctx.days, 1)[0];
  const avg = ctx.msgs.length / ctx.days.size;
  if (n < 20) return null;
  const dayWords = new Map<string, number>();
  for (const m of ctx.msgs) if (m.day === day) for (const w of words(m.text)) if (!STOPWORDS.has(w) && w.length > 2) bump(dayWords, w);
  const clue = topOf(dayWords, 1)[0]?.[0];
  return {
    id: 'chaos-day',
    group: 'time',
    fixed: false,
    score: 0.25 + sat(n / avg - 1, 4) * 0.7,
    kicker: 'Most chaotic day',
    big: fmtDay(day),
    title: `${fmt(n)} messages in one day`,
    body: `That's ${(n / avg).toFixed(1)}× your usual. ${clue ? `Clue: you kept saying “${clue}”.` : 'What happened?'}`,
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
    id: 'peak-month',
    group: 'time',
    fixed: false,
    score: 0.15 + sat(months[peak] / avg - 1, 2) * 0.6,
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
    id: 'night-owl',
    group: 'time',
    fixed: false,
    score: 0.2 + sat(share, 0.1) * 0.7,
    kicker: 'After midnight',
    big: fmt(c[0] + c[1]),
    title: 'messages between midnight and 5am',
    body: `${ctx.name(top)} is the main culprit. Go to sleep.`,
    bars: duel(ctx, c),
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
  const extra = pocket >= 2 ? `${pocket} lasted under 15 seconds. Butt dials?` : missed >= 2 ? `${missed} went unanswered.` : '';
  return {
    id: 'calls',
    group: 'media',
    fixed: false,
    score: 0.2 + sat(cs.length, 15) * 0.4 + imbalance(...n) * 0.3 + (pocket >= 2 ? 0.15 : 0),
    kicker: 'Call log',
    big: fmtDuration(total),
    title: `on the phone, over ${cs.length} calls`,
    body: extra || `${ctx.name(top)} called ${times(n[top])}.`,
    bars: duel(ctx, n),
  };
};

const hearts: Candidate = (ctx) => {
  const given: [number, number] = [0, 0];
  const emo = new Map<string, number>();
  for (const m of ctx.msgs)
    for (const r of m.reactions) {
      given[r.by]++;
      bump(emo, r.emoji);
    }
  if (given[0] + given[1] < 5) return null;
  const top = leader(given);
  const fav = topOf(emo, 1)[0][0];
  return {
    id: 'reactions',
    group: 'affection',
    fixed: false,
    score: 0.2 + sat(given[0] + given[1], 40) * 0.4 + imbalance(...given) * 0.4,
    kicker: 'Reactions',
    big: fav,
    title: `${ctx.name(top)} reacted ${times(given[top])}`,
    body: `${ctx.name(1 - top)} gave back ${fmt(given[1 - top])}.`,
    bars: duel(ctx, given),
  };
};

const perfectionist: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => m.edited);
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  return {
    id: 'perfectionist',
    who: ctx.name(top),
    group: 'style',
    fixed: false,
    score: 0.15 + imbalance(...c) * 0.6 + sat(c[0] + c[1], 50) * 0.2,
    kicker: 'The perfectionist',
    big: fmt(c[top]),
    title: `messages ${ctx.name(top)} fixed after sending`,
    body: `We saw the typos anyway.`,
    bars: duel(ctx, c),
  };
};

const media =
  (
    id: string,
    kind: Msg['kind'],
    min: number,
    kicker: string,
    copy: (ctx: Ctx, c: [number, number], top: number, dur: number, extra: string) => [string, string, string],
  ): Candidate =>
  (ctx) => {
    const items = ctx.msgs.filter((m) => m.kind === kind);
    if (items.length < min) return null;
    const c: [number, number] = [0, 0];
    const emo = new Map<string, number>();
    for (const m of items) {
      c[m.who]++;
      if (m.stickerEmoji) bump(emo, m.stickerEmoji);
    }
    const dur = sum(items.map((m) => m.duration ?? 0));
    const top = leader(c);
    const [big, title, body] = copy(ctx, c, top, dur, topOf(emo, 1)[0]?.[0] ?? '');
    return {
      id,
      group: 'media',
      fixed: false,
      score: 0.2 + sat(items.length / ctx.msgs.length, 0.06) * 0.5 + imbalance(...c) * 0.3,
      kicker,
      big,
      title,
      body,
      bars: duel(ctx, c),
    };
  };

const stickers = media('stickers', 'sticker', 5, 'Sticker personality', (ctx, c, top, _d, fav) => [
  fav || '🃏',
  `${fmt(c[0] + c[1])} stickers sent`,
  `${ctx.name(top)} sent ${fmt(c[top])}. Words are overrated.`,
]);
const voiceNotes = media('voice-notes', 'voice', 3, 'Voice notes', (ctx, c, top, dur) => [
  // WhatsApp exports and some Telegram ones don't say how long a voice note is.
  dur > 0 ? fmtDuration(dur) : fmt(c[0] + c[1]),
  dur > 0 ? 'of voice notes' : 'voice notes sent',
  `${ctx.name(top)} sent ${fmt(c[top])}. Podcast when?`,
]);
const photos = media('photos', 'photo', 10, 'Camera roll', (ctx, c, top) => [
  fmt(c[0] + c[1]),
  'photos shared',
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
    id: 'caps-lock',
    who: ctx.name(top),
    group: 'style',
    fixed: false,
    score: 0.15 + imbalance(...c) * 0.5 + sat(c[0] + c[1], 40) * 0.3,
    kicker: 'Indoor voice: off',
    big: 'WHY ARE WE YELLING',
    title: `${ctx.name(top)} sent ${fmt(c[top])} messages in ALL CAPS`,
    bars: duel(ctx, c),
  };
};

// ---------- year over year ----------

const YOY_TIERS: { min: number; nice: string; roast: string; mascot: Mascot }[] = [
  { min: STRONG, nice: 'Growing closer', roast: 'Clingy much?', mascot: 'magnet' },
  { min: STEADY, nice: 'Growing closer', roast: 'Okay, besties', mascot: 'magnet' },
  { min: -STEADY + 1e-9, nice: 'Same same, still solid', roast: 'Still here. Somehow.', mascot: 'yappy' },
  { min: -STRONG + 1e-9, nice: 'Growing apart, a little', roast: 'Getting chilly…', mascot: 'ice' },
  { min: -Infinity, nice: 'Growing apart', roast: 'FRIENDS NO MORE?!', mascot: 'ice' },
];

const signed = (x: number) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}%`;

/** Closeness, 2025 vs 2026: leads the deck as slide 2 when there is a year to compare. */
const yoy: Candidate = (ctx) => {
  const year = ctx.chat.year;
  const now = ctx.msgs.length;
  const c = ctx.closeness;
  if (!c) {
    if (ctx.prev.length >= MIN_PREV || !ctx.chat.firstDay.startsWith(String(year))) return null;
    return {
      id: 'yoy',
      group: 'yoy',
      fixed: false,
      score: 1,
      mascot: 'calendar',
      kicker: `Since ${fmtDay(ctx.chat.firstDay)}`,
      big: 'NEW',
      title: 'New friend unlocked',
      body: ctx.roast
        ? `${fmt(now)} messages in year one. Honeymoon phase.`
        : `${fmt(now)} messages in your first year together. Great start.`,
    };
  }
  const tier = YOY_TIERS.find((t) => c.score >= t.min)!;
  const before = ctx.prev.length;
  return {
    id: 'yoy',
    group: 'yoy',
    fixed: false,
    score: 1,
    mascot: tier.mascot,
    kicker: `${year - 1} vs ${year} · closeness`,
    big: signed(c.score),
    title: ctx.roast ? tier.roast : tier.nice,
    body: `${fmt(now)} messages vs ${fmt(before)} by this day in ${year - 1}.`,
    chart: trendChart(ctx.prev, ctx.msgs),
  };
};

/**
 * Messages a day, month by month, last year vs this year, January to this
 * year's last month. Per day, so the unfinished last month isn't a fake drop.
 */
export function trendChart(prev: Msg[], now: Msg[]): NonNullable<Slide['chart']> {
  const lastDay = now.at(-1)?.day ?? `${new Date().getFullYear()}-12-31`;
  const months = Number(lastDay.slice(5, 7));
  const year = Number(lastDay.slice(0, 4));
  const days = Array.from({ length: months }, (_, m) =>
    m === months - 1 ? Number(lastDay.slice(8, 10)) : new Date(Date.UTC(year, m + 1, 0)).getUTCDate(),
  );
  const perDay = (msgs: Msg[]) => {
    const c = new Array(months).fill(0);
    for (const m of msgs) if (m.month < months) c[m.month]++;
    return c.map((x, m) => Math.round((10 * x) / days[m]) / 10);
  };
  return { kind: 'trend', values: perDay(now), prev: perDay(prev), highlight: -1 };
}

const CHANGE_TITLES: Record<Verdict, [string, string]> = {
  closer: ['Here’s the proof', 'The receipts'],
  steady: ['Some up, some down', 'Swings and roundabouts'],
  apart: ['Where it slipped', 'The evidence'],
};

/** The breakdown behind the closeness score, right after it. */
const whatChanged: Candidate = (ctx) => {
  const c = ctx.closeness;
  if (!c) return null;
  const rows = changeRows(c);
  if (rows.length < 3) return null;
  const v = verdictOf(c.score);
  const year = ctx.chat.year;
  return {
    id: 'what-changed',
    group: 'yoy',
    fixed: false,
    score: 1,
    mascot: c.score >= 0 ? 'stonks' : 'crash',
    kicker: `What changed since ${year - 1}`,
    title: CHANGE_TITLES[v][ctx.roast ? 1 : 0],
    lists: [{ who: `${year - 1} → ${year}, same dates`, ranked: false, items: rows }],
  };
};

const replyThenNow: Candidate = (ctx) => {
  let best: { w: number; then: number; now: number } | null = null;
  for (const w of [0, 1]) {
    if (ctx.prevReplyTimes[w].length < 5 || ctx.replyTimes[w].length < 5) continue;
    const then = median(ctx.prevReplyTimes[w]);
    const now = median(ctx.replyTimes[w]);
    if (!best || now / Math.max(then, 1) > best.now / Math.max(best.then, 1)) best = { w, then, now };
  }
  if (!best) return null;
  const ratio = best.now / Math.max(best.then, 1);
  if (ratio < 1.5 || best.now < 120) return null; // 7 sec → 14 sec isn't worth a roast
  const year = ctx.chat.year;
  return {
    id: 'reply-then-now',
    who: ctx.name(best.w),
    group: 'yoy',
    fixed: false,
    score: 0.3 + sat(ratio - 1, 3) * 0.6,
    kicker: 'Reply speed, then vs now',
    big: fmtDuration(best.now),
    title: `${ctx.name(best.w)} got ${ratio >= 3 ? Math.round(ratio) : ratio.toFixed(1)}× slower at replying`,
    body: 'Busy, or over it?',
    bars: [
      { label: String(year - 1), value: best.then, display: fmtDuration(best.then) },
      { label: String(year), value: best.now, display: fmtDuration(best.now) },
    ],
  };
};

const whoDrifted: Candidate = (ctx) => {
  if (ctx.prev.length < 20) return null;
  const then = pct(ctx.prev.filter((m) => m.who === 0).length, ctx.prev.length);
  const now = pct(ctx.count[0], ctx.msgs.length);
  const w = now < then ? 0 : 1;
  const [a, b] = w === 0 ? [then, now] : [100 - then, 100 - now];
  if (a - b < 8) return null;
  const year = ctx.chat.year;
  return {
    id: 'who-drifted',
    who: ctx.name(w),
    group: 'yoy',
    fixed: false,
    score: 0.3 + sat(a - b, 20) * 0.6,
    kicker: 'Who drifted',
    big: `${a}% → ${b}%`,
    title: `${ctx.name(w)} is quiet quitting this chat`,
    bars: [
      { label: String(year - 1), value: a, display: `${a}%` },
      { label: String(year), value: b, display: `${b}%` },
    ],
  };
};

// ---------- more nice stories ----------

const dayOne: Candidate = (ctx) => {
  const first = ctx.chat.firstDay;
  const last = ctx.msgs.at(-1)!.day;
  const days = Math.round((Date.parse(last) - Date.parse(first)) / 86400000);
  if (days < 365) return null;
  return {
    id: 'day-one',
    group: 'time',
    fixed: false,
    score: 0.3 + sat(days / 365, 4) * 0.5,
    kicker: 'Day one',
    big: `${fmt(days)} days`,
    title: 'of yapping, and counting',
    body: `Your first message here was on ${fmtDay(first)} ${first.slice(0, 4)}.`,
  };
};

// ---------- more roast stories ----------

const simp: Candidate = (ctx) => {
  const starts = ctx.starts[0] + ctx.starts[1];
  if (starts < 5 || ctx.replyTimes[0].length < 5 || ctx.replyTimes[1].length < 5) return null;
  const runs: [number, number] = [0, 0];
  const turns: [number, number] = [0, 0];
  for (let i = 0; i < ctx.msgs.length; i++) {
    runs[ctx.msgs[i].who]++;
    if (i === ctx.msgs.length - 1 || ctx.msgs[i + 1].who !== ctx.msgs[i].who) turns[ctx.msgs[i].who]++;
  }
  const avgRun = [0, 1].map((w) => runs[w] / Math.max(turns[w], 1));
  const speed = [0, 1].map((w) => 1 / Math.max(median(ctx.replyTimes[w]), 1));
  const part = (v: number[], w: number) => v[w] / Math.max(v[0] + v[1], 1e-9);
  const score = [0, 1].map((w) => (part(ctx.starts, w) + part(avgRun, w) + part(speed, w)) / 3) as [number, number];
  const top = leader(score);
  const s = score[top];
  if (s < 0.6) return null;
  return {
    id: 'simp',
    who: ctx.name(top),
    group: 'effort',
    fixed: false,
    score: 0.25 + sat(s - 0.5, 0.2) * 0.6,
    kicker: 'Simp meter',
    big: `${Math.round(s * 100)}%`,
    title: `${ctx.name(top)} is the simp. It's not close.`,
    body: `Starts ${pct(ctx.starts[top], starts)}% of your chats and replies in ${fmtDuration(median(ctx.replyTimes[top]))}.`,
    bars: duel(ctx, score.map((x) => Math.round(x * 100)) as [number, number], (n) => `${n}%`),
  };
};

const convoKiller: Candidate = (ctx) => {
  const c: [number, number] = [0, 0];
  for (let i = 0; i < ctx.msgs.length - 1; i++) if (secs(ctx.msgs[i + 1]) - secs(ctx.msgs[i]) >= NEW_CONVO_GAP) c[ctx.msgs[i].who]++;
  if (c[0] + c[1] < 10) return null;
  const top = leader(c);
  return {
    id: 'convo-killer',
    who: ctx.name(top),
    group: 'effort',
    fixed: false,
    score: 0.2 + imbalance(...c) * 0.8,
    kicker: 'Conversation killer',
    big: `${pct(c[top], c[0] + c[1])}%`,
    title: `of your chats ended on ${ctx.name(top)}`,
    body: 'The last word, every time. Then silence.',
    bars: duel(ctx, c),
  };
};

const seenZoned: Candidate = (ctx) => {
  const asked: [number, number] = [0, 0];
  const c: [number, number] = [0, 0];
  for (let i = 0; i < ctx.msgs.length; i++) {
    const q = ctx.msgs[i];
    if (!q.text.includes('?')) continue;
    asked[q.who]++;
    const answer = ctx.msgs.slice(i + 1).find((m) => m.who !== q.who);
    if (!answer || secs(answer) - secs(q) > REPLY_WINDOW) c[q.who]++;
  }
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  return {
    id: 'seen-zoned',
    who: ctx.name(top),
    group: 'effort',
    fixed: false,
    score: 0.25 + sat(c[0] + c[1], 30) * 0.3 + imbalance(...c) * 0.4,
    kicker: 'Seen-zoned',
    big: fmt(c[top]),
    title: `questions from ${ctx.name(top)} never got an answer`,
    body: `Out of ${fmt(asked[top])} asked. ${ctx.name(1 - top)}, they're still waiting.`,
    bars: duel(ctx, c),
  };
};

const ghostMonth: Candidate = (ctx) => {
  const months = new Array(12).fill(0);
  for (const m of ctx.msgs) months[m.month]++;
  const first = ctx.msgs[0].month;
  const last = ctx.msgs.at(-1)!.month;
  if (last - first < 3) return null;
  const span = months.slice(first, last + 1);
  const avg = sum(span) / span.length;
  const low = first + span.indexOf(Math.min(...span));
  if (months[low] > avg * 0.35) return null;
  return {
    id: 'ghost-month',
    group: 'time',
    fixed: false,
    score: 0.2 + sat(1 - months[low] / avg, 1) * 0.6,
    kicker: 'Ghost month',
    big: MONTHS[low],
    title: `Where were you in ${MONTHS[low]}?`,
    body: `Only ${fmt(months[low])} messages, against ${fmt(avg)} in a normal month.`,
    chart: { kind: 'months', values: months, highlight: low },
  };
};

const oneSidedGoodnight: Candidate = (ctx) => {
  const c: [number, number] = [0, 0];
  for (let i = 0; i < ctx.msgs.length; i++) {
    const g = ctx.msgs[i];
    if (!GOODNIGHT.test(g.text)) continue;
    let back = false;
    for (let j = i + 1; j < ctx.msgs.length && secs(ctx.msgs[j]) - secs(g) < 3 * HOUR; j++)
      if (ctx.msgs[j].who !== g.who && GOODNIGHT.test(ctx.msgs[j].text)) {
        back = true;
        break;
      }
    for (let j = i - 1; !back && j >= 0 && secs(g) - secs(ctx.msgs[j]) < 3 * HOUR; j--)
      if (ctx.msgs[j].who !== g.who && GOODNIGHT.test(ctx.msgs[j].text)) back = true;
    if (!back) c[g.who]++;
  }
  if (c[0] + c[1] < 5) return null;
  const top = leader(c);
  return {
    id: 'one-sided-gn',
    who: ctx.name(top),
    group: 'affection',
    fixed: false,
    score: 0.25 + sat(c[0] + c[1], 20) * 0.3 + imbalance(...c) * 0.4,
    kicker: 'One-sided goodnights',
    big: fmt(c[top]),
    title: `goodnights from ${ctx.name(top)} got nothing back`,
    body: 'Sleep tight. Alone.',
    bars: duel(ctx, c),
  };
};

// ---------- habits people laugh about ----------

export const ON_THE_WAY = /\b(?:otw|omw|on the way|on my way|reaching|leaving now|almost there)\b/i;
export const ARRIVED = /^\s*(?:here|reached|i'?m here|i am here|arrived|reached already|at the door|downstairs|outside)\W*$/i;
const FOOD =
  /\b(?:makan|eat|eating|ate|lunch|dinner|breakfast|brekkie|supper|brunch|food|hungry|starving|bbt|bubble tea|kopi|teh|prata|chicken rice|mala|nasi lemak|laksa|hawker|mcd|mcdonalds|dabao|tapao|grabfood|foodpanda|deliveroo|snack|cafe)\b/i;
const HBD = /\b(?:happy\s*b(?:irth|')?day|hbd)\b/i;
const I_WORDS = new Set(['i', 'im', 'me', 'my', 'mine', 'myself', 'ive', 'id']);
const YOU_WORDS = new Set(['you', 'u', 'your', 'ur', 'yours', 'youre', 'yourself', 'ya']);
export const OLD_REPLY = 2 * 86400; // replying to something older than this raises the dead

/** "otw" to "here", per person: seconds between an on-the-way message and the next arrival within 3 hours. */
export function lateness(msgs: Msg[], n: number): number[][] {
  const out: number[][] = Array.from({ length: n }, () => []);
  const pending = new Map<number, number>(); // who -> time of their last "otw"
  for (const m of msgs) {
    const t = secs(m);
    if (ARRIVED.test(m.text)) {
      const at = pending.get(m.who);
      if (at !== undefined && t - at <= 3 * HOUR) out[m.who].push(t - at);
      pending.delete(m.who);
    } else if (ON_THE_WAY.test(m.text) && !m.text.includes('?')) pending.set(m.who, t);
  }
  return out;
}

/** Replies to messages more than two days old, per person, and the oldest gap. */
export function revivals(msgs: Msg[], n: number): { c: number[]; oldest: number[] } {
  const byId = new Map(msgs.map((m) => [m.id, m]));
  const c = new Array(n).fill(0);
  const oldest = new Array(n).fill(0);
  for (const m of msgs) {
    const to = m.replyTo != null ? byId.get(m.replyTo) : undefined;
    if (!to) continue;
    const gap = secs(m) - secs(to);
    if (gap < OLD_REPLY) continue;
    c[m.who]++;
    oldest[m.who] = Math.max(oldest[m.who], gap);
  }
  return { c, oldest };
}

const fakeGoodnight: Candidate = (ctx) => {
  const c: [number, number] = [0, 0];
  for (let i = 0; i < ctx.msgs.length; i++) {
    const g = ctx.msgs[i];
    if (!GOODNIGHT.test(g.text)) continue;
    for (let j = i + 1; j < ctx.msgs.length && secs(ctx.msgs[j]) - secs(g) <= 30 * 60; j++) {
      const m = ctx.msgs[j];
      if (m.who === g.who && !GOODNIGHT.test(m.text)) {
        c[g.who]++;
        break;
      }
    }
  }
  if (c[0] + c[1] < 3) return null;
  const top = leader(c);
  return {
    id: 'fake-goodnight',
    who: ctx.name(top),
    group: 'affection',
    fixed: false,
    score: 0.3 + sat(c[top], 20) * 0.5 + imbalance(...c) * 0.2,
    kicker: 'Fake goodnight',
    big: fmt(c[top]),
    title: `times ${ctx.name(top)} said goodnight and kept texting`,
    body: 'Sleep is a social construct.',
    bars: duel(ctx, c),
  };
};

const reaching: Candidate = (ctx) => {
  const late = lateness(ctx.msgs, 2);
  if (late[0].length + late[1].length < 3) return null;
  const med = [0, 1].map((w) => (late[w].length >= 2 ? median(late[w]) : NaN));
  const known = [0, 1].filter((w) => !Number.isNaN(med[w]));
  if (!known.length) return null;
  const slow = known.reduce((a, b) => (med[b] > med[a] ? b : a));
  return {
    id: 'reaching',
    who: ctx.name(slow),
    group: 'humour',
    fixed: false,
    score: 0.35 + sat(med[slow] / 60, 30) * 0.5,
    kicker: 'Reaching',
    big: fmtDuration(med[slow]),
    title: `is how long “reaching” takes ${ctx.name(slow)}`,
    body: ctx.roast ? "Singapore's favourite lie." : 'Worth the wait, probably.',
    ...(known.length === 2 ? { bars: duel(ctx, med as [number, number], fmtDuration) } : {}),
  };
};

const makan: Candidate = (ctx) => {
  const c = countWhere(ctx, (m) => FOOD.test(m.text));
  if (c[0] + c[1] < 10) return null;
  const share = (c[0] + c[1]) / Math.max(ctx.text.length, 1);
  const hours = new Array(24).fill(0);
  for (const m of ctx.msgs) if (FOOD.test(m.text)) hours[m.hour]++;
  const peak = hours.indexOf(Math.max(...hours));
  return {
    id: 'makan',
    group: 'humour',
    fixed: false,
    score: 0.3 + sat(share, 0.1) * 0.6,
    kicker: 'Makan counter',
    big: `${Math.round(share * 100)}%`,
    title: 'of your chat is about food',
    body: `Hungriest hour: ${fmtHour(peak)}. Pass the chilli.`,
    bars: duel(ctx, c),
  };
};

const threeAmEssay: Candidate = (ctx) => {
  let best: { who: number; n: number; hour: number } | null = null;
  for (const m of ctx.text) {
    if (m.hour < 1 || m.hour >= 5) continue;
    const n = words(m.text).length;
    if (!best || n > best.n) best = { who: m.who, n, hour: m.hour };
  }
  if (!best || best.n < 25) return null;
  return {
    id: '3am-essay',
    who: ctx.name(best.who),
    group: 'style',
    fixed: false,
    score: 0.3 + sat(best.n, 80) * 0.6,
    kicker: 'The 3am essay',
    big: `${fmt(best.n)} words`,
    title: `sent by ${ctx.name(best.who)} at ${fmtHour(best.hour)}`,
    body: "We won't ask.",
  };
};

const fmtClock = (h: number, m: number) => `${h % 12 || 12}:${String(m).padStart(2, '0')}${h < 12 ? 'am' : 'pm'}`;

const birthday: Candidate = (ctx) => {
  // Each person's earliest-in-the-day birthday wish, by minutes after midnight.
  const best: ({ at: number; h: number; m: number } | null)[] = [null, null];
  for (const m of ctx.text) {
    if (!HBD.test(m.text)) continue;
    const at = m.hour * 60 + m.minute;
    const b = best[m.who];
    if (!b || at < b.at) best[m.who] = { at, h: m.hour, m: m.minute };
  }
  const who = [0, 1].filter((w) => best[w]);
  if (!who.length) return null;
  const top = who.reduce((a, b) => (best[b]!.at < best[a]!.at ? b : a));
  const b = best[top]!;
  const other = best[1 - top];
  const midnight = b.at < 15;
  return {
    id: 'birthday',
    who: ctx.name(top),
    group: 'affection',
    fixed: false,
    score: 0.3 + (midnight ? 0.45 : 0) + (other ? 0.1 : 0),
    kicker: 'Birthday sniper',
    big: fmtClock(b.h, b.m),
    title: midnight ? `${ctx.name(top)}'s birthday wish landed at midnight` : `${ctx.name(top)}'s fastest birthday wish`,
    body: other ? `${ctx.name(1 - top)}'s came at ${fmtClock(other.h, other.m)}.` : 'Birthday buddy of the year.',
  };
};

const meMeMe: Candidate = (ctx) => {
  const i: [number, number] = [0, 0];
  const you: [number, number] = [0, 0];
  for (const m of ctx.text)
    for (const w of words(m.text)) {
      if (I_WORDS.has(w)) i[m.who]++;
      else if (YOU_WORDS.has(w)) you[m.who]++;
    }
  if (ctx.wordCount[0] < 100 || ctx.wordCount[1] < 100) return null;
  const ratio = [0, 1].map((w) => i[w] / Math.max(you[w], 1)) as [number, number];
  const top = leader(ratio);
  if (ratio[top] < 2) return null;
  return {
    id: 'me-me-me',
    who: ctx.name(top),
    group: 'style',
    fixed: false,
    score: 0.25 + sat(ratio[top] - 1, 3) * 0.6,
    kicker: 'Me, me, me',
    big: `${ratio[top].toFixed(1)}×`,
    title: `${ctx.name(top)} says “I” way more than “you”`,
    body: 'Main character energy.',
    bars: duel(ctx, ratio, (x) => `${x.toFixed(1)}×`),
  };
};

const necromancer: Candidate = (ctx) => {
  const { c, oldest } = revivals(ctx.msgs, 2);
  if (c[0] + c[1] < 3) return null;
  const top = leader(c as [number, number]);
  return {
    id: 'necromancer',
    who: ctx.name(top),
    group: 'time',
    fixed: false,
    score: 0.3 + sat(c[top], 10) * 0.4 + sat(oldest[top] / 86400, 30) * 0.2,
    kicker: 'Necromancer',
    big: fmt(c[top]),
    title: `times ${ctx.name(top)} replied to a days-old message`,
    body: `Oldest revival: ${Math.round(oldest[top] / 86400)} days later. Rest in peace.`,
    bars: duel(ctx, c as [number, number]),
  };
};

const memeLord: Candidate = (ctx) => {
  const memes: [number, number] = [0, 0];
  const laughs: [number, number] = [0, 0];
  for (let i = 0; i < ctx.msgs.length; i++) {
    const m = ctx.msgs[i];
    if (!(m.forwarded || m.kind === 'photo' || m.kind === 'gif' || m.kind === 'video')) continue;
    memes[m.who]++;
    for (let j = i + 1; j < ctx.msgs.length && secs(ctx.msgs[j]) - secs(m) <= 10 * 60; j++)
      if (ctx.msgs[j].who !== m.who && laughsIn(ctx.msgs[j].text).length) {
        laughs[m.who]++;
        break;
      }
  }
  if (memes[0] + memes[1] < 5 || laughs[0] + laughs[1] < 3) return null;
  const top = leader(laughs);
  return {
    id: 'meme-lord',
    who: ctx.name(top),
    group: 'humour',
    fixed: false,
    score: 0.3 + sat(laughs[top], 20) * 0.4 + imbalance(...laughs) * 0.3,
    kicker: 'Meme lord',
    big: fmt(laughs[top]),
    title: `laughs from ${ctx.name(top)}'s memes`,
    body: ctx.roast ? `${ctx.name(1 - top)}'s got ${fmt(laughs[1 - top])}. Tough crowd.` : 'Comedy gold, every time.',
    bars: duel(ctx, laughs),
  };
};

/** Which modes each story fits. */
export const TONE: Record<string, Tone> = {
  'warm-up': 'both',
  yoy: 'both',
  'what-changed': 'both',
  'reply-then-now': 'roast',
  'who-drifted': 'roast',
  'day-one': 'nice',
  simp: 'roast',
  'convo-killer': 'roast',
  'seen-zoned': 'roast',
  'ghost-month': 'roast',
  'one-sided-gn': 'roast',
  'fake-goodnight': 'roast',
  reaching: 'both',
  makan: 'nice',
  '3am-essay': 'roast',
  birthday: 'nice',
  'me-me-me': 'roast',
  necromancer: 'roast',
  'meme-lord': 'both',
  'first-texter': 'nice',
  'double-texter': 'roast',
  'reply-speed': 'both',
  'left-on-read': 'roast',
  essayist: 'both',
  'laugh-meter': 'nice',
  'dry-texter': 'roast',
  singlish: 'nice',
  pottymouth: 'both',
  love: 'nice',
  sorry: 'roast',
  goodnight: 'nice',
  logistics: 'both',
  streak: 'nice',
  'cold-war': 'roast',
  'chaos-day': 'nice',
  'peak-month': 'nice',
  'night-owl': 'both',
  calls: 'nice',
  reactions: 'nice',
  perfectionist: 'roast',
  stickers: 'nice',
  'voice-notes': 'nice',
  photos: 'nice',
  'caps-lock': 'roast',
};

export const FIXED_SLIDES = { intro, yapper, clock, vocab };

export const CANDIDATES: Candidate[] = [
  firstTexter,
  doubleTexter,
  replySpeed,
  leftOnRead,
  essayist,
  laughMeter,
  dryTexter,
  singlish,
  pottymouth,
  loveCounter,
  sorryCounter,
  goodnight,
  logistics,
  streak,
  coldWar,
  chaosDay,
  peakMonth,
  nightOwl,
  calls,
  hearts,
  perfectionist,
  stickers,
  voiceNotes,
  photos,
  capsLock,
  yoy,
  whatChanged,
  replyThenNow,
  whoDrifted,
  dayOne,
  simp,
  convoKiller,
  seenZoned,
  ghostMonth,
  oneSidedGoodnight,
  fakeGoodnight,
  reaching,
  makan,
  threeAmEssay,
  birthday,
  meMeMe,
  necromancer,
  memeLord,
];

export interface Wrapped {
  mode: Mode;
  slides: Slide[]; // in display order
  pool: Slide[]; // every story that fits the mode and had enough data, best first
}

/** Every deck has these 5: intro, top yapper, clock, vocab and finale. */
export const FIXED_STORIES = 5;
/** The story count slider's range and starting point (whole deck, fixed slides included). */
export const MIN_STORIES = 6;
export const MAX_STORIES = 20;
export const DEFAULT_STORIES = 10;

/** How many variable slides of each tone a deck of `variable` stories takes. Mix is ~40% sweet. */
export function quotaFor(mode: Mode, variable: number): { nice: number; roast: number } {
  if (mode === 'nice') return { nice: variable, roast: 0 };
  if (mode === 'roast') return { nice: 0, roast: variable };
  const nice = Math.round(variable * 0.4 - 0.01); // 5 -> 2/3, 10 -> 4/6
  return { nice, roast: variable - nice };
}

/** Keeps a requested variable count inside the slider's range. */
export const clampVariable = (n: number) => Math.min(MAX_STORIES - FIXED_STORIES, Math.max(MIN_STORIES - FIXED_STORIES, Math.round(n)));

/** Lays a deck out: the variable stories spread evenly over the gaps between the fixed ones. */
export function layout<T>(fixed: { intro: T; yapper: T; clock: T; vocab: T; finale: T }, v: T[], lead: T[] = []): T[] {
  const a = Math.ceil(v.length / 3);
  const b = a + Math.ceil((v.length - a) / 2);
  return [fixed.intro, ...lead, fixed.yapper, ...v.slice(0, a), fixed.clock, ...v.slice(a, b), fixed.vocab, ...v.slice(b), fixed.finale];
}

/** Stories that open the deck, right after the intro, in this order. */
export const LEAD = ['warm-up', 'g-warm-up', 'yoy', 'what-changed', 'g-yoy', 'g-what-changed'];

/** Slides that never move when layouts are spread out: the fixed ones and the opening stories. */
export const pinned = (s: Pick<Slide, 'id' | 'fixed'>) => s.fixed || LEAD.includes(s.id);

/** Split the picks into the lead stories (in LEAD order) and the rest. */
export function splitLead<T extends { id: string }>(v: T[]): { lead: T[]; rest: T[] } {
  const lead = LEAD.map((id) => v.find((s) => s.id === id)).filter((s): s is T => s !== undefined);
  return { lead, rest: v.filter((s) => !lead.includes(s)) };
}

/**
 * 5 fixed slides + the `variable` most interesting stories for the mode (6 to
 * 20 slides in all, fewer when the chat runs out), max 2 per group while there
 * are enough groups to go round. Year over year (closeness, then what changed)
 * always makes the cut when there is data for it, and opens the deck as slides 2 and 3.
 */
export function pickSlides(chat: Chat, mode: Mode = 'nice', variable = DEFAULT_STORIES - FIXED_STORIES): Wrapped {
  const ctx = buildCtx(chat, mode);
  const fits = (t: Tone) => mode === 'mix' || t === 'both' || t === mode;
  const quiet = isQuiet(ctx);
  const drafts = CANDIDATES.map((c) => c(ctx)).filter((d): d is Draft => d !== null && fits(TONE[d.id]));
  const pool = (quiet ? quietPool(drafts, warmUp('warm-up', ctx.days.size, ctx.chat.year, ctx.roast)) : drafts)
    .map((d) => dress(ctx, { ...d, score: Math.min(1, Math.max(0, d.score)) }))
    .sort((a, b) => b.score - a.score);

  const v = choose(pool, mode, ['warm-up', 'yoy', 'what-changed'], variable);
  const { lead, rest } = splitLead(v);
  const finale = mode === 'nice' ? duoFinale : roastFinale;
  const slides = layout(
    {
      intro: dress(ctx, intro(ctx)),
      yapper: dress(ctx, yapper(ctx)),
      clock: dress(ctx, clock(ctx)),
      vocab: dress(ctx, vocab(ctx)),
      finale: dress(ctx, finale(ctx, v)),
    },
    rest,
    lead,
  );
  return { mode, slides: spreadThemes(spreadLayouts(slides.map(orderVersus), pinned)), pool: pool.map(orderVersus) };
}

/**
 * A quiet chat's pool: the warm-up story in place of "new friend unlocked",
 * and only stories strong enough to stand on a few hundred messages.
 */
export function quietPool<D extends { id: string; score: number; big?: string }>(drafts: D[], warm: D): D[] {
  const newFriend = (d: D) => (d.id === 'yoy' || d.id === 'g-yoy') && d.big === 'NEW';
  const lead = (d: D) => LEAD.includes(d.id);
  return [warm, ...drafts.filter((d) => !newFriend(d) && (lead(d) || d.score >= QUIET_MIN_SCORE))];
}

/**
 * The variable stories for a deck: `forced` ids first (when present), then the
 * best of the rest, at most 2 per group, split by tone as the mode's quota says.
 */
export function choose(pool: Slide[], mode: Mode, forced: string[], wanted: number): Slide[] {
  const variable = clampVariable(wanted);
  // "both" stories count towards whichever side still has room.
  const quota = quotaFor(mode, variable);
  const side = (s: Slide): 'nice' | 'roast' | null => {
    const t = s.tone ?? 'both';
    if (t !== 'both') return quota[t] > 0 ? t : null;
    return quota.roast >= quota.nice ? (quota.roast > 0 ? 'roast' : null) : 'nice';
  };
  const picked: Slide[] = [];
  const perGroup = new Map<string, number>();
  const take = (s: Slide, k: 'nice' | 'roast' | null) => {
    picked.push(s);
    bump(perGroup, s.group);
    if (k) quota[k]--;
  };
  for (const id of forced) {
    const s = pool.find((x) => x.id === id);
    if (s && picked.length < variable) take(s, side(s));
  }
  for (const s of pool) {
    if (picked.length >= variable) break;
    if (picked.includes(s) || (perGroup.get(s.group) ?? 0) >= 2) continue;
    const k = side(s);
    if (k) take(s, k);
  }
  // Fill up if group limits or quotas left gaps.
  for (const s of pool) if (picked.length < variable && !picked.includes(s)) take(s, null);
  return picked;
}

const THEMES: Theme[] = ['mint', 'blue', 'pink', 'kaya', 'chilli', 'purple', 'midnight'];

/** Give a slide its mascot (brand board mapping) and the colour that goes with it. */
function dress(ctx: Ctx, d: Draft): Slide {
  let mascot: Mascot = d.mascot ?? SLIDE_MASCOT[d.id] ?? 'kopi';
  if (d.id === 'clock') {
    const peak = ctx.hours.indexOf(Math.max(...ctx.hours));
    mascot = peak < 5 || peak >= 22 ? 'owl' : 'kopi';
  }
  const tone = d.fixed ? undefined : TONE[d.id];
  return { ...d, mascot, theme: MASCOT_THEME[mascot], ...(tone ? { tone } : {}) };
}

/** Never show two slides of the same colour back to back. */
export function spreadThemes(slides: Slide[]): Slide[] {
  return slides.map((s, i, all) => {
    const prev = i > 0 ? all[i - 1].theme : undefined;
    if (s.theme !== prev) return s;
    const next = all[i + 1]?.theme;
    const theme = THEMES.find((t) => t !== prev && t !== next)!;
    all[i] = { ...s, theme };
    return all[i];
  });
}
