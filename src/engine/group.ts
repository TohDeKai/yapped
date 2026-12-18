// Stories for group chats. Same idea as stats.ts, but every head-to-head
// becomes a leaderboard: everyone in a small group, the top 3 in a big one.

import type { GroupChat, Msg } from './parse';
import { type Closeness, STEADY, STRONG, type Verdict, changeRows, closeness, verdictOf } from './closeness';
import { MASCOT_THEME, SLIDE_MASCOT, type Mascot } from './mascots';
import {
  HOUR,
  LOGISTICS,
  MONTHS,
  NEW_CONVO_GAP,
  DEFAULT_STORIES,
  FIXED_STORIES,
  bump,
  choose,
  clock,
  fmt,
  layout,
  fmtDay,
  fmtDuration,
  lateness,
  median,
  pct,
  revivals,
  sat,
  secs,
  spreadThemes,
  pinned,
  quietPool,
  RECEIPT_PICKS,
  silentDays,
  splitLead,
  trendChart,
  sum,
  times,
  topOf,
  type Bar,
  type Draft,
  type Mode,
  type Slide,
  type Tone,
  type Wrapped,
} from './stats';
import { dayDots, orderVersus, spreadLayouts } from './layouts';
import { SINGLISH, STOPWORDS, censor, emojisIn, laughsIn, swearsIn, words, wordRows } from './text';
import { isQuiet, starterPack, warmUp } from './quiet';

/** Groups up to this size show everyone on a leaderboard; bigger ones show the top 3. */
export const SMALL_GROUP = 5;

export interface GroupCtx {
  chat: GroupChat;
  roast: boolean;
  me?: number; // who "you" are, if they picked themselves
  n: number;
  name: (w: number) => string;
  msgs: Msg[];
  text: Msg[];
  prev: Msg[]; // last year, same dates
  closeness: Closeness | null; // last year vs this year, same dates
  count: number[];
  words: number[];
  starts: number[]; // first message after 6 h of silence
  enders: number[]; // last message before 6 h of silence
  days: Map<string, number>;
  hours: number[];
}

export function buildGroupCtx(chat: GroupChat, mode: Mode = 'nice', me?: number): GroupCtx {
  const n = chat.members.length;
  const last = chat.msgs.at(-1)?.day.slice(5) ?? '12-31';
  const ctx: GroupCtx = {
    chat,
    roast: mode !== 'nice',
    me: me !== undefined && me >= 0 && me < n ? me : undefined,
    n,
    name: (w) => chat.members[w],
    msgs: chat.msgs,
    text: chat.msgs.filter((m) => m.kind === 'text'),
    prev: chat.prev.filter((m) => m.day.slice(5) <= last),
    closeness: null,
    count: new Array(n).fill(0),
    words: new Array(n).fill(0),
    starts: new Array(n).fill(0),
    enders: new Array(n).fill(0),
    days: new Map(),
    hours: new Array(24).fill(0),
  };
  ctx.closeness = closeness(ctx.prev, ctx.msgs, n, 30);
  chat.msgs.forEach((m, i) => {
    ctx.count[m.who]++;
    ctx.words[m.who] += words(m.text).length;
    bump(ctx.days, m.day);
    ctx.hours[m.hour]++;
    const before = chat.msgs[i - 1];
    if (!before || secs(m) - secs(before) >= NEW_CONVO_GAP) {
      ctx.starts[m.who]++;
      if (before) ctx.enders[before.who]++;
    }
  });
  return ctx;
}

// ---------- helpers ----------

/** Long names and titles are cut so they fit on one line of a slide. */
export const short = (t: string, max: number) =>
  [...t].length > max
    ? `${[...t]
        .slice(0, max - 1)
        .join('')
        .trimEnd()}…`
    : t;
const label = (ctx: GroupCtx, w: number) => (w === ctx.me ? `${short(ctx.name(w), 16)} (you)` : short(ctx.name(w), 22));

