// Turns a Telegram Desktop JSON export (result.json) into a clean, typed list
// of messages and calls. Runs entirely in the browser; nothing is uploaded.

export type Kind =
  | 'text'
  | 'sticker'
  | 'voice'
  | 'video_note'
  | 'photo'
  | 'video'
  | 'gif'
  | 'audio'
  | 'file'
  | 'other';

export interface Msg {
  id: number;
  who: number; // index into Chat.people
  ts: Date;
  day: string; // YYYY-MM-DD in the exporter's local time
  hour: number; // 0-23, local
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

type Raw = Record<string, any>;

function textOf(raw: Raw): string {
  const t = raw.text;
  if (typeof t === 'string') return t;
  if (Array.isArray(t)) return t.map((p) => (typeof p === 'string' ? p : p?.text ?? '')).join('');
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

  const all = root.messages as Raw[];
  const tsOf = (m: Raw) =>
    m.date_unixtime ? new Date(Number(m.date_unixtime) * 1000) : new Date(m.date);
  const targetYear = year ?? Math.max(...all.map((m) => localYear(m.date)));

  const msgs: Msg[] = [];
  const prev: Msg[] = [];
  const calls: Call[] = [];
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
    });
  }
  const byTime = (a: Msg, b: Msg) => a.ts.getTime() - b.ts.getTime();
  msgs.sort(byTime);
  prev.sort(byTime);
  if (msgs.length === 0) throw new ExportError(`No messages from ${targetYear} in this chat.`);
  return { people, year: targetYear, msgs, prev, firstDay, calls };
}

// The export's "date" field is already in the exporter's local time.
function localYear(date: string | undefined): number {
  return date ? Number(date.slice(0, 4)) : NaN;
}
