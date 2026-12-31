import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { pickExportFiles, readExportFiles } from '../src/engine/html-export';
import { isGroup, parseAnyExport, type Chat, type GroupChat } from '../src/engine/parse';
import { CANDIDATES, buildCtx } from '../src/engine/stats';
import { chatNameFromFile, dateOrder, pickChatFile, whatsappToExport } from '../src/engine/whatsapp-export';

// Made-up chats only. U+200E and U+202F are where WhatsApp puts them.
const L = '\u200e';
const S = '\u202f';
const NOTICE = `${L}Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.`;
const ios = (...lines: string[]) => `${lines.join('\r\n')}\r\n`;
const duo = (...lines: string[]) =>
  whatsappToExport(
    ios(`[9/5/26, 12:30:20${S}AM] Mei: ${NOTICE}`, `[14/5/26, 1:02:03${S}PM] Kai: hello`, `[14/5/26, 1:02:09${S}PM] Mei: hi`, ...lines),
  );
const last = (raw: any) => raw.messages[raw.messages.length - 1];
const at = `[15/5/26, 9:00:00${S}AM]`;

describe('iPhone export', () => {
  it('reads dates, 12-hour times and who sent what', () => {
    const chat = parseAnyExport(duo(), 2026) as Chat;
    expect(chat.people).toEqual(['Kai', 'Mei']);
    expect(chat.msgs.map((m) => [m.day, m.hour, m.minute, m.who, m.text])).toEqual([
      ['2026-05-14', 13, 2, 0, 'hello'],
      ['2026-05-14', 13, 2, 1, 'hi'],
    ]);
  });

  it('puts the chat partner second even when they talk more', () => {
    const chat = parseAnyExport(duo(`${at} Mei: a`, `${at} Mei: b`), 2026) as Chat;
    expect(chat.people).toEqual(['Kai', 'Mei']);
  });

  it('turns 12 AM into midnight and 12 PM into noon', () => {
    const raw = duo(`[15/5/26, 12:05:00${S}AM] Kai: a`, `[15/5/26, 12:05:00${S}PM] Kai: b`);
    expect(raw.messages.slice(-2).map((m: any) => m.date)).toEqual(['2026-05-15T00:05:00', '2026-05-15T12:05:00']);
  });

  it('joins messages that run over several lines', () => {
    expect(last(duo(`${at} Kai: one`, '', 'two: 2')).text).toBe('one\n\ntwo: 2');
  });

  it('keeps a pasted chat in another date style inside the message', () => {
    const raw = duo(`${at} Kai: look`, '[2026/05/14 08:00:00] Bob: hey');
    expect(raw.messages).toHaveLength(4);
    expect(last(raw).text).toBe('look\n[2026/05/14 08:00:00] Bob: hey');
    expect(raw.type).toBe('personal_chat');
  });

  it('knows omitted media by kind and keeps captions', () => {
    const kind = (what: string) => (parseAnyExport(duo(`${L}${at} Kai: ${what}`), 2026) as Chat).msgs.at(-1)!;
    expect(kind(`${L}image omitted`)).toMatchObject({ kind: 'photo', text: '' });
    expect(kind(`the view ${L}image omitted`)).toMatchObject({ kind: 'photo', text: 'the view' });
    expect(kind(`${L}video omitted`).kind).toBe('video');
    expect(kind(`${L}video note omitted`).kind).toBe('video_note');
    expect(kind(`${L}sticker omitted`).kind).toBe('sticker');
    expect(kind(`${L}GIF omitted`).kind).toBe('gif');
    expect(kind(`${L}audio omitted`).kind).toBe('voice');
    expect(kind(`plan.pdf • ${L}3 pages ${L}document omitted`)).toMatchObject({ kind: 'file', text: '' });
    expect(kind(`${L}<attached: 00000012-PHOTO-2026-05-15-09-00-00.jpg>`).kind).toBe('photo');
    expect(kind(`${L}<attached: 00000013-STICKER-2026-05-15-09-00-00.webp>`).kind).toBe('sticker');
  });

  it('leaves typed text that looks like media or a call alone', () => {
    const chat = parseAnyExport(duo(`${at} Kai: image omitted`, `${at} Kai: video call later?`), 2026) as Chat;
    expect(chat.msgs.slice(-2).map((m) => [m.kind, m.text])).toEqual([
      ['text', 'image omitted'],
      ['text', 'video call later?'],
    ]);
    expect(chat.calls).toEqual([]);
  });

  it('reads calls and their length', () => {
    const chat = parseAnyExport(
      duo(
        `${at} Mei: ${L}Video call, ${L}38 min`,
        `${at} Kai: ${L}Voice call, ${L}56 sec`,
        `${at} Kai: ${L}Voice call, ${L}1 hr 5 min`,
        `${at} Kai: ${L}Video call, ${L}No answer`,
        `${at} Mei: ${L}Missed voice call, ${L}Tap to call back`,
        `${at} Mei: ${L}Video call, ${L}Answered on another device`,
      ),
      2026,
    ) as Chat;
    expect(chat.calls.map((c) => [c.who, c.duration])).toEqual([
      [1, 2280],
      [0, 56],
      [0, 3900],
      [0, 0],
      [1, 0],
    ]);
    expect(chat.msgs).toHaveLength(2);
  });

  it('marks edited messages and drops the label', () => {
    const chat = parseAnyExport(duo(`${at} Kai: fixed ${L}<This message was edited>`), 2026) as Chat;
    expect(chat.msgs.at(-1)).toMatchObject({ text: 'fixed', edited: true });
  });

  it('skips deleted messages and WhatsApp’s own notices', () => {
    const chat = parseAnyExport(
      duo(
        `${at} Kai: ${L}You deleted this message.`,
        `${at} Mei: ${L}This message was deleted.`,
        `${at} Mei: ${L}Your security code with Mei changed.`,
      ),
      2026,
    ) as Chat;
    expect(chat.msgs).toHaveLength(2);
  });

  it('never counts Meta AI as a person', () => {
    expect(duo(`${at} Meta AI: ${L}Hello`).type).toBe('personal_chat');
  });
});

