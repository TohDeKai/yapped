// Turns a Telegram Desktop JSON export (result.json) into a clean, typed list
// of messages and calls. Runs entirely in the browser; nothing is uploaded.

export type Kind = 'text' | 'sticker' | 'voice' | 'video_note' | 'photo' | 'video' | 'gif' | 'audio' | 'file' | 'other';

export interface Msg {
  id: number;
  who: number; // index into Chat.people
  ts: Date;
  day: string; // YYYY-MM-DD in the exporter's local time
  hour: number; // 0-23, local
  minute: number; // 0-59, local
  weekday: number; // 0 = Sunday
  month: number; // 0-11
  text: string;
  kind: Kind;
  stickerEmoji?: string;
  duration?: number; // seconds, for voice / video notes
  replyTo?: number;
  edited: boolean;
  forwarded: boolean;
  reactions: { emoji: string; by: number }[];
  /** Groups: members this message @-mentions, by index. */
  tagged?: number[];
}

export interface Call {
  who: number; // who started the call
  ts: Date;
  duration: number; // seconds
}

export interface Chat {
  people: [string, string];
  year: number;
  msgs: Msg[]; // only messages from `year`, oldest first
  prev: Msg[]; // messages from the year before, oldest first (empty if the export starts later)
  firstDay: string; // YYYY-MM-DD of the first message anywhere in the export
  calls: Call[];
}

export class ExportError extends Error {}

/** Biggest export we try to read. Past this, JSON.parse can freeze or crash the tab. */
export const MAX_EXPORT_MB = 200;

export function checkExportSize(bytes: number) {
  if (bytes > MAX_EXPORT_MB * 1024 * 1024)
    throw new ExportError(`That file is over ${MAX_EXPORT_MB} MB, too big to read here. Export again starting from 1 Jan 2025.`);
}

type Raw = Record<string, any>;

function textOf(raw: Raw): string {
  const t = raw.text;
  if (typeof t === 'string') return t;
  if (Array.isArray(t)) return t.map((p) => (typeof p === 'string' ? p : (p?.text ?? ''))).join('');
  return '';
}

function kindOf(raw: Raw): Kind {
  switch (raw.media_type) {
    case 'sticker':
      return 'sticker';
    case 'voice_message':
      return 'voice';
    case 'video_message':
      return 'video_note';
    case 'animation':
      return 'gif';
    case 'video_file':
      return 'video';
    case 'audio_file':
      return 'audio';
  }
  if (raw.photo) return 'photo';
  if (raw.file) return 'file';
  if (textOf(raw).trim()) return 'text';
  return 'other';
}

/** Parse result.json content. `year` defaults to the latest year in the chat. */
export function parseExport(json: unknown, year?: number): Chat {
  const root = json as Raw;
  if (!root || !Array.isArray(root.messages)) {
    throw new ExportError("This doesn't look like a Telegram JSON export (no messages found).");
  }
  if (root.type && root.type !== 'personal_chat') {
    throw new ExportError('Yapped only works with 1-on-1 chats for now.');
  }

  // Work out the two people from who actually sends messages.
  const counts = new Map<string, { name: string; n: number }>();
  for (const m of root.messages as Raw[]) {
    const id = m.from_id ?? m.actor_id;
    if (!id) continue;
    const name = m.from ?? m.actor ?? 'Deleted account';
    const e = counts.get(id) ?? { name, n: 0 };
    e.n++;
    counts.set(id, e);
  }
  const top = [...counts.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 2);
  if (top.length < 2) throw new ExportError('This chat needs messages from both people.');

  // Put the chat partner (export "name") second, so people[0] is usually "you".
  if (root.name && top[0][1].name === root.name) top.reverse();
  const ids = top.map(([id]) => id);
  const people: [string, string] = [top[0][1].name, top[1][1].name];
  const whoOf = (id: string | undefined) => (id ? ids.indexOf(id) : -1);

  const read = readMessages(root.messages as Raw[], whoOf, year);
  return { people, year: read.year, msgs: read.msgs, prev: read.prev, firstDay: read.firstDay, calls: read.calls };
}

const tsOf = (m: Raw) => (m.date_unixtime ? new Date(Number(m.date_unixtime) * 1000) : new Date(m.date));

interface Read {
  year: number;
  msgs: Msg[];
  prev: Msg[];
  firstDay: string;
  calls: Call[];
  services: Raw[]; // this year's service events, for groups
}

/** Messages from `year` and the year before, for the people `whoOf` knows. */
/** Who a message @-mentions: a "mention_name" carries the user id, an "@username" goes through `byUsername`. */
function tagsOf(m: Raw, whoOf: (id: string | undefined) => number, byUsername: (u: string) => number): number[] {
  const parts: Raw[] = Array.isArray(m.text) ? m.text.filter((p: unknown) => typeof p === 'object' && p) : [];
  const out = new Set<number>();
  for (const p of parts) {
    const w =
      p.type === 'mention_name' && p.user_id != null
        ? whoOf(`user${p.user_id}`)
        : p.type === 'mention'
          ? byUsername(String(p.text ?? ''))
          : -1;
    if (w >= 0) out.add(w);
  }
  return [...out];
}

