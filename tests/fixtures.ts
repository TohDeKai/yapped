// Builds fake Telegram Desktop exports for tests. Never use real chats here.

export const ME = { name: 'Kai', id: 'user1' };
export const THEM = { name: 'Sam', id: 'user2' };

type Person = typeof ME;
let nextId = 1;

export interface MsgSpec {
  from?: Person;
  at: string; // local time, 'YYYY-MM-DDTHH:MM:SS'
  text?: string | (string | { type: string; text: string })[];
  extra?: Record<string, unknown>;
}

export function msg({ from = ME, at, text = 'hi', extra = {} }: MsgSpec) {
  return {
    id: nextId++,
    type: 'message',
    date: at,
    date_unixtime: String(Date.parse(at + 'Z') / 1000),
    from: from.name,
    from_id: from.id,
    text,
    text_entities: [],
    ...extra,
  };
}

export function call(from: Person, at: string, duration: number) {
  return {
    id: nextId++,
    type: 'service',
    date: at,
    date_unixtime: String(Date.parse(at + 'Z') / 1000),
    actor: from.name,
    actor_id: from.id,
    action: 'phone_call',
    duration_seconds: duration,
    text: '',
    text_entities: [],
  };
}

export function exportOf(messages: unknown[], extra: Record<string, unknown> = {}) {
  return { name: THEM.name, type: 'personal_chat', id: 2, messages, ...extra };
}

/** A busy, deterministic year of chat between ME and THEM. */
export function busyYear(year = 2026, days = 120) {
  const out: unknown[] = [];
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const lines = [
    'HAHAHA',
    'ok',
    'where are you?',
    'reaching',
    'lol',
    'miss you',
    'sorry',
    'gn',
    'alr lah',
    'BOWLING',
    'can also',
    'what time u reaching btw?',
  ];
  for (let d = 0; d < days; d++) {
    const day = new Date(Date.UTC(year, 0, 1 + d * 2)).toISOString().slice(0, 10);
    const n = 5 + Math.floor(rand() * 20);
    let minute = 9 * 60 + Math.floor(rand() * 600);
    let who = rand() < 0.6 ? ME : THEM;
    for (let i = 0; i < n; i++) {
      minute += 1 + Math.floor(rand() * 8);
      const hh = String(Math.min(23, Math.floor(minute / 60))).padStart(2, '0');
      const mm = String(minute % 60).padStart(2, '0');
      out.push(msg({ from: who, at: `${day}T${hh}:${mm}:00`, text: lines[Math.floor(rand() * lines.length)] }));
      if (rand() < 0.55) who = who === ME ? THEM : ME;
    }
  }
  return out;
}

// ---------- group chats ----------

export const MEI = { name: 'Mei', id: 'user3' };
export const BEN = { name: 'Ben', id: 'user4' };
export const ZED = { name: 'Zed', id: 'user5' };

export function service(from: Person, at: string, action: string, extra: Record<string, unknown> = {}) {
  return {
    id: nextId++,
    type: 'service',
    date: at,
    date_unixtime: String(Date.parse(at + 'Z') / 1000),
    actor: from.name,
    actor_id: from.id,
    action,
    text: '',
    text_entities: [],
    ...extra,
  };
}

export function groupOf(messages: unknown[], extra: Record<string, unknown> = {}) {
  return { name: 'Kopi Gang', type: 'private_supergroup', id: 9, messages, ...extra };
}

/** A deterministic busy group year: Kai yaps most, Zed barely talks. */
export function groupYear(year = 2026, days = 120) {
  const out: unknown[] = [];
  let seed = 11;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const people = [ME, ME, ME, ME, ME, THEM, THEM, THEM, THEM, MEI, MEI, MEI, BEN, BEN, ZED];
  const lines = [
    'HAHAHA',
    'ok',
    'where are we meeting?',
    'reaching',
    'lol',
    'gn',
    'alr lah',
    'who is in?',
    'can',
    'HAHAHAHA so funny',
    'what time ah',
    'see you all',
  ];
  for (let d = 0; d < days; d++) {
    const day = new Date(Date.UTC(year, 0, 1 + d * 2)).toISOString().slice(0, 10);
    const n = 6 + Math.floor(rand() * 25);
    let minute = 9 * 60 + Math.floor(rand() * 600);
    for (let i = 0; i < n; i++) {
      minute += 1 + Math.floor(rand() * 6);
      const hh = String(Math.min(23, Math.floor(minute / 60))).padStart(2, '0');
      const mm = String(minute % 60).padStart(2, '0');
      const who = people[Math.floor(rand() * people.length)];
      const extra: Record<string, unknown> = {};
      const r = rand();
      if (r < 0.1 && out.length) extra.reply_to_message_id = (out[out.length - 1] as { id: number }).id;
      else if (r < 0.2) extra.reactions = [{ type: 'emoji', emoji: '😂', count: 1, recent: [{ from: MEI.name, from_id: MEI.id }] }];
      const at = rand() < 0.04 ? `${day}T02:${mm}:00` : `${day}T${hh}:${mm}:00`;
      out.push(msg({ from: who, at, text: lines[Math.floor(rand() * lines.length)], extra }));
    }
  }
  return out;
}