/** Ranked bars: everyone in a small group, else the top 3 (plus nobody with zero). */
function board(ctx: GroupCtx, v: number[], display = (x: number) => fmt(x)): Bar[] {
  const k = ctx.n <= SMALL_GROUP ? ctx.n : 3;
  return v
    .map((value, w) => ({ w, value }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, k)
    .map(({ w, value }) => ({ label: label(ctx, w), value, display: display(value) }));
}

const top = (v: number[]) => v.indexOf(Math.max(...v));
/** How far the leader is ahead of an even split, 0..1. */
const lead = (v: number[]) => {
  const total = sum(v);
  if (!total || v.length < 2) return 0;
  const even = 1 / v.length;
  return Math.max(0, (Math.max(...v) / total - even) / (1 - even));
};
const perMember = (ctx: GroupCtx, pred: (m: Msg) => boolean) => {
  const c = new Array(ctx.n).fill(0);
  for (const m of ctx.msgs) if (pred(m)) c[m.who]++;
  return c;
};

type GDraft = Draft;
type GCandidate = (ctx: GroupCtx) => GDraft | null;

// ---------- fixed ----------

function intro(ctx: GroupCtx): GDraft {
  const w = sum(ctx.words);
  return {
    id: 'g-intro',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: [...ctx.chat.title].length > 16 ? short(ctx.chat.title, 26) : `${ctx.chat.title} · ${ctx.chat.year} Yapped`,
    big: fmt(ctx.msgs.length),
    title: `messages from ${fmt(ctx.n)} people`,
    body: `${fmt(w)} words across ${ctx.days.size} days.`,
  };
}

/** Where you rank, when you picked yourself. */
function youLine(ctx: GroupCtx): string | undefined {
  if (ctx.me === undefined) return undefined;
  const rank = [...ctx.count].sort((a, b) => b - a).indexOf(ctx.count[ctx.me]) + 1;
  return `You're #${rank} of ${ctx.n}.${ctx.roast && rank === 1 ? ' Let others talk.' : ''}`;
}

function yappers(ctx: GroupCtx): GDraft {
  const t = top(ctx.count);
  const share = pct(ctx.count[t], ctx.msgs.length);
  const title = ctx.roast
    ? share >= 30
      ? `${ctx.name(t)} sent ${share}%. Is this ${ctx.name(t)}'s group?`
      : "Nobody's in charge here"
    : `${ctx.name(t)} is the voice of the group`;
  return {
    id: 'g-yappers',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: 'Top yappers',
    title,
    body:
      youLine(ctx) ??
      (ctx.roast && share >= 30 ? `Everyone else combined: ${100 - share}%.` : `${ctx.name(t)} sent ${share}% of all messages.`),
    bars: board(ctx, ctx.count),
  };
}

function vocab(ctx: GroupCtx): GDraft {
  const all = new Map<string, number>();
  const emo = new Map<string, number>();
  for (const m of ctx.text) {
    for (const w of words(m.text)) if (w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w)) bump(all, w);
    for (const e of emojisIn(m.text)) bump(emo, e);
  }
  const [em] = topOf(emo, 1);
  return {
    id: 'g-vocab',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: 'The group’s top words',
    title: 'Your group’s vocabulary',
    lists: [
      {
        who: short(ctx.chat.title, 26),
        ...wordRows(topOf(all, 5), fmt),
        ...(em ? { emoji: { text: em[0], count: `${fmt(em[1])}×` } } : {}),
      },
    ],
  };
}

function finale(ctx: GroupCtx, picked: Slide[]): GDraft {
  const total = ctx.msgs.length;
  const textTotal = Math.max(ctx.text.length, 1);
  const night = sum(ctx.hours.slice(0, 5)) / total;
  const media = ctx.msgs.filter((m) => m.kind === 'sticker' || m.kind === 'photo' || m.kind === 'gif' || m.forwarded).length / total;
  const logistics = ctx.text.filter((m) => LOGISTICS.test(m.text)).length / textTotal;
  const laughs = ctx.text.filter((m) => laughsIn(m.text).length > 0).length / textTotal;
  const oneMan = ctx.count[top(ctx.count)] / total;
  const perDay = total / Math.max(ctx.days.size, 1);
  const types = [
    { name: 'The Group That Never Sleeps', nice: 'Somebody is always awake.', roast: 'Collective insomnia. Seek help.', score: night * 4 },
    {
      name: 'The Meme Factory',
      nice: 'Stickers, photos and forwards on tap.',
      roast: 'Has anyone here typed a full sentence?',
      score: media * 3,
    },
    { name: 'The Planning Committee', nice: 'Always making plans.', roast: 'So many plans. So few meetups.', score: logistics * 4 },
    {
      name: 'The Comedy Club',
      nice: 'Half of this chat is laughing.',
      roast: 'Laughing at everything. Standards: none.',
      score: laughs * 2,
    },
    {
      name: 'The One-Man Show',
      nice: `Starring ${ctx.name(top(ctx.count))}.`,
      roast: `${ctx.name(top(ctx.count))} talks, everyone else lurks.`,
      score: oneMan * 1.2,
    },
    { name: 'The Dead Chat', nice: 'Quiet, but still here.', roast: 'Is anyone alive in here?', score: perDay < 4 ? 0.9 : 0 },
  ];
  const best = types.sort((a, b) => b.score - a.score)[0];
  const t =
    best.score > 0.3
      ? best
      : {
          name: 'The Chaotic Neutrals',
          nice: 'Impossible to categorise.',
          roast: 'Impossible to categorise. Impossible to mute.',
          score: 0,
        };
  const quiet = isQuiet(ctx) ? starterPack(ctx.chat.year, ctx.roast) : undefined;
  return {
    id: 'g-finale',
    group: 'fixed',
    fixed: true,
    score: 1,
    kicker: [...ctx.chat.title].length > 20 ? short(ctx.chat.title, 26) : `${ctx.chat.title} · ${ctx.chat.year}`,
    title: quiet?.title ?? (ctx.roast ? `Diagnosis: ${t.name}` : t.name),
    body: quiet?.body ?? (ctx.roast ? t.roast : t.nice),
    lists: [
      {
        who: 'Your year',
        ranked: false,
        items: [
          { text: 'messages', count: fmt(total) },
          { text: 'people talking', count: fmt(ctx.n) },
          ...picked
            .filter((s) => !s.fixed && s.big && s.group !== 'warm-up') // its days are already on the receipt
            .slice(0, RECEIPT_PICKS)
            .map((s) => ({ text: s.kicker, count: s.who ?? s.big! })),
        ],
      },
    ],
  };
}