function readMessages(all: Raw[], whoOf: (id: string | undefined) => number, year?: number, byUsername?: (u: string) => number): Read {
  const targetYear = year ?? Math.max(...all.map((m) => localYear(m.date)));
  const msgs: Msg[] = [];
  const prev: Msg[] = [];
  const calls: Call[] = [];
  const services: Raw[] = [];
  let firstDay = '';
  for (const m of all) {
    const y = localYear(m.date);
    if (m.type === 'message' && whoOf(m.from_id) >= 0) {
      const d = String(m.date).slice(0, 10);
      if (!firstDay || d < firstDay) firstDay = d;
    }
    if (y !== targetYear && y !== targetYear - 1) continue;
    const into = y === targetYear ? msgs : prev;
    if (m.type === 'service') {
      if (y !== targetYear) continue;
      services.push(m);
      if (m.action === 'phone_call' || m.action === 'group_call') {
        const who = whoOf(m.actor_id);
        if (who >= 0) calls.push({ who, ts: tsOf(m), duration: Number(m.duration_seconds ?? 0) });
      }
      continue;
    }
    if (m.type !== 'message') continue;
    const who = whoOf(m.from_id);
    if (who < 0) continue;
    const reactions: Msg['reactions'] = [];
    for (const r of m.reactions ?? []) {
      for (const by of r.recent ?? []) {
        const w = whoOf(by.from_id);
        if (w >= 0) reactions.push({ emoji: r.emoji ?? '❓', by: w });
      }
    }
    const local = String(m.date);
    const day = local.slice(0, 10);
    into.push({
      id: m.id,
      who,
      ts: tsOf(m),
      day,
      hour: Number(local.slice(11, 13)),
      minute: Number(local.slice(14, 16)) || 0,
      weekday: new Date(day + 'T12:00:00Z').getUTCDay(),
      month: Number(local.slice(5, 7)) - 1,
      text: textOf(m),
      kind: kindOf(m),
      stickerEmoji: m.sticker_emoji,
      duration: m.duration_seconds != null ? Number(m.duration_seconds) : undefined,
      replyTo: m.reply_to_message_id,
      edited: Boolean(m.edited),
      forwarded: Boolean(m.forwarded_from),
      reactions,
      ...(byUsername ? { tagged: tagsOf(m, (id) => (id === m.from_id ? -1 : whoOf(id)), byUsername) } : {}),
    });
  }
  const byTime = (a: Msg, b: Msg) => a.ts.getTime() - b.ts.getTime();
  msgs.sort(byTime);
  prev.sort(byTime);
  if (msgs.length === 0) throw new ExportError(`No messages from ${targetYear} in this chat.`);
  return { year: targetYear, msgs, prev, firstDay, calls, services };
}

// ---------- group chats ----------

const GROUP_TYPES = new Set(['private_group', 'private_supergroup', 'public_supergroup']);

export interface GroupChat {
  kind: 'group';
  title: string;
  members: string[]; // everyone who sent a message, most active first; Msg.who indexes this
  year: number;
  msgs: Msg[];
  prev: Msg[];
  firstDay: string;
  calls: Call[]; // voice chats
  joins: number;
  leaves: number;
  titleChanges: number;
  pins: number[]; // pinned messages per member
  bots: boolean[]; // members that look like bots (the export doesn't say)
}

/** Bots send inline buttons; people only do via an inline bot (via_bot). */
// "bot" counts only when it stands out: "Rose Bot", "rose_bot", "QuizBot", "Bot". Not "Talbot".
const isBotName = (name: string) => /(?:^|[\s_.-])bot$/i.test(name) || /[a-z0-9]Bot$/.test(name);

export const isGroup = (c: Chat | GroupChat): c is GroupChat => 'kind' in c && c.kind === 'group';

/** Reads a 1-on-1 chat or a group, whichever the export is. */
export function parseAnyExport(json: unknown, year?: number): Chat | GroupChat {
  const t = (json as Raw)?.type;
  if (t && GROUP_TYPES.has(t)) return parseGroupExport(json, year);
  if (t && /channel/.test(t)) throw new ExportError('Channels can’t be yapped. Export a 1-on-1 chat or a group instead.');
  return parseExport(json, year);
}

