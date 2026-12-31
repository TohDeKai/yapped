// Reads Telegram's HTML chat export (messages.html, messages2.html, ...) into the
// same shape as result.json, so parseAnyExport and the stats don't need to know.
// Two flavours exist: Telegram Desktop's and the Mac App Store app's. They share
// the markup below and differ in dates, sender ids, reactions and calls.
// Runs in the browser with DOMParser; nothing is uploaded.

import { ExportError, checkExportSize } from './parse';
import { pickChatFile, whatsappToExport } from './whatsapp-export';
import { textFromZip } from './zip';

type Raw = Record<string, any>;

/** One file the person picked or dropped. File fits this. */
export interface PickedFile {
  name: string;
  size: number;
  text(): Promise<string>;
}

// Downloads and copies can rename a page "messages (1).html"; the number after "messages" is what counts.
const PAGE = /(?:^|[^a-z])messages(\d*)(?: ?\(\d+\))?\.html?$/i;

/**
 * Which of the picked files to read: result.json if it's there, otherwise the
 * HTML pages in order, otherwise a WhatsApp zip or txt. Says which page is
 * missing when there's a gap.
 */
export function pickExportFiles<F extends PickedFile>(
  files: F[],
): { kind: 'json'; file: F } | { kind: 'html'; pages: F[] } | { kind: 'whatsapp'; file: F } {
  const json =
    files.find((f) => /^result\.json$/i.test(f.name)) ?? (files.length === 1 && /\.json$/i.test(files[0].name) ? files[0] : undefined);
  if (json) return { kind: 'json', file: json };
  const pages = files
    .map((f) => ({ f, n: PAGE.exec(f.name) }))
    .filter((p): p is { f: F; n: RegExpExecArray } => p.n !== null)
    .map(({ f, n }) => ({ f, i: n[1] ? Number(n[1]) : 1 }))
    .sort((a, b) => a.i - b.i);
  if (pages.length === 0) {
    const chat = pickChatFile(files.map((f) => f.name));
    const whatsapp = files.find((f) => f.name === chat) ?? files.find((f) => /\.zip$/i.test(f.name));
    if (whatsapp) return { kind: 'whatsapp', file: whatsapp };
    // Another HTML file, such as the encrypted export's "Telegram Export.html": read it so the error can explain.
    const html = files.find((f) => /\.html?$/i.test(f.name));
    if (html) return { kind: 'html', pages: [html] };
    // A lone file with another name: try it as JSON so the usual error explains.
    if (files.length === 1) return { kind: 'json', file: files[0] };
    throw new ExportError('Couldn’t find a chat in there. Drop the folder Telegram made, or WhatsApp’s zip.');
  }
  const seen = new Set(pages.map((p) => p.i));
  const last = pages[pages.length - 1].i;
  for (let i = 1; i <= last; i++) {
    if (!seen.has(i))
      throw new ExportError(
        `${i === 1 ? 'messages.html' : `messages${i}.html`} is missing. Add every messages file from the export folder.`,
      );
  }
  return { kind: 'html', pages: pages.map((p) => p.f) };
}

// ---------- dates ----------

const ENGLISH_MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
// The Mac app writes month names in its own language. Learn the common ones from Intl.
const LOCALES = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'ru', 'uk', 'pl', 'tr', 'id', 'ms', 'sv', 'da', 'nb', 'fi', 'cs', 'ro', 'hu'];
let monthTable: Map<string, number> | undefined;
function monthOf(name: string): number | undefined {
  if (!monthTable) {
    monthTable = new Map(ENGLISH_MONTHS.map((m, i) => [m, i]));
    for (const loc of LOCALES) {
      try {
        const long = new Intl.DateTimeFormat(loc, { month: 'long', timeZone: 'UTC' });
        // "1 января" (genitive) can differ from "январь".
        const withDay = new Intl.DateTimeFormat(loc, { month: 'long', day: 'numeric', timeZone: 'UTC' });
        for (let i = 0; i < 12; i++) {
          const d = new Date(Date.UTC(2026, i, 1));
          const names = [
            long.format(d),
            ...withDay
              .formatToParts(d)
              .filter((p) => p.type === 'month')
              .map((p) => p.value),
          ];
          for (const n of names) {
            const k = n.toLowerCase().replace(/\.$/, '');
            if (!monthTable.has(k)) monthTable.set(k, i);
          }
        }
      } catch {
        // A browser without that locale: skip it.
      }
    }
  }
  return monthTable.get(name.toLowerCase().replace(/\.$/, ''));
}