// ---------- variable ----------

const lurker: GCandidate = (ctx) => {
  if (ctx.n < 3) return null;
  const low = ctx.count.indexOf(Math.min(...ctx.count));
  const share = ctx.count[low] / ctx.msgs.length;
  return {
    id: 'g-lurker',
    who: ctx.name(low),
    group: 'people',
    fixed: false,
    score: 0.3 + sat(1 - share * ctx.n, 1) * 0.5,
    kicker: 'The lurker',
    big: fmt(ctx.count[low]),
    title: `messages from ${ctx.name(low)} all year`,
    body: ctx.roast
      ? `Just ${(share * 100).toFixed(1)}% of the chat. Are you even here?`
      : `Just ${(share * 100).toFixed(1)}% of the chat. The quiet one.`,
  };
};

const reviver: GCandidate = (ctx) => {
  if (sum(ctx.starts) < 10) return null;
  const t = top(ctx.starts);
  return {
    id: 'g-reviver',
    who: ctx.name(t),
    group: 'effort',
    fixed: false,
    score: 0.25 + lead(ctx.starts) * 0.6,
    kicker: 'Chat reviver',
    big: fmt(ctx.starts[t]),
    title: `times ${ctx.name(t)} revived a dead chat`,
    body: 'Someone has to start it.',
    bars: board(ctx, ctx.starts),
  };
};

const killer: GCandidate = (ctx) => {
  if (sum(ctx.enders) < 10) return null;
  const t = top(ctx.enders);
  return {
    id: 'g-killer',
    who: ctx.name(t),
    group: 'effort',
    fixed: false,
    score: 0.25 + lead(ctx.enders) * 0.6,
    kicker: 'Conversation killer',
    big: fmt(ctx.enders[t]),
    title: `conversations died on ${ctx.name(t)}'s message`,
    body: 'Then, silence.',
    bars: board(ctx, ctx.enders),
  };
};

const mainCharacter: GCandidate = (ctx) => {
  const byId = new Map(ctx.msgs.map((m) => [m.id, m.who]));
  const c = new Array(ctx.n).fill(0);
  for (const m of ctx.msgs) {
    const to = m.replyTo != null ? byId.get(m.replyTo) : undefined;
    if (to !== undefined && to !== m.who) c[to]++;
    for (const r of m.reactions) if (r.by !== m.who) c[m.who]++;
  }
  if (sum(c) < 10) return null;
  const t = top(c);
  return {
    id: 'g-main-character',
    who: ctx.name(t),
    group: 'people',
    fixed: false,
    score: 0.25 + lead(c) * 0.6,
    kicker: 'Main character',
    big: fmt(c[t]),
    title: ctx.roast ? `Everyone replies to ${ctx.name(t)}. Main character syndrome.` : `${ctx.name(t)} is the main character`,
    body: 'Most replies and reactions from everyone else.',
    bars: board(ctx, c),
  };
};

const ignored: GCandidate = (ctx) => {
  const sent = new Array(ctx.n).fill(0);
  const hanging = new Array(ctx.n).fill(0);
  for (let i = 0; i < ctx.msgs.length; i++) {
    const m = ctx.msgs[i];
    sent[m.who]++;
    const next = ctx.msgs.slice(i + 1, i + 50).find((x) => x.who !== m.who);
    if (!next || secs(next) - secs(m) > 2 * HOUR) hanging[m.who]++;
  }
  const rate = sent.map((s, w) => (s >= 20 ? Math.round((100 * hanging[w]) / s) : 0));
  if (Math.max(...rate) < 10) return null;
  const t = top(rate);
  return {
    id: 'g-ignored',
    who: ctx.name(t),
    group: 'people',
    fixed: false,
    score: 0.2 + sat(rate[t], 30) * 0.6,
    kicker: 'Left on read',
    big: `${rate[t]}%`,
    title: `of ${ctx.name(t)}'s messages get left on read`,
    body: 'No reply for 2 hours or more. Tough crowd.',
    bars: board(ctx, rate, (x) => `${x}%`),
  };
};