describe('Android export', () => {
  const raw = whatsappToExport(
    [
      '09/05/2026, 00:30 - Messages and calls are end-to-end encrypted. Only people in this chat can read, listen to, or share them.',
      '14/05/2026, 13:02 - Kai: hello',
      '14/05/2026, 13:03 - Mei: <Media omitted>',
      '14/05/2026, 13:04 - Mei: IMG-20260514-WA0001.jpg (file attached)',
      'look at this',
      '14/05/2026, 13:05 - Mei: PTT-20260514-WA0002.opus (file attached)',
      '14/05/2026, 13:06 - Kai: oops <This message was edited>',
      '14/05/2026, 13:07 - Kai: Voice call, 2 min',
    ].join('\n'),
    'WhatsApp Chat with Mei.txt',
  );

  it('reads messages, media, edits and calls', () => {
    const chat = parseAnyExport(raw, 2026) as Chat;
    expect(chat.people).toEqual(['Kai', 'Mei']);
    expect(chat.msgs.map((m) => [m.who, m.kind, m.text])).toEqual([
      [0, 'text', 'hello'],
      [1, 'other', ''],
      [1, 'photo', 'look at this'],
      [1, 'voice', ''],
      [0, 'text', 'oops'],
    ]);
    expect(chat.msgs.at(-1)!.edited).toBe(true);
    expect(chat.calls.map((c) => c.duration)).toEqual([120]);
  });

  it('reads the US style with am/pm', () => {
    const us = whatsappToExport(`5/14/26, 1:02${S}PM - Kai: hello\n5/15/26, 1:03${S}AM - Mei: hi`);
    expect(us.messages.map((m: any) => m.date)).toEqual(['2026-05-14T13:02:00', '2026-05-15T01:03:00']);
  });
});

describe('groups', () => {
  const g = whatsappToExport(
    ios(
      `[9/5/26, 12:30:20${S}AM] Kopi Gang: ${NOTICE}`,
      `[9/5/26, 12:30:20${S}AM] Kopi Gang: ${L}Mei created this group`,
      `[13/5/26, 9:00:00${S}AM] Kopi Gang: ${L}Mei added Bob and Ann`,
      `[13/5/26, 9:00:00${S}AM] Kopi Gang: ${L}Ann left`,
      `[14/5/26, 9:00:00${S}AM] Mei: hello`,
      `[14/5/26, 9:00:01${S}AM] ~${S}Bob: hi @\u2068Mei\u2069 !`,
      `[14/5/26, 9:00:02${S}AM] \u202a+65 9123 4567\u202c: yo`,
    ),
    'WhatsApp Chat - Kopi Gang.zip',
  );
  const chat = parseAnyExport(g, 2026) as GroupChat;

  it('finds the title, the members, joins and leaves', () => {
    expect(isGroup(chat)).toBe(true);
    expect(chat.title).toBe('Kopi Gang');
    expect(chat.members).toHaveLength(3);
    expect([chat.joins, chat.leaves]).toEqual([2, 1]);
  });

  it('shows only the last digits of an unsaved number', () => {
    expect(chat.members).toContain('…4567');
    expect(chat.members.join()).not.toContain('9123');
  });

  it('reads mentions', () => {
    const m = chat.msgs.find((x) => x.who === chat.members.indexOf('Bob'))!;
    expect(m.text).toBe('hi @Mei !');
    expect(m.tagged).toEqual([chat.members.indexOf('Mei')]);
  });

  it('is a group even when only two members talk', () => {
    const two = whatsappToExport(ios(`${at} Kopi Gang: ${NOTICE}`, `${at} Mei: a`, `${at} Bob: b`));
    expect(two).toMatchObject({ type: 'private_group', name: 'Kopi Gang' });
  });

  it('counts an Android rename with a colon in it as a system line', () => {
    const a = whatsappToExport(
      ['1/5/26, 10:00 - Mei: a', '2/5/26, 10:00 - Bob: b', '3/5/26, 10:00 - Mei changed the subject from "x" to "Dinner: 7pm"'].join('\n'),
      'WhatsApp Chat with Dinner.txt',
    );
    expect((parseAnyExport(a, 2026) as GroupChat).titleChanges).toBe(1);
    expect((parseAnyExport(a, 2026) as GroupChat).members).toHaveLength(2);
  });
});