const pad = (n: number | string) => String(n).padStart(2, '0');

/**
 * A date title from either app, as the export's local 'YYYY-MM-DDTHH:MM:SS' and,
 * when the title carries a UTC offset (Telegram Desktop), the Unix time.
 *   Desktop: "18.12.2026 15:45:33 UTC+08:00"
 *   Mac:     "18 December 2026, 15:45:33"
 */
export function readDate(title: string): { date: string; unix?: number } | undefined {
  const t = title.trim();
  const desk = /^(\d{1,2})\.(\d{1,2})\.(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*UTC([+-])(\d{1,2}):?(\d{2}))?/.exec(t);
  if (desk) {
    const [, d, mo, y, h, mi, s = '0', sign, oh, om] = desk;
    const date = `${y}-${pad(mo)}-${pad(d)}T${pad(h)}:${mi}:${pad(s)}`;
    if (!sign) return { date };
    const offset = (sign === '-' ? -1 : 1) * (Number(oh) * 60 + Number(om));
    return { date, unix: Date.parse(`${date}Z`) / 1000 - offset * 60 };
  }
  const mac = /^(\d{1,2})\.?\s+([\p{L}.]+)\s+(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp]\.?[Mm]\.?)?/u.exec(t);
  if (mac) {
    const [, d, name, y, h, mi, s = '0', ampm] = mac;
    const m = monthOf(name);
    if (m === undefined) return undefined;
    let hour = Number(h);
    if (ampm) hour = (hour % 12) + (/^p/i.test(ampm) ? 12 : 0);
    return { date: `${y}-${pad(m + 1)}-${pad(d)}T${pad(hour)}:${mi}:${pad(s)}` };
  }
  return undefined;
}

/** "18 December 2026" day separators (Mac service messages), as 'YYYY-MM-DD'. */
function readDay(text: string): string | undefined {
  const m = /^(\d{1,2})\.?\s+([\p{L}.]+)\s+(\d{4})$/u.exec(text.trim());
  if (!m) return undefined;
  const month = monthOf(m[2]);
  return month === undefined ? undefined : `${m[3]}-${pad(month + 1)}-${pad(m[1])}`;
}

// ---------- messages ----------

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
const textOf = (el: Element | null | undefined) => tidy(el?.textContent ?? '');

/** A message's text with line breaks, plus @mentions as entities (for group tags). */
function messageText(el: Element): string | (string | Raw)[] {
  const parts: (string | Raw)[] = [];
  const walk = (n: Node) => {
    if (n.nodeType === 3) parts.push(n.nodeValue ?? '');
    else if (n.nodeType === 1) {
      const e = n as Element;
      if (e.tagName === 'BR') parts.push('\n');
      else if (e.tagName === 'A' && /^@\w+$/.test(e.textContent ?? '')) parts.push({ type: 'mention', text: e.textContent });
      else e.childNodes.forEach(walk);
    }
  };
  el.childNodes.forEach(walk);
  // The exporter indents with newlines around tags; trim those, keep <br> breaks.
  const joined = parts.every((p) => typeof p === 'string');
  if (joined) return (parts as string[]).join('').replace(/^\s+|\s+$/g, '');
  if (typeof parts[0] === 'string') parts[0] = parts[0].replace(/^\s+/, '');
  const last = parts.length - 1;
  if (typeof parts[last] === 'string') parts[last] = (parts[last] as string).replace(/\s+$/, '');
  return parts.filter((p) => p !== '');
}

/** Desktop's forward header: the name, then the original date in a span. */
function forwardName(fwd: Element): string {
  const name = fwd.querySelector(':scope > .from_name');
  if (!name) return '';
  return tidy(
    [...name.childNodes]
      .filter((n) => n.nodeType === 3)
      .map((n) => n.nodeValue)
      .join(''),
  ).replace(/\svia @\S+$/, '');
}