const duo: GCandidate = (ctx) => {
  const pairs = new Map<string, number>();
  const key = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const byId = new Map(ctx.msgs.map((m) => [m.id, m.who]));
  for (let i = 1; i < ctx.msgs.length; i++) {
    const a = ctx.msgs[i - 1],
      b = ctx.msgs[i];
    if (a.who !== b.who && secs(b) - secs(a) < 600) bump(pairs, key(a.who, b.who));
    const to = b.replyTo != null ? byId.get(b.replyTo) : undefined;
    if (to !== undefined && to !== b.who) bump(pairs, key(to, b.who));
  }
  if (ctx.n < 3) return null;
  const [best] = topOf(pairs, 1);
  if (!best || best[1] < 20) return null;
  const [a, b] = best[0].split(':').map(Number);
  const share = best[1] / Math.max(sum([...pairs.values()]), 1);
  return {
    id: 'g-duo',
    who: `${ctx.name(a)} & ${ctx.name(b)}`,
    group: 'people',
    fixed: false,
    score: 0.25 + sat(share * (ctx.n - 1), 2) * 0.6,
    kicker: 'The duo',
    big: fmt(best[1]),
    title: ctx.roast ? `${ctx.name(a)} and ${ctx.name(b)}: get a DM` : `${ctx.name(a)} and ${ctx.name(b)}: the duo inside the group`,
    body: 'Back-and-forths, just between the two of them.',
  };
};

const hype: GCandidate = (ctx) => {
  const c = new Array(ctx.n).fill(0);
  for (const m of ctx.msgs) for (const r of m.reactions) c[r.by]++;
  if (sum(c) < 10) return null;
  const t = top(c);
  return {
    id: 'g-hype',
    who: ctx.name(t),
    group: 'affection',
    fixed: false,
    score: 0.2 + sat(sum(c), 60) * 0.3 + lead(c) * 0.4,
    kicker: 'Hype person',
    big: fmt(c[t]),
    title: `messages ${ctx.name(t)} reacted to`,
    body: 'Every group needs a cheerleader.',
    bars: board(ctx, c),
  };
};

const laughs: GCandidate = (ctx) => {
  const c = new Array(ctx.n).fill(0);
  for (const m of ctx.text) c[m.who] += laughsIn(m.text).length;
  if (sum(c) < 10) return null;
  const t = top(c);
  return {
    id: 'g-laughs',
    who: ctx.name(t),
    group: 'humour',
    fixed: false,
    score: 0.2 + sat(sum(c) / Math.max(ctx.text.length, 1), 0.15) * 0.4 + lead(c) * 0.3,
    kicker: 'The laugh-o-meter',
    big: fmt(c[t]),
    title: `times ${ctx.name(t)} laughed this year`,
    body: 'The easiest audience in the group.',
    bars: board(ctx, c),
  };
};

const night: GCandidate = (ctx) => {
  const c = perMember(ctx, (m) => m.hour < 5);
  if (sum(c) < 10) return null;
  const t = top(c);
  return {
    id: 'g-night',
    group: 'time',
    fixed: false,
    score: 0.2 + sat(sum(c) / ctx.msgs.length, 0.1) * 0.6,
    kicker: 'After midnight',
    big: fmt(sum(c)),
    title: 'messages between midnight and 5am',
    body: ctx.roast ? `${ctx.name(t)} is the main culprit. Sleep, all of you.` : `${ctx.name(t)} keeps the night shift company.`,
    bars: board(ctx, c),
  };
};

const media =
  (id: string, kicker: string, pred: (m: Msg) => boolean, min: number, line: (who: string) => string): GCandidate =>
  (ctx) => {
    const c = perMember(ctx, pred);
    if (sum(c) < min) return null;
    const t = top(c);
    return {
      id,
      group: 'media',
      fixed: false,
      score: 0.2 + sat(sum(c) / ctx.msgs.length, 0.06) * 0.4 + lead(c) * 0.3,
      kicker,
      big: fmt(c[t]),
      who: ctx.name(t),
      title: line(ctx.name(t)),
      bars: board(ctx, c),
    };
  };
const stickers = media(
  'g-stickers',
  'Sticker king',
  (m) => m.kind === 'sticker',
  10,
  (w) => `stickers from ${w}`,
);
const voice = media(
  'g-voice',
  'Voice note uncle',
  (m) => m.kind === 'voice',
  5,
  (w) => `voice notes from ${w}. Podcast when?`,
);