export function parseGroupExport(json: unknown, year?: number): GroupChat {
  const root = json as Raw;
  if (!root || !Array.isArray(root.messages)) {
    throw new ExportError("This doesn't look like a Telegram JSON export (no messages found).");
  }
  const counts = new Map<string, { name: string; n: number; buttons: boolean }>();
  for (const m of root.messages as Raw[]) {
    if (m.type !== 'message' || !m.from_id) continue;
    // Anonymous admins and a linked channel post under the group's or channel's name, not a person's.
    if (String(m.from_id).startsWith('channel') || (root.name && m.from === root.name)) continue;
    const e = counts.get(m.from_id) ?? { name: m.from ?? 'Deleted account', n: 0, buttons: false };
    e.n++;
    if (m.inline_bot_buttons && !m.via_bot) e.buttons = true;
    counts.set(m.from_id, e);
  }
  const ranked = [...counts.entries()].sort((a, b) => b[1].n - a[1].n);
  if (ranked.length < 2) throw new ExportError('This group needs messages from at least two people.');
  const ids = new Map(ranked.map(([id], i) => [id, i]));
  const whoOf = (id: string | undefined) => (id ? (ids.get(id) ?? -1) : -1);
  // The export has no usernames, so "@zed_lim" counts for the one member whose first name is in it.
  const firsts = ranked.map(([, e]) => e.name.toLowerCase().match(/\p{L}+/u)?.[0] ?? '');
  const byUsername = (u: string) => {
    const handle = u.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const hits = firsts.flatMap((f, i) => (f.length >= 3 && handle.includes(f) ? [i] : []));
    return hits.length === 1 ? hits[0] : -1;
  };
  const read = readMessages(root.messages as Raw[], whoOf, year, byUsername);

  // Re-rank by this year's messages, so the leaderboards and indexes agree.
  const n = ranked.map(() => 0);
  for (const m of read.msgs) n[m.who]++;
  const order = ranked
    .map((_, i) => i)
    .sort((a, b) => n[b] - n[a])
    .filter((i) => n[i] > 0);
  if (order.length < 2) throw new ExportError('This group needs messages from at least two people this year.');
  const remap = new Map(order.map((old, i) => [old, i]));
  const move = (ms: Msg[]) =>
    ms
      .filter((m) => remap.has(m.who))
      .map((m) => ({
        ...m,
        who: remap.get(m.who)!,
        reactions: m.reactions.filter((r) => remap.has(r.by)).map((r) => ({ ...r, by: remap.get(r.by)! })),
        ...(m.tagged ? { tagged: m.tagged.filter((w) => remap.has(w)).map((w) => remap.get(w)!) } : {}),
      }));

  let joins = 0,
    leaves = 0,
    titleChanges = 0;
  const pins = order.map(() => 0);
  for (const s of read.services) {
    if (s.action === 'invite_members') joins += Array.isArray(s.members) ? s.members.length : 1;
    else if (s.action === 'join_group_by_link' || s.action === 'join_group_by_request') joins++;
    else if (s.action === 'remove_members') leaves += Array.isArray(s.members) ? s.members.length : 1;
    else if (s.action === 'edit_group_title') titleChanges++;
    else if (s.action === 'pin_message') {
      const w = remap.get(whoOf(s.actor_id));
      if (w !== undefined) pins[w]++;
    }
  }
  return {
    kind: 'group',
    title: String(root.name ?? 'Your group'),
    members: order.map((i) => ranked[i][1].name),
    year: read.year,
    msgs: move(read.msgs),
    prev: move(read.prev),
    firstDay: read.firstDay,
    calls: read.calls.filter((c) => remap.has(c.who)).map((c) => ({ ...c, who: remap.get(c.who)! })),
    joins,
    leaves,
    titleChanges,
    pins,
    bots: order.map((i) => ranked[i][1].buttons || isBotName(ranked[i][1].name.trim())),
  };
}

/**
 * The same group without some members (bots, usually): their messages, calls,
 * pins and reactions go, and everyone left is ranked and numbered again.
 * `index` maps an old member number to the new one, or -1 if left out.
 */
export function withoutMembers(chat: GroupChat, drop: number[]): { chat: GroupChat; index: (old: number) => number } {
  const gone = new Set(drop);
  const n = chat.members.map(() => 0);
  for (const m of chat.msgs) n[m.who]++;
  const order = chat.members
    .map((_, i) => i)
    .filter((i) => !gone.has(i))
    .sort((a, b) => n[b] - n[a]);
  if (order.length < 2) throw new ExportError('A group needs at least two people left after leaving out bots.');
  const remap = new Map(order.map((old, i) => [old, i]));
  const move = (ms: Msg[]) =>
    ms
      .filter((m) => remap.has(m.who))
      .map((m) => ({
        ...m,
        who: remap.get(m.who)!,
        reactions: m.reactions.filter((r) => remap.has(r.by)).map((r) => ({ ...r, by: remap.get(r.by)! })),
        ...(m.tagged ? { tagged: m.tagged.filter((w) => remap.has(w)).map((w) => remap.get(w)!) } : {}),
      }));
  const msgs = move(chat.msgs);
  if (msgs.length === 0) throw new ExportError(`No messages from ${chat.year} in this chat.`);
  return {
    chat: {
      ...chat,
      members: order.map((i) => chat.members[i]),
      msgs,
      prev: move(chat.prev),
      calls: chat.calls.filter((c) => remap.has(c.who)).map((c) => ({ ...c, who: remap.get(c.who)! })),
      pins: order.map((i) => chat.pins[i]),
      bots: order.map((i) => chat.bots[i]),
    },
    index: (old) => remap.get(old) ?? -1,
  };
}

// The export's "date" field is already in the exporter's local time.
function localYear(date: string | undefined): number {
  return date ? Number(date.slice(0, 4)) : NaN;
}