const DURATION = /(?:(\d+):)?(\d{1,2}):(\d{2})/;
function durationOf(status: string): number | undefined {
  const m = DURATION.exec(status);
  if (!m) return undefined;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** Media fields as result.json has them, from the .media_wrap block. */
function mediaOf(body: Element): Raw {
  const wrap = body.querySelector(':scope > .media_wrap, :scope > .forwarded > .media_wrap');
  if (!wrap) return {};
  if (wrap.querySelector('.sticker, .sticker_wrap')) return { media_type: 'sticker' };
  if (wrap.querySelector('.animated_wrap')) return { media_type: 'animation' };
  if (wrap.querySelector('.video_file_wrap')) return { media_type: 'video_file' };
  if (wrap.querySelector('.photo_wrap, img.photo')) return { photo: 'photo' };
  const media = wrap.querySelector('.media');
  if (!media) return {};
  const title = textOf(media.querySelector('.title'));
  const status = textOf(media.querySelector('.status'));
  const has = (c: string) => media.classList.contains(c);
  if (/^sticker\b/i.test(title)) {
    const emoji = title.replace(/^sticker\s*/i, '') || status.split(',')[0].trim();
    return { media_type: 'sticker', ...(emoji && !/\d\s*[KMG]?B$/i.test(emoji) ? { sticker_emoji: emoji } : {}) };
  }
  if (has('media_voice_message') || /^voice message/i.test(title))
    return { media_type: 'voice_message', duration_seconds: durationOf(status) };
  if (/^video message/i.test(title)) return { media_type: 'video_message', duration_seconds: durationOf(status) };
  if (/^(animation|gif)\b/i.test(title)) return { media_type: 'animation' };
  if (has('media_audio_file')) return { media_type: 'audio_file', duration_seconds: durationOf(status) };
  if (has('media_video')) return { media_type: 'video_file' };
  if (has('media_photo')) return { photo: 'photo' };
  if (has('media_file')) return { file: title || 'file' };
  // Locations, contacts, polls and the like: counted as "other".
  return { media_type: 'other' };
}

/** Desktop calls are messages with a media_call block: "Outgoing (93 seconds)". */
function deskCall(body: Element): number | undefined {
  const media = body.querySelector(':scope > .media_wrap .media_call');
  if (!media) return undefined;
  const s = /\((\d+) seconds?\)/.exec(textOf(media.querySelector('.status')));
  return s ? Number(s[1]) : 0;
}

/** Mac calls are service lines: "Outgoing Call (12 sec)", "Incoming Video Call (3 min)", "Missed Call". */
function macCall(text: string): { out: boolean; duration: number } | undefined {
  const m = /^(incoming|outgoing|missed|canceled|cancelled|declined|busy)\s+(?:video\s+)?call\b(?:\s*\(([^)]*)\))?/i.exec(text);
  if (!m) return undefined;
  const out = /^(outgoing|canceled|cancelled)$/i.test(m[1]);
  let duration = 0;
  for (const [, n, unit] of (m[2] ?? '').matchAll(/(\d+)\s*(h|hr|hour|min|m|sec|s)\w*/gi)) {
    const u = unit.toLowerCase();
    duration += Number(n) * (u.startsWith('h') ? 3600 : u.startsWith('m') ? 60 : 1);
  }
  return { out, duration };
}

export const ENCRYPTED = 'This export is encrypted, so Yapped can’t read it. Export again with Encrypt Export turned off.';

const GROUP_HINT =
  /\b(created group|joined (the )?group|invited|removed|left the group|changed group (title|name)|converted .* supergroup)\b/i;

interface Sender {
  id: string;
  name: string;
  via: boolean; // posted through an inline bot
}

/**
 * Turns the pages' HTML into a result.json-shaped object for parseAnyExport.
 * `parse` defaults to the browser's DOMParser.
 */
