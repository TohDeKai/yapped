// Reads WhatsApp's chat export (a .txt, usually inside a .zip) into the same shape
// as Telegram's result.json, so parseAnyExport and the stats don't need to know.
// Runs in the browser; nothing is uploaded.
//
// iPhone:  [9/5/26, 12:30:20 AM] Mei: hello     (hidden U+200E before anything WhatsApp wrote itself)
// Android: 09/05/2026, 00:30 - Mei: hello       (system lines have no "Name:")
// Dates follow the phone's region, and nothing in the file says which order that is.
// System and media lines are recognised in English only.

import { ExportError } from './parse';

type Raw = Record<string, any>;

const LRM = '\u200e';
const HIDDEN = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const clean = (s: string) => s.replace(HIDDEN, '').trim();

/** The chat's .txt among a zip's file names. With media, a zip can hold other text files too. */
export function pickChatFile(names: string[]): string | undefined {
  const txt = names.filter((n) => /\.txt$/i.test(n) && !n.startsWith('__MACOSX/'));
  const base = (n: string) => n.slice(n.lastIndexOf('/') + 1);
  return (
    txt.find((n) => /^_chat\.txt$/i.test(base(n))) ?? txt.find((n) => /whatsapp/i.test(base(n))) ?? (txt.length === 1 ? txt[0] : undefined)
  );
}

/** "Mei" from "WhatsApp Chat - Mei.zip" (iPhone) or "WhatsApp Chat with Mei (1).txt" (Android). */
export function chatNameFromFile(file: string): string | undefined {
  const m = /^WhatsApp Chat (?:-|with) (.+?)(?: ?\(\d+\))?\.(?:zip|txt)$/i.exec(file);
  return m ? clean(m[1]) || undefined : undefined;
}

// ---------- line headers and dates ----------

const DATE = String.raw`(\d{1,4})([./-]) ?(\d{1,2})[./-] ?(\d{1,4})\.?`;
const TIME = String.raw`(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?(?:\s?([ap])\.?\s?m\.?)?`;
const HEADERS = [new RegExp(`^${LRM}?\\[${DATE},?\\s${TIME}\\]\\s?(.*)$`, 'i'), new RegExp(`^${LRM}?${DATE},?\\s${TIME}\\s-\\s(.*)$`, 'i')];

interface Entry {
  date: [number, number, number]; // as written, order unknown
  time: string; // HH:MM:SS
  rest: string; // "Name: text", or a system line
}

/** Splits the file into entries. Lines without a header belong to the message above. */
function entriesOf(text: string): Entry[] {
  const out: Entry[] = [];
  let header: RegExp | undefined;
  let style = '';
  for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/)) {
    const used: RegExp | undefined = header ?? HEADERS.find((h) => h.test(line));
    const m = used?.exec(line);
    // One export writes every date the same way, so a line in another style is a chat somebody pasted.
    const s = m ? `${m[2]}${m[7] ? 's' : ''}${m[8] ? 'a' : ''}` : '';
    if (!m || (header && s !== style)) {
      if (out.length) out[out.length - 1].rest += `\n${line}`;
      continue;
    }
    header = used;
    style = s;
    let h = Number(m[5]);
    if (m[8]) h = (h % 12) + (m[8].toLowerCase() === 'p' ? 12 : 0);
    out.push({
      date: [Number(m[1]), Number(m[3]), Number(m[4])],
      time: `${String(h).padStart(2, '0')}:${m[6]}:${m[7] ?? '00'}`,
      rest: m[9],
    });
  }
  return out;
}

const ORDERS = {
  dmy: ([a, b, c]: number[]) => [c, b, a],
  mdy: ([a, b, c]: number[]) => [c, a, b],
  ymd: ([a, b, c]: number[]) => [a, b, c],
};
export type DateOrder = keyof typeof ORDERS;

const pad = (n: number) => String(n).padStart(2, '0');