const singlish: GCandidate = (ctx) => {
  const c = new Array(ctx.n).fill(0);
  const fav = new Map<string, number>();
  for (const m of ctx.text)
    for (const w of words(m.text))
      if (SINGLISH.has(w)) {
        c[m.who]++;
        bump(fav, w);
      }
  if (sum(c) < 15) return null;
  const [word, n] = topOf(fav, 1)[0];
  const t = top(c);
  return {
    id: 'g-singlish',
    group: 'humour',
    fixed: false,
    score: 0.25 + sat(sum(c) / Math.max(ctx.text.length, 1), 0.1) * 0.5,
    kicker: 'Singlish meter',
    big: `“${word}”`,
    title: `The group said “${word}” ${times(n)}`,
    body: `${ctx.name(t)} is the most Singlish of the lot.`,
    bars: board(ctx, c),
  };
};

const pottymouth: GCandidate = (ctx) => {
  const c = new Array(ctx.n).fill(0);
  const fav = new Map<string, number>();
  for (const m of ctx.text)
    for (const w of swearsIn(m.text)) {
      c[m.who]++;
      bump(fav, w);
    }
  if (sum(c) < 10) return null;
  const [word, n] = topOf(fav, 1)[0];
  const t = top(c);
  return {
    id: 'g-pottymouth',
    who: ctx.name(t),
    group: 'humour',
    fixed: false,
    score: 0.25 + sat(sum(c), 80) * 0.4 + lead(c) * 0.3,
    kicker: 'Pottymouth of the group',
    big: `“${censor(word)}”`,
    title: `${ctx.name(t)} swore ${times(c[t])}`,
    body: `The group said “${censor(word)}” ${times(n)}. ` + (ctx.roast ? 'Swear jar, anyone?' : 'Very expressive bunch.'),
    bars: board(ctx, c),
  };
};

const planning: GCandidate = (ctx) => {
  const n = ctx.text.filter((m) => LOGISTICS.test(m.text)).length;
  if (n < 15) return null;
  return {
    id: 'g-planning',
    group: 'humour',
    fixed: false,
    score: 0.2 + sat(n / Math.max(ctx.text.length, 1), 0.2) * 0.6,
    kicker: 'Planning committee',
    big: fmt(n),
    title: '“when are we meeting”s',
    body: 'Results: unclear.',
  };
};

const calls: GCandidate = (ctx) => {
  const cs = ctx.chat.calls.filter((c) => c.duration > 0);
  if (cs.length < 1) return null;
  const total = sum(cs.map((c) => c.duration));
  return {
    id: 'g-calls',
    group: 'media',
    fixed: false,
    score: 0.2 + sat(total / HOUR, 5) * 0.6,
    kicker: 'Voice chats',
    big: fmtDuration(total),
    title: cs.length === 1 ? 'in one voice chat' : `over ${cs.length} voice chats`,
    body: 'Like a podcast, but nobody prepared.',
  };
};

const renamed: GCandidate = (ctx) => {
  const n = ctx.chat.titleChanges;
  if (n < 2) return null;
  return {
    id: 'g-renamed',
    group: 'events',
    fixed: false,
    score: 0.25 + sat(n, 6) * 0.6,
    kicker: 'Identity crisis',
    big: fmt(n),
    title: n === 1 ? 'rename this year' : 'renames this year',
    body: ctx.roast ? 'Commit to a name, please.' : 'Still finding yourselves.',
  };
};

const comings: GCandidate = (ctx) => {
  const { joins, leaves } = ctx.chat;
  if (ctx.roast) {
    if (leaves < 1) return null;
    return {
      id: 'g-comings',
      group: 'events',
      fixed: false,
      score: 0.3 + sat(leaves, 3) * 0.5,
      kicker: 'Comings and goings',
      big: fmt(leaves),
      title: leaves === 1 ? 'person left this year' : 'people left this year',
      body: "We don't talk about it.",
    };
  }
  if (joins < 1) return null;
  return {
    id: 'g-comings',
    group: 'events',
    fixed: false,
    score: 0.25 + sat(joins, 3) * 0.5,
    kicker: 'New faces',
    big: fmt(joins),
    title: joins === 1 ? 'new face this year' : 'new faces this year',
    body: 'Welcome to the chaos.',
  };
};