describe('date order', () => {
  it('uses a day past 12 when there is one', () => {
    expect(
      dateOrder([
        [1, 2, 26],
        [14, 2, 26],
      ]),
    ).toBe('dmy');
    expect(
      dateOrder([
        [1, 2, 26],
        [2, 14, 26],
      ]),
    ).toBe('mdy');
    expect(
      dateOrder([
        [2026, 2, 1],
        [2026, 2, 14],
      ]),
    ).toBe('ymd');
    expect(
      dateOrder([
        [26, 2, 1],
        [26, 3, 14],
        [26, 4, 2],
      ]),
    ).toBe('ymd');
  });
  it('otherwise picks the order where time runs forwards, then day first', () => {
    expect(
      dateOrder([
        [1, 9, 26],
        [2, 3, 26],
        [3, 1, 26],
      ]),
    ).toBe('mdy');
    expect(dateOrder([[1, 5, 26]])).toBe('dmy');
    expect(dateOrder([[40, 40, 26]])).toBeUndefined();
  });
});

describe('picking and unzipping', () => {
  const text = ios(`${at} Kai: hello`, `${at} Mei: hi`);
  const zipOf = (files: Record<string, string>, name = 'WhatsApp Chat - Mei.zip') =>
    new File([zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))) as BlobPart], name);

  it('reads the chat out of a zip, past any media', async () => {
    const raw: any = await readExportFiles([zipOf({ '00000001-PHOTO.jpg': 'x'.repeat(5000), 'notes.txt': 'no', '_chat.txt': text })]);
    expect(raw).toMatchObject({ name: 'Mei', type: 'personal_chat' });
    expect(raw.messages).toHaveLength(2);
  });

  it('reads a loose or unzipped txt', async () => {
    expect(((await readExportFiles([new File([text], '_chat.txt')])) as any).messages).toHaveLength(2);
  });

  it('still prefers a Telegram export', () => {
    const files = [new File([''], 'notes.txt'), new File([''], 'result.json')];
    expect(pickExportFiles(files).kind).toBe('json');
  });

  it('explains a zip with no chat, a broken zip and a random txt', async () => {
    await expect(readExportFiles([zipOf({ 'result.json': '{}' })])).rejects.toThrow(/no WhatsApp chat in that zip/);
    await expect(readExportFiles([new File(['nope'], 'a.zip')])).rejects.toThrow(/Couldn’t open that zip/);
    await expect(readExportFiles([new File(['shopping list'], 'a.txt')])).rejects.toThrow(/doesn’t look like a WhatsApp/);
  });

  it('finds the chat file and the name', () => {
    expect(pickChatFile(['__MACOSX/_chat.txt', 'a.txt', 'x/_chat.txt'])).toBe('x/_chat.txt');
    expect(pickChatFile(['a.txt', 'b.txt'])).toBeUndefined();
    expect(chatNameFromFile('WhatsApp Chat with Mei (1).txt')).toBe('Mei');
    expect(chatNameFromFile('_chat.txt')).toBeUndefined();
  });
});

it('counts voice notes when the export has no lengths', () => {
  const chat = parseAnyExport(duo(...Array.from({ length: 4 }, () => `${at} Mei: ${L}audio omitted`)), 2026) as Chat;
  const slide = CANDIDATES.map((c) => c(buildCtx(chat, 'nice'))).find((s) => s?.id === 'voice-notes')!;
  expect([slide.big, slide.title]).toEqual(['4', 'voice notes sent']);
});