export function htmlToExport(
  pages: string[],
  parse: (html: string) => Document = (h) => new DOMParser().parseFromString(h, 'text/html'),
): Raw {
  const messages: Raw[] = [];
  const calls: { at: number; out: boolean; duration: number }[] = [];
  const names = new Map<string, string>(); // name -> id, for reactions and service actors
  let chatName = '';
  let sender: Sender | undefined;
  let lastDate: { date: string; unix?: number } | undefined;
  let groupHint = false;
  let looked = false;

  for (const html of pages) {
    const doc = parse(html);
    if (doc.getElementById('tgx-config')) throw new ExportError(ENCRYPTED);
    if (!chatName) chatName = textOf(doc.querySelector('.page_header .name, .page_header .text.bold, .page_header .text'));
    for (const node of doc.querySelectorAll('.history > .message, .page_body .message')) {
      looked = true;
      const cls = node.classList;
      const body = node.querySelector(':scope > .body');
      if (!body) continue;
      if (cls.contains('service')) {
        const text = textOf(body);
        const day = readDay(text);
        if (day) {
          if (!lastDate || lastDate.date.slice(0, 10) < day) lastDate = { date: `${day}T00:00:00` };
          continue;
        }
        if (!lastDate) continue;
        const call = macCall(text);
        if (call) {
          calls.push({ at: messages.length, ...call });
          messages.push({
            type: 'service',
            action: 'phone_call',
            pending: true,
            date: lastDate.date,
            ...(lastDate.unix ? { date_unixtime: String(lastDate.unix) } : {}),
          });
          continue;
        }
        if (GROUP_HINT.test(text)) groupHint = true;
        messages.push({
          type: 'service',
          ...serviceAction(text, names),
          date: lastDate.date,
          ...(lastDate.unix ? { date_unixtime: String(lastDate.unix) } : {}),
        });
        continue;
      }
      if (!cls.contains('default')) continue;
      const when = readDate(body.querySelector(':scope > .date')?.getAttribute('title') ?? '');
      if (!when)
        throw new ExportError(
          'Couldn’t read the dates in this export. Set Telegram’s language to English, export again and try once more.',
        );
      lastDate = when;

      if (!cls.contains('joined') || !sender) {
        const nameEl = body.querySelector(':scope > .from_name');
        const viaBot = /\svia @\S+$/.exec(textOf(nameEl));
        const name = textOf(nameEl).replace(/\svia @\S+$/, '') || 'Deleted Account';
        // The Mac app names the profile picture after the user id: photos/author_27130015.jpg.
        const pic = node.querySelector(':scope > .userpic_wrap img')?.getAttribute('src') ?? '';
        const uid = /(?:author|userpic)_?(\d+)\.\w+$/.exec(pic)?.[1];
        const id = uid ? `user${uid}` : (names.get(name) ?? `name:${name}`);
        if (!names.has(name)) names.set(name, id);
        sender = { id, name, via: viaBot !== null };
      }
      const s = sender;
      const id = Number(/^message(-?\d+)$/.exec(node.id)?.[1] ?? 0);
      const base: Raw = {
        id,
        type: 'message',
        date: when.date,
        ...(when.unix !== undefined ? { date_unixtime: String(when.unix) } : {}),
        from: s.name,
        from_id: s.id,
      };

      const callSeconds = deskCall(body);
      if (callSeconds !== undefined) {
        messages.push({ ...base, type: 'service', action: 'phone_call', actor: s.name, actor_id: s.id, duration_seconds: callSeconds });
        continue;
      }

      const replyLink = body.querySelector(':scope > .reply_to a');
      const replyTo =
        /(\d+)\)?\s*;?\s*$/.exec(replyLink?.getAttribute('onclick') ?? '')?.[1] ??
        /(\d+)$/.exec(replyLink?.getAttribute('href') ?? '')?.[1];
      const fwdMac = body.querySelector(':scope > .forwarded_from');
      const fwdDesk = body.querySelector(':scope > .forwarded.body');
      const forwarded = fwdMac
        ? textOf(fwdMac).replace(/^forwarded from\s*/i, '')
        : fwdDesk
          ? forwardName(fwdDesk) || 'someone'
          : undefined;
      const textEl = body.querySelector(':scope > .text') ?? fwdDesk?.querySelector(':scope > .text');

      const reactions: Raw[] = [];
      for (const r of body.querySelectorAll('.reactions .reaction')) {
        const emoji = textOf(r.querySelector('.emoji')) || '❓';
        const who = [...r.querySelectorAll('.userpics [title]')].map((u) => u.getAttribute('title') ?? '');
        const count = Number(textOf(r.querySelector('.count'))) || who.length || 1;
        reactions.push({ emoji, count, recent: who.map((n) => ({ from: n, name: n })) });
      }

      messages.push({
        ...base,
        text: textEl ? messageText(textEl) : '',
        ...mediaOf(body),
        ...(replyTo ? { reply_to_message_id: Number(replyTo) } : {}),
        ...(forwarded !== undefined ? { forwarded_from: forwarded } : {}),
        ...(reactions.length ? { reactions } : {}),
        ...(body.querySelector('.bot_buttons_table') ? { inline_bot_buttons: [[{}]] } : {}),
        ...(s.via ? { via_bot: true } : {}),
      });
    }
  }
  if (!looked) throw new ExportError('This doesn’t look like a Telegram export (no messages found).');

  const people = new Map<string, string>();
  for (const m of messages) if (m.type === 'message' && !people.has(m.from_id)) people.set(m.from_id, m.from);
  const group = groupHint || people.size > 2;

  // Reaction names become ids. The Mac app only gives counts: in a 1-on-1 chat
  // the reaction is almost always the other person's.
  for (const m of messages) {
    if (!m.reactions) continue;
    for (const r of m.reactions) {
      if (r.recent.length)
        r.recent = r.recent.map((x: Raw) => ({ from: x.name, from_id: names.get(x.name) })).filter((x: Raw) => x.from_id);
      else if (!group && people.size === 2) {
        const other = [...people.keys()].find((id) => id !== m.from_id);
        if (other) r.recent = [{ from: people.get(other), from_id: other }];
      }
    }
  }

  // Mac calls say Incoming/Outgoing from the exporter's side. The chat is named
  // after the other person, so the exporter is whoever isn't.
  const them = [...people.entries()].find(([, n]) => n === chatName)?.[0];
  const me = [...people.keys()].find((id) => id !== them);
  for (const c of calls) {
    const m = messages[c.at];
    delete m.pending;
    const actor = c.out ? me : them;
    if (!actor || group) {
      m.action = 'other';
      continue;
    }
    m.actor_id = actor;
    m.actor = people.get(actor);
    m.duration_seconds = c.duration;
  }

  return { name: chatName || undefined, type: group ? 'private_group' : 'personal_chat', messages };
}