const dead: GCandidate = (ctx) => {
  let best = { gap: 0, at: 0 };
  for (let i = 1; i < ctx.msgs.length; i++) {
    const gap = secs(ctx.msgs[i]) - secs(ctx.msgs[i - 1]);
    if (gap > best.gap) best = { gap, at: i };
  }
  const days = best.gap / 86400;
  if (days < 3) return null;
  return {
    id: 'g-dead',
    group: 'time',
    fixed: false,
    score: 0.25 + sat(days, 20) * 0.6,
    kicker: 'Dead chat',
    big: `${Math.round(days)} days`,
    title: 'of nothing',
    body: `From ${fmtDay(ctx.msgs[best.at - 1].day)} to ${fmtDay(ctx.msgs[best.at].day)}. ${ctx.name(ctx.msgs[best.at].who)} finally broke it.`,
    days: dayDots(ctx.days.keys(), ctx.chat.year, undefined, silentDays(ctx.msgs[best.at - 1].day, ctx.msgs[best.at].day)),
  };
};

const peakMonth: GCandidate = (ctx) => {
  const months = new Array(12).fill(0);
  for (const m of ctx.msgs) months[m.month]++;
  const active = months.filter((x) => x > 0).length;
  if (active < 4) return null;
  const p = months.indexOf(Math.max(...months));
  const avg = sum(months) / active;
  return {
    id: 'g-peak-month',
    group: 'time',
    fixed: false,
    score: 0.15 + sat(months[p] / avg - 1, 2) * 0.6,
    kicker: 'Peak month',
    big: MONTHS[p],
    title: 'was peak group chat',
    body: `${fmt(months[p])} messages, ${(months[p] / avg).toFixed(1)}× a normal month.`,
    chart: { kind: 'months', values: months, highlight: p },
  };
};

const chaosDay: GCandidate = (ctx) => {
  const [day, n] = topOf(ctx.days, 1)[0];
  const avg = ctx.msgs.length / ctx.days.size;
  if (n < 30) return null;
  return {
    id: 'g-chaos-day',
    group: 'time',
    fixed: false,
    score: 0.25 + sat(n / avg - 1, 4) * 0.6,
    kicker: 'Most chaotic day',
    big: fmtDay(day),
    title: `${fmt(n)} messages in one day`,
    body: `That's ${(n / avg).toFixed(1)}× a normal day. What happened?`,
  };
};

const streak: GCandidate = (ctx) => {
  const days = [...ctx.days.keys()].sort();
  let best = 1,
    run = 1,
    end = days[0];
  for (let i = 1; i < days.length; i++) {
    run = (Date.parse(days[i]) - Date.parse(days[i - 1])) / 86400000 === 1 ? run + 1 : 1;
    if (run > best) {
      best = run;
      end = days[i];
    }
  }
  if (best < 5) return null;
  const start = new Date(Date.parse(end) - (best - 1) * 86400000).toISOString().slice(0, 10);
  return {
    id: 'g-streak',
    group: 'time',
    fixed: false,
    score: 0.2 + sat(best, 30) * 0.6,
    kicker: 'Longest streak',
    big: `${best} days`,
    title: 'in a row with someone talking',
    body: 'This group does not rest.',
    days: dayDots(ctx.days.keys(), ctx.chat.year, [start, end]),
  };
};

// ---------- year over year ----------

const GROUP_TIERS: { min: number; nice: string; roast: string; mascot: Mascot }[] = [
  { min: STRONG, nice: 'Growing closer', roast: 'Too much yap', mascot: 'magnet' },
  { min: STEADY, nice: 'Growing closer', roast: 'Can’t stop, won’t stop', mascot: 'magnet' },
  { min: -STEADY + 1e-9, nice: 'Thriving', roast: 'Still alive', mascot: 'yappy' },
  { min: -STRONG + 1e-9, nice: 'Growing apart, a little', roast: 'On life support', mascot: 'ice' },
  { min: -Infinity, nice: 'Growing apart', roast: 'RIP', mascot: 'ice' },
];

const shareOf = (msgs: Msg[], n: number) => {
  const c = new Array(n).fill(0);
  for (const m of msgs) c[m.who]++;
  return c.map((x) => pct(x, msgs.length));
};

const yoy: GCandidate = (ctx) => {
  const c = ctx.closeness;
  if (!c) return null;
  const year = ctx.chat.year;
  const tier = GROUP_TIERS.find((t) => c.score >= t.min)!;
  return {
    id: 'g-yoy',
    group: 'yoy',
    fixed: false,
    score: 1,
    mascot: tier.mascot,
    kicker: `${year - 1} vs ${year} · closeness`,
    big: `${c.score >= 0 ? '+' : ''}${Math.round(c.score * 100)}%`,
    title: ctx.roast ? tier.roast : tier.nice,
    body: `${fmt(ctx.msgs.length)} messages vs ${fmt(ctx.prev.length)} by this day in ${year - 1}.`,
    chart: trendChart(ctx.prev, ctx.msgs),
  };
};