/** YYYY-MM-DD, or undefined if the numbers can't be a WhatsApp date in this order. */
function dayIn(order: DateOrder, date: [number, number, number]): string | undefined {
  let [y, m, d] = ORDERS[order](date);
  if (y < 100) y += 2000;
  // WhatsApp started in 2009.
  if (y < 2009 || y > new Date().getFullYear() + 1 || m < 1 || m > 12 || d < 1) return undefined;
  if (d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return undefined;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * The order that makes every date real and has time running forwards. A short
 * chat can fit more than one; then it's day first, as most of the world writes it.
 */
export function dateOrder(dates: [number, number, number][]): DateOrder | undefined {
  let best: DateOrder | undefined;
  let fewest = Infinity;
  for (const order of ['dmy', 'mdy', 'ymd'] as const) {
    let back = 0;
    let last = '';
    let ok = true;
    for (const d of dates) {
      const day = dayIn(order, d);
      if (!day) {
        ok = false;
        break;
      }
      if (day < last) back++;
      last = day;
    }
    if (ok && back < fewest) {
      best = order;
      fewest = back;
    }
  }
  return best;
}

// ---------- what a line says ----------

const CALL = /^(?:missed |silenced )?(?:group )?(?:voice|video) call(?:$|[,.] ?(.*)$)/i;
// Without the hidden mark, only WhatsApp's exact wording counts, so "video call later" stays a message.
const EXACT_CALL = /^(?:missed )?(?:group )?(?:voice|video) call(?:, (?:\d+ \w+.*|no answer|missed|tap to call back))?$/i;
const DELETED = /^(?:this message was deleted|you deleted this message|waiting for this message)/i;
const EDITED = /\s*<This message was edited>$/;
const CARD = /^(?:location:|live location|poll:|event:|contact card omitted)/i;
// iPhone: "image omitted", "report.pdf • 3 pages document omitted". Only counts after the hidden mark, so typing it doesn't.
const OMITTED = /\u200e(image|video|video note|gif|sticker|audio|document|contact card) omitted\s*$/i;
const ATTACHED = /\u200e?<attached: ([^>\n]+)>\s*$/i; // iPhone, with media
const ANDROID_ATTACHED = /^\u200e?(\S[^\n]*\.\w{2,5}) \(file attached\)/i;

const MEDIA: Record<string, Raw> = {
  image: { photo: true },
  video: { media_type: 'video_file' },
  'video note': { media_type: 'video_message' },
  gif: { media_type: 'animation' },
  sticker: { media_type: 'sticker' },
  audio: { media_type: 'voice_message' }, // voice notes and audio files look the same here
  document: { file: true },
};

/** What an attached file is, from the names WhatsApp gives them: IMG-…, 00000012-PHOTO-…, PTT-…opus. */
function mediaOfFile(name: string): Raw {
  if (/(?:^|-)STK-|-STICKER-|\.webp$/i.test(name)) return MEDIA.sticker;
  if (/-GIF-/i.test(name)) return MEDIA.gif;
  if (/(?:^|-)DOC-/i.test(name)) return MEDIA.document;
  if (/\.(?:jpe?g|png|heic)$/i.test(name)) return MEDIA.image;
  if (/\.(?:mp4|mov|3gp)$/i.test(name)) return MEDIA.video;
  if (/\.(?:opus|ogg|m4a|mp3|aac|amr)$/i.test(name)) return MEDIA.audio;
  return MEDIA.document;
}

/** Seconds in "1 hr 5 min" or "56 sec". */
function secondsIn(s: string): number {
  let total = 0;
  for (const [, n, unit] of s.matchAll(/(\d+)\s*(h|m|s)/gi))
    total += Number(n) * { h: 3600, m: 60, s: 1 }[unit.toLowerCase() as 'h' | 'm' | 's'];
  return total;
}

/** Text with "@⁨Mei⁩" mentions turned into the parts Telegram's export uses. */
function textParts(body: string): string | (string | Raw)[] {
  const parts: (string | Raw)[] = [];
  let at = 0;
  for (const m of body.matchAll(/@\u2068([^\u2069\n]+)\u2069/g)) {
    parts.push(body.slice(at, m.index).replace(HIDDEN, ''));
    const name = personName(m[1]);
    parts.push({ type: 'mention_name', text: `@${name}`, user_id: `wa:${name}` });
    at = m.index + m[0].length;
  }
  if (!parts.length) return clean(body);
  parts.push(body.slice(at).replace(HIDDEN, ''));
  return parts.filter((p) => p !== '');
}

const isPhoneNumber = (s: string) => /^\+?[\d\s().-]{7,}$/.test(s);

/** Drops the "~" on unsaved contacts. */
const personName = (raw: string) => clean(clean(raw).replace(/^~\s*/, ''));

/** Unsaved numbers would end up on a public story, so only the last four digits show. */
const shownName = (name: string) => (isPhoneNumber(name) ? `…${name.replace(/\D/g, '').slice(-4)}` : name);

// ---------- group events ----------

const GROUP_HINT =
  /\bcreated (?:this )?group\b|\badded you\b|\bwere added\b|\bjoined (?:using|via|from)\b|\bchanged (?:the|this) (?:group|subject)|\bthis group\b/i;

/** The Telegram service event a group's system line matches, if the stats use it. */
function groupEvent(line: string): Raw {
  if (/\bchanged the (?:subject|group name)\b/i.test(line)) return { action: 'edit_group_title' };
  if (/\bjoined (?:using|via|from)\b/i.test(line)) return { action: 'join_group_by_link' };
  const pin = /^(.+?) pinned a message/i.exec(line);
  if (pin) return { action: 'pin_message', actor_id: idOf(personName(pin[1])) };
  if (/ left$/i.test(line)) return { action: 'remove_members' };
  const change = /^.+? (added|removed) (.+)$/i.exec(line);
  if (change) {
    const members = change[2].split(/, | and /);
    return { action: change[1].toLowerCase() === 'added' ? 'invite_members' : 'remove_members', members };
  }
  return { action: 'other' };
}

const idOf = (name: string) => `userwa:${name}`;

// An Android system line can hold a colon too: Mei changed the subject from "a" to "Dinner: 7pm".
const NOT_A_NAME = /\b(?:created (?:this )?group|changed (?:the|this)|changed to|added|removed|pinned|security code)\b.*["“]/i;

/**
 * The export as Telegram-shaped JSON. `fileName` is the picked file, whose name
 * usually says who the chat is with.
 */
export function whatsappToExport(text: string, fileName = ''): Raw {
  const entries = entriesOf(text);
  if (entries.length === 0) throw new ExportError('This doesn’t look like a WhatsApp chat export (no messages found).');
  const order = dateOrder(entries.map((e) => e.date));
  if (!order) throw new ExportError('Couldn’t read the dates in this WhatsApp export. Export the chat again and try once more.');

  const messages: Raw[] = [];
  const senders = new Set<string>();
  let groupHint = false;
  let noticeName: string | undefined;

  for (const [i, e] of entries.entries()) {
    const when = { id: i + 1, date: `${dayIn(order, e.date)}T${e.time}` };
    const named = /^([^:\n]{1,120}):(?: |$)([\s\S]*)$/.exec(e.rest);
    const system = (line: string) => {
      if (GROUP_HINT.test(line)) groupHint = true;
      messages.push({ ...when, type: 'service', ...groupEvent(line) });
    };
    if (!named || NOT_A_NAME.test(named[1])) {
      system(clean(e.rest));
      continue;
    }

    const name = personName(named[1]);
    let body = named[2];
    const plain = clean(body);
    const marked = body.startsWith(LRM);
    if (/^messages and calls are end-to-end encrypted/i.test(plain)) {
      // iPhone writes this under the chat's own name: the other person, or the group.
      noticeName ??= name;
      system(plain);
      continue;
    }
    if (DELETED.test(plain)) continue;
    if (name === 'Meta AI') continue;

    const from = { from: shownName(name), from_id: idOf(name) };
    const call = plain.includes('\n') ? null : CALL.exec(plain);
    if (call && (marked || EXACT_CALL.test(plain))) {
      senders.add(name);
      if (/another device/i.test(plain)) continue; // picked up elsewhere: the length isn't known
      messages.push({
        ...when,
        type: 'service',
        action: 'phone_call',
        actor: from.from,
        actor_id: from.from_id,
        duration_seconds: secondsIn(call[1] ?? ''),
      });
      continue;
    }

    let media: Raw | undefined;
    const omitted = OMITTED.exec(body);
    const attached = ATTACHED.exec(body);
    const android = ANDROID_ATTACHED.exec(body);
    if (omitted) {
      media = MEDIA[omitted[1].toLowerCase()] ?? {};
      body = body.slice(0, omitted.index);
      if (media.file) body = body.slice(0, body.lastIndexOf('\n') + 1); // drop the document's own name
    } else if (attached) {
      media = mediaOfFile(attached[1]);
      body = body.slice(0, attached.index);
    } else if (android) {
      media = mediaOfFile(android[1]);
      body = body.slice(android[0].length);
    } else if (/^(?:<Media omitted>|null)$/.test(plain)) {
      media = {}; // Android doesn't say what it was
      body = '';
    } else if (marked && CARD.test(plain)) {
      media = {};
      body = '';
    } else if (marked) {
      system(plain);
      continue;
    }

    const edited = EDITED.test(clean(body));
    if (edited) body = body.replace(/\s*\u200e?<This message was edited>\s*$/, '');
    senders.add(name);
    messages.push({ ...when, type: 'message', ...from, text: textParts(body), ...(edited ? { edited: true } : {}), ...media });
  }

  // The notice sits under a name that never talks: that's a group's name.
  const group = senders.size > 2 || groupHint || (senders.size === 2 && noticeName !== undefined && !senders.has(noticeName));
  const name = noticeName && (group || senders.has(noticeName)) ? noticeName : chatNameFromFile(fileName);
  return {
    ...(name ? { name: group ? name : shownName(name) } : {}),
    type: group ? 'private_group' : 'personal_chat',
    messages,
  };
}