/** Group service lines, Desktop wording: "Kai invited Sam", "Kai pinned this message". */
const SERVICE: [RegExp, string][] = [
  [/ pinned /, 'pin_message'],
  [/ joined (the )?group/, 'join_group_by_link'],
  [/ invited /, 'invite_members'],
  [/ removed (?!group photo)/, 'remove_members'],
  [/ left the group/, 'remove_members'],
  [/ changed group (title|name)/, 'edit_group_title'],
];
function serviceAction(text: string, names: Map<string, string>): Raw {
  for (const [re, action] of SERVICE) {
    const m = re.exec(text);
    if (!m || m.index === 0) continue;
    const actor = text.slice(0, m.index).trim();
    const rest = text.slice(m.index + m[0].length).trim();
    const out: Raw = { action, actor_id: names.get(actor) };
    if (action === 'invite_members') out.members = rest.split(/,\s*|\s+and\s+/);
    if (action === 'remove_members') out.members = [/left/.test(m[0]) ? actor : rest];
    return out;
  }
  return { action: 'other' };
}

/**
 * Reads whatever the person picked or dropped (result.json, or the HTML pages)
 * into a result.json-shaped object for parseAnyExport.
 */
export async function readExportFiles(files: PickedFile[], parse?: (html: string) => Document): Promise<unknown> {
  if (files.length === 0) throw new ExportError('No file there. Drop Telegram’s export folder or WhatsApp’s zip.');
  const picked = pickExportFiles(files);
  if (picked.kind === 'json') {
    checkExportSize(picked.file.size);
    return JSON.parse(await picked.file.text());
  }
  if (picked.kind === 'whatsapp') {
    const { file } = picked;
    if (!/\.zip$/i.test(file.name)) {
      checkExportSize(file.size);
      return whatsappToExport(await file.text(), file.name);
    }
    const text = await textFromZip(file as unknown as Blob, pickChatFile);
    if (text === undefined)
      throw new ExportError('There’s no WhatsApp chat in that zip. If it’s from Telegram, unzip it first and drop in the folder.');
    return whatsappToExport(text, file.name);
  }
  checkExportSize(picked.pages.reduce((n, f) => n + f.size, 0));
  return htmlToExport(await Promise.all(picked.pages.map((f) => f.text())), parse);
}