const CHANGE_TITLES: Record<Verdict, [string, string]> = {
  closer: ['Here’s the proof', 'The receipts'],
  steady: ['Some up, some down', 'Swings and roundabouts'],
  apart: ['Where it slipped', 'The evidence'],
};

const whatChanged: GCandidate = (ctx) => {
  const c = ctx.closeness;
  if (!c) return null;
  const rows = changeRows(c);
  if (rows.length < 3) return null;
  const year = ctx.chat.year;
  return {
    id: 'g-what-changed',
    group: 'yoy',
    fixed: false,
    score: 1,
    mascot: c.score >= 0 ? 'stonks' : 'crash',
    kicker: `What changed since ${year - 1}`,
    title: CHANGE_TITLES[verdictOf(c.score)][ctx.roast ? 1 : 0],
    lists: [{ who: `${year - 1} → ${year}, same dates`, ranked: false, items: rows }],
  };
};

/** Share of the chat last year vs this year, as two bars. */
const yearBars = (ctx: GroupCtx, then: number, now: number): Bar[] => [
  { label: String(ctx.chat.year - 1), value: then, display: `${then}%` },
  { label: String(ctx.chat.year), value: now, display: `${now}%` },
];

const mia: GCandidate = (ctx) => {
  if (ctx.prev.length < 30) return null;
  const then = shareOf(ctx.prev, ctx.n),
    now = shareOf(ctx.msgs, ctx.n);
  const drop = then.map((t, w) => (t >= 10 ? t - now[w] : 0));
  const w = top(drop);
  if (drop[w] < 8) return null;
  return {
    id: 'g-mia',
    who: ctx.name(w),
    group: 'yoy',
    fixed: false,
    score: 0.3 + sat(drop[w], 20) * 0.6,
    kicker: 'Who went MIA',
    big: `${then[w]}% → ${now[w]}%`,
    title: `${ctx.name(w)} went quiet this year`,
    body: 'Last seen: recently. Last typed: not so much.',
    bars: yearBars(ctx, then[w], now[w]),
  };
};

const rising: GCandidate = (ctx) => {
  if (ctx.prev.length < 30) return null;
  const then = shareOf(ctx.prev, ctx.n),
    now = shareOf(ctx.msgs, ctx.n);
  const gain = now.map((x, w) => x - then[w]);
  const w = top(gain);
  if (gain[w] < 8) return null;
  return {
    id: 'g-rising',
    who: ctx.name(w),
    group: 'yoy',
    fixed: false,
    score: 0.3 + sat(gain[w], 20) * 0.6,
    kicker: 'Rising star',
    big: `+${gain[w]} pts`,
    title: `${ctx.name(w)} found their voice`,
    body: `From ${then[w]}% of the chat to ${now[w]}%.`,
    bars: yearBars(ctx, then[w], now[w]),
  };
};

const late: GCandidate = (ctx) => {
  const waits = lateness(ctx.msgs, ctx.n);
  const med = waits.map((w) => (w.length >= 2 ? median(w) : 0));
  if (med.filter((x) => x > 0).length < 2) return null;
  const t = top(med);
  return {
    id: 'g-late',
    who: ctx.name(t),
    group: 'people',
    fixed: false,
    score: 0.35 + sat(med[t] / 60, 30) * 0.5,
    kicker: 'Always late',
    big: fmtDuration(med[t]),
    title: `${ctx.name(t)} is always late`,
    body: ctx.roast ? '“Reaching” means “still at home”.' : 'Worth the wait, probably.',
    bars: board(ctx, med, fmtDuration),
  };
};

const tagged: GCandidate = (ctx) => {
  const c = new Array(ctx.n).fill(0);
  for (const m of ctx.msgs) for (const w of m.tagged ?? []) c[w]++;
  if (sum(c) < 5) return null;
  const t = top(c);
  return {
    id: 'g-tagged',
    who: ctx.name(t),
    group: 'people',
    fixed: false,
    score: 0.25 + sat(c[t], 30) * 0.4 + lead(c) * 0.3,
    kicker: 'Most tagged',
    big: fmt(c[t]),
    title: `times someone tagged ${ctx.name(t)}`,
    body: ctx.roast ? `${ctx.name(t)}, check the chat.` : 'Everyone needs them for something.',
    bars: board(ctx, c),
  };
};

const fame: GCandidate = (ctx) => {
  // The message with the most reactions. Count-only: never quote it.
  let best: Msg | undefined;
  for (const m of ctx.msgs) if (!best || m.reactions.length > best.reactions.length) best = m;
  if (!best || best.reactions.length < 5) return null;
  return {
    id: 'g-fame',
    who: ctx.name(best.who),
    group: 'affection',
    fixed: false,
    score: 0.3 + sat(best.reactions.length / ctx.n, 0.6) * 0.5,
    kicker: 'Hall of fame',
    big: fmt(best.reactions.length),
    title: `reactions on ${ctx.name(best.who)}'s best message`,
    body: `Posted ${fmtDay(best.day)}. We won't quote it.`,
  };
};

const necromancer: GCandidate = (ctx) => {
  const { c, oldest } = revivals(ctx.msgs, ctx.n);
  if (sum(c) < 3) return null;
  const t = top(c);
  return {
    id: 'g-necromancer',
    who: ctx.name(t),
    group: 'time',
    fixed: false,
    score: 0.25 + sat(c[t], 10) * 0.4 + lead(c) * 0.2,
    kicker: 'Necromancer',
    big: fmt(c[t]),
    title: `times ${ctx.name(t)} replied to a days-old message`,
    body: `Oldest revival: ${Math.round(oldest[t] / 86400)} days later.`,
    bars: board(ctx, c),
  };
};

export const GROUP_CANDIDATES: GCandidate[] = [
  lurker,
  reviver,
  killer,
  mainCharacter,
  ignored,
  duo,
  hype,
  laughs,
  night,
  stickers,
  voice,
  singlish,
  pottymouth,
  planning,
  calls,
  renamed,
  comings,
  dead,
  peakMonth,
  chaosDay,
  streak,
  yoy,
  whatChanged,
  mia,
  rising,
  late,
  tagged,
  fame,
  necromancer,
];

export const GROUP_TONE: Record<string, Tone> = {
  'g-warm-up': 'both',
  'g-lurker': 'both',
  'g-reviver': 'nice',
  'g-killer': 'roast',
  'g-main-character': 'both',
  'g-ignored': 'roast',
  'g-duo': 'both',
  'g-hype': 'nice',
  'g-laughs': 'nice',
  'g-night': 'both',
  'g-stickers': 'both',
  'g-voice': 'both',
  'g-singlish': 'nice',
  'g-pottymouth': 'both',
  'g-planning': 'roast',
  'g-calls': 'nice',
  'g-renamed': 'both',
  'g-comings': 'both',
  'g-dead': 'roast',
  'g-peak-month': 'nice',
  'g-chaos-day': 'nice',
  'g-streak': 'nice',
  'g-yoy': 'both',
  'g-what-changed': 'both',
  'g-mia': 'roast',
  'g-rising': 'nice',
  'g-late': 'both',
  'g-tagged': 'both',
  'g-fame': 'nice',
  'g-necromancer': 'roast',
};

function dress(ctx: GroupCtx, d: GDraft): Slide {
  let mascot: Mascot = d.mascot ?? SLIDE_MASCOT[d.id] ?? 'kopi';
  if (d.id === 'clock') {
    const peak = ctx.hours.indexOf(Math.max(...ctx.hours));
    mascot = peak < 5 || peak >= 22 ? 'owl' : 'kopi';
  }
  const tone = d.fixed ? undefined : GROUP_TONE[d.id];
  return { ...d, mascot, theme: MASCOT_THEME[mascot], ...(tone ? { tone } : {}) };
}

/** 5 fixed group slides + `variable` stories for the mode. `me` adds "your year" when set. */
export function pickGroupSlides(chat: GroupChat, mode: Mode = 'nice', me?: number, variable = DEFAULT_STORIES - FIXED_STORIES): Wrapped {
  const ctx = buildGroupCtx(chat, mode, me);
  const fits = (t: Tone) => mode === 'mix' || t === 'both' || t === mode;
  const drafts = GROUP_CANDIDATES.map((c) => c(ctx)).filter((d): d is GDraft => d !== null && fits(GROUP_TONE[d.id]));
  const pool = (isQuiet(ctx) ? quietPool(drafts, warmUp('g-warm-up', ctx.days.size, ctx.chat.year, ctx.roast)) : drafts)
    .map((d) => dress(ctx, { ...d, score: Math.min(1, Math.max(0, d.score)) }))
    .sort((a, b) => b.score - a.score);
  const v = choose(pool, mode, ['g-warm-up', 'g-yoy', 'g-what-changed'], variable);
  const { lead, rest } = splitLead(v);
  const slides = layout(
    {
      intro: dress(ctx, intro(ctx)),
      yapper: dress(ctx, yappers(ctx)),
      clock: dress(ctx, clock(ctx, 'When the group texts')),
      vocab: dress(ctx, vocab(ctx)),
      finale: dress(ctx, finale(ctx, v)),
    },
    rest,
    lead,
  );
  return { mode, slides: spreadThemes(spreadLayouts(slides.map(orderVersus), pinned)), pool: pool.map(orderVersus) };
}
