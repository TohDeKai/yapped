// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToExport, pickExportFiles, readDate, readExportFiles } from '../src/engine/html-export';
import { ExportError, MAX_EXPORT_MB, isGroup, parseAnyExport } from '../src/engine/parse';
import { fakeFile, messageHtml, pageHtml, serviceHtml, type HtmlMsg } from './html-fixtures';

const desk = (chat: string, msgs: (HtmlMsg | string)[]) =>
  pageHtml(
    chat,
    msgs.map((m) => (typeof m === 'string' ? m : messageHtml(m, false))),
    false,
  );
const mac = (chat: string, msgs: (HtmlMsg | string)[]) =>
  pageHtml(
    chat,
    msgs.map((m) => (typeof m === 'string' ? m : messageHtml(m, true))),
    true,
  );
const msgsOf = (raw: any) => raw.messages.filter((m: any) => m.type === 'message');

describe('pickExportFiles', () => {
  it('orders the pages messages, messages2, ..., messages10', () => {
    const files = [
      'messages10.html',
      'messages2.html',
      'messages.html',
      ...Array.from({ length: 7 }, (_, i) => `messages${i + 3}.html`),
    ].map((n) => fakeFile(n, ''));
    const picked = pickExportFiles(files);
    expect(picked.kind).toBe('html');
    if (picked.kind === 'html')
      expect(picked.pages.map((f) => f.name).slice(0, 3)).toEqual(['messages.html', 'messages2.html', 'messages3.html']);
    if (picked.kind === 'html') expect(picked.pages.at(-1)!.name).toBe('messages10.html');
  });

  it('still knows a page renamed by a download', () => {
    const picked = pickExportFiles(['messages2 (1).html', 'messages (1).html'].map((n) => fakeFile(n, '')));
    expect(picked.kind === 'html' && picked.pages.map((f) => f.name)).toEqual(['messages (1).html', 'messages2 (1).html']);
  });

  it('names a missing page', () => {
    expect(() => pickExportFiles(['messages.html', 'messages3.html'].map((n) => fakeFile(n, '')))).toThrow(/messages2\.html is missing/);
    expect(() => pickExportFiles([fakeFile('messages2.html', '')])).toThrow(/messages\.html is missing/);
  });

  it('prefers result.json, and ignores the folder’s other files', () => {
    const picked = pickExportFiles(['style.css', 'messages.html', 'result.json'].map((n) => fakeFile(n, '')));
    expect(picked).toMatchObject({ kind: 'json', file: { name: 'result.json' } });
    expect(pickExportFiles([fakeFile('style.css', ''), fakeFile('messages.html', '')])).toMatchObject({
      kind: 'html',
      pages: [{ name: 'messages.html' }],
    });
  });

  it('reads a single renamed file by its extension', () => {
    expect(pickExportFiles([fakeFile('chat (1).json', '')]).kind).toBe('json');
    expect(pickExportFiles([fakeFile('chat.html', '')]).kind).toBe('html');
  });

  it('reads a lone HTML file of another name, so an encrypted export can be explained', () => {
    expect(pickExportFiles([fakeFile('Telegram Export.html', ''), fakeFile('a.js', '')])).toMatchObject({
      kind: 'html',
      pages: [{ name: 'Telegram Export.html' }],
    });
  });

  it('explains when nothing in a folder is an export', () => {
    expect(() => pickExportFiles([fakeFile('a.css', ''), fakeFile('b.js', '')])).toThrow(ExportError);
  });
});

describe('readDate', () => {
  it('reads Telegram Desktop dates, with their UTC offset', () => {
    expect(readDate('06.01.2025 17:10:01 UTC+08:00')).toEqual({
      date: '2025-01-06T17:10:01',
      unix: Date.parse('2025-01-06T09:10:01Z') / 1000,
    });
    expect(readDate('31.12.2026 23:59:59 UTC-05:00')!.unix).toBe(Date.parse('2027-01-01T04:59:59Z') / 1000);
  });

  it('reads Mac App Store dates in English and other languages', () => {
    expect(readDate('31 January 2026, 23:50:26')).toEqual({ date: '2026-01-31T23:50:26' });
    expect(readDate('5 März 2026, 09:05:00')).toEqual({ date: '2026-03-05T09:05:00' });
    expect(readDate('5 March 2026, 9:05 PM')).toEqual({ date: '2026-03-05T21:05:00' });
  });

  it('gives up on dates it can’t read', () => {
    expect(readDate('yesterday')).toBeUndefined();
    expect(readDate('5 Blorb 2026, 09:05:00')).toBeUndefined();
  });
});

describe('htmlToExport: Telegram Desktop', () => {
  const page1 = desk('Sam', [
    serviceHtml('6 January 2026', -1),
    { id: 10, from: 'Kai', at: '2026-01-06T10:00:00', text: 'hello<br>there' },
    { id: 11, from: 'Kai', at: '2026-01-06T10:00:30', text: 'u up?', joined: true },
    { id: 12, from: 'Sam', at: '2026-01-06T10:05:00', text: 'yes', replyTo: 11, reactions: [['❤', ['Kai']]] },
  ]);
  const page2 = desk('Sam', [
    {
      id: 13,
      from: 'Sam',
      at: '2026-01-06T10:06:00',
      joined: true,
      media:
        '<div class="media clearfix pull_left media_photo"><div class="body"><div class="title bold">Sticker</div><div class="status details">😂, 30.1 KB</div></div></div>',
    },
    {
      id: 14,
      from: 'Kai',
      at: '2026-01-06T10:07:00',
      media:
        '<div class="media clearfix pull_left media_voice_message"><div class="body"><div class="title bold">Voice message</div><div class="status details">00:42, 80 KB</div></div></div>',
    },
    {
      id: 15,
      from: 'Kai',
      at: '2026-01-06T11:00:00',
      media:
        '<div class="media clearfix pull_left media_call success"><div class="body"><div class="title bold">Sam</div><div class="status details">Outgoing (93 seconds)</div></div></div>',
    },
    { id: 16, from: 'Sam', at: '2026-01-06T12:00:00', text: 'look', forwardedFrom: 'Some Channel' },
    {
      id: 17,
      from: 'Sam',
      at: '2026-01-06T12:01:00',
      joined: true,
      media:
        '<div class="media clearfix pull_left media_video"><div class="body"><div class="title bold">Video message</div><div class="status details">00:12, 1 MB</div></div></div>',
    },
  ]);
  const raw = htmlToExport([page1, page2]) as any;

  it('reads every message across pages, with the chat partner’s name', () => {
    expect(raw.name).toBe('Sam');
    expect(raw.type).toBe('personal_chat');
    expect(msgsOf(raw).map((m: any) => m.id)).toEqual([10, 11, 12, 13, 14, 16, 17]);
  });

  it('carries the sender into joined messages', () => {
    expect(msgsOf(raw).map((m: any) => m.from)).toEqual(['Kai', 'Kai', 'Sam', 'Sam', 'Kai', 'Sam', 'Sam']);
  });

  it('keeps text, line breaks, replies, forwards and exact times', () => {
    const [a, , c, , , f] = msgsOf(raw);
    expect(a.text).toBe('hello\nthere');
    expect(a.date).toBe('2026-01-06T10:00:00');
    expect(a.date_unixtime).toBe(String(Date.parse('2026-01-06T02:00:00Z') / 1000));
    expect(c.reply_to_message_id).toBe(11);
    expect(f.forwarded_from).toBe('Some Channel');
    expect(f.text).toBe('look');
  });

  it('knows who reacted', () => {
    expect(msgsOf(raw)[2].reactions).toEqual([{ emoji: '❤', count: 1, recent: [{ from: 'Kai', from_id: msgsOf(raw)[0].from_id }] }]);
  });

  it('reads stickers, voice notes and video notes', () => {
    const m = msgsOf(raw);
    expect(m[3]).toMatchObject({ media_type: 'sticker', sticker_emoji: '😂' });
    expect(m[4]).toMatchObject({ media_type: 'voice_message', duration_seconds: 42 });
    expect(m[6]).toMatchObject({ media_type: 'video_message', duration_seconds: 12 });
  });

  it('turns call messages into calls', () => {
    const call = raw.messages.find((m: any) => m.action === 'phone_call');
    expect(call).toMatchObject({ type: 'service', actor: 'Kai', duration_seconds: 93 });
  });

  it('feeds the usual parser, with "you" first', () => {
    const chat = parseAnyExport(raw, 2026);
    expect(isGroup(chat)).toBe(false);
    if (isGroup(chat)) return;
    expect(chat.people).toEqual(['Kai', 'Sam']);
    expect(chat.msgs).toHaveLength(7);
    expect(chat.calls).toEqual([{ who: 0, ts: new Date('2026-01-06T03:00:00Z'), duration: 93 }]);
    expect(chat.msgs[2].reactions).toEqual([{ emoji: '❤', by: 0 }]);
    expect(chat.msgs.map((m) => m.kind)).toEqual(['text', 'text', 'text', 'sticker', 'voice', 'text', 'video_note']);
  });

  it('spots a group by its members, and keeps @mentions', () => {
    const g = htmlToExport([
      desk('Hiking crew', [
        { id: 1, from: 'Kai', at: '2026-02-01T09:00:00', text: 'hi <a href="https://t.me/sam_lee">@sam_lee</a>' },
        { id: 2, from: 'Sam', at: '2026-02-01T09:01:00', text: 'yo' },
        { id: 3, from: 'Ana', at: '2026-02-01T09:02:00', text: 'hey', extra: '<table class="bot_buttons_table"></table>' },
      ]),
    ]) as any;
    expect(g.type).toBe('private_group');
    expect(msgsOf(g)[0].text).toEqual(['hi ', { type: 'mention', text: '@sam_lee' }]);
    const chat = parseAnyExport(g, 2026);
    expect(isGroup(chat) && chat.title).toBe('Hiking crew');
    expect(isGroup(chat) && chat.msgs[0].tagged).toEqual([1]);
  });
});

describe('htmlToExport: group service lines', () => {
  it('counts joins, leaves, title changes and pins', () => {
    const raw = htmlToExport([
      desk('Crew', [
        { id: 1, from: 'Kai', at: '2026-03-01T09:00:00', text: 'a' },
        { id: 2, from: 'Sam', at: '2026-03-01T09:01:00', text: 'b' },
        serviceHtml('Kai invited Ana and Bo', 3),
        serviceHtml('Sam pinned this message', 4),
        serviceHtml('Bo left the group', 5),
        serviceHtml('Kai changed group title to «Crew»', 6),
        { id: 7, from: 'Ana', at: '2026-03-01T09:05:00', text: 'c' },
      ]),
    ]);
    const chat = parseAnyExport(raw, 2026);
    if (!isGroup(chat)) throw new Error('expected a group');
    expect([chat.joins, chat.leaves, chat.titleChanges]).toEqual([2, 1, 1]);
    expect(chat.pins[chat.members.indexOf('Sam')]).toBe(1);
  });
});

describe('htmlToExport: Mac App Store app', () => {
  const raw = htmlToExport([
    mac('Sam', [
      serviceHtml('31 January 2026'),
      { id: 100, from: 'Kai', uid: 111, at: '2026-01-31T23:50:26', text: 'hey' },
      { id: 101, from: 'Sam', uid: 222, at: '2026-01-31T23:51:00', text: 'hi', reactions: [['😂', 1]] },
      serviceHtml('1 February 2026'),
      serviceHtml('Outgoing Call (3 min)'),
      serviceHtml('Missed Call'),
      {
        id: 102,
        from: 'Sam',
        uid: 222,
        at: '2026-02-01T12:00:00',
        media: '<div class="media clearfix pull_left media_photo"><div class="body"><div class="title bold">Sticker 🙂</div></div></div>',
      },
      {
        id: 103,
        from: 'Sam',
        uid: 222,
        at: '2026-02-01T12:01:00',
        joined: true,
        media:
          '<div class="media clearfix pull_left media_video"><div class="body"><div class="title bold">Video message</div></div></div>',
      },
      { id: 104, from: 'Kai (new name)', uid: 111, at: '2026-02-01T12:02:00', text: 'ok', forwardedFrom: 'News', replyTo: 102 },
    ]),
  ]) as any;

  it('reads the Mac app’s dates and senders by user id', () => {
    const m = msgsOf(raw);
    expect(m[0]).toMatchObject({ date: '2026-01-31T23:50:26', from_id: 'user111' });
    expect(m[0].date_unixtime).toBeUndefined();
    expect(m[4].from_id).toBe('user111'); // a new name is still the same person
  });

  it('credits a counted reaction to the other person in a 1-on-1 chat', () => {
    expect(msgsOf(raw)[1].reactions[0]).toEqual({ emoji: '😂', count: 1, recent: [{ from: 'Kai', from_id: 'user111' }] });
  });

  it('reads call lines from the exporter’s side, on the day they happened', () => {
    const calls = raw.messages.filter((m: any) => m.action === 'phone_call');
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ actor_id: 'user111', duration_seconds: 180, date: '2026-02-01T00:00:00' });
    expect(calls[1]).toMatchObject({ actor_id: 'user222', duration_seconds: 0 });
  });

  it('reads sticker emoji, video notes, forwards and replies', () => {
    const m = msgsOf(raw);
    expect(m[2]).toMatchObject({ media_type: 'sticker', sticker_emoji: '🙂' });
    expect(m[3]).toMatchObject({ media_type: 'video_message', from_id: 'user222' });
    expect(m[4]).toMatchObject({ forwarded_from: 'News', reply_to_message_id: 102 });
  });

  it('feeds the usual parser', () => {
    const chat = parseAnyExport(raw, 2026);
    if (isGroup(chat)) throw new Error('not a group');
    expect(chat.people[1]).toBe('Sam');
    expect(chat.msgs).toHaveLength(5);
    expect(chat.calls.map((c) => [c.who, c.duration])).toEqual([
      [0, 180],
      [1, 0],
    ]);
  });

  it('asks for English when it can’t read the dates', () => {
    const page = mac('Sam', [{ id: 1, from: 'Kai', at: '2026-01-31T23:50:26', text: 'x' }]).replace(/January/, 'Blorb');
    expect(() => htmlToExport([page])).toThrow(/language to English/);
  });
});

describe('readExportFiles', () => {
  it('reads result.json or the pages', async () => {
    expect(await readExportFiles([fakeFile('result.json', '{"messages":[]}')])).toEqual({ messages: [] });
    const page = desk('Sam', [{ id: 1, from: 'Kai', at: '2026-01-01T10:00:00', text: 'x' }]);
    expect(((await readExportFiles([fakeFile('messages.html', page)])) as any).messages).toHaveLength(1);
  });

  it('checks the size of all the pages together', async () => {
    const big = (MAX_EXPORT_MB / 2 + 1) * 1024 * 1024;
    await expect(readExportFiles([fakeFile('messages.html', '', big), fakeFile('messages2.html', '', big)])).rejects.toThrow(/too big/);
  });

  it('asks for an unencrypted export when given the Mac app’s locked one', async () => {
    const locked =
      '<html><head><title>Telegram Export</title></head><body><script type="application/json" id="tgx-config">{}</script></body></html>';
    await expect(readExportFiles([fakeFile('Telegram Export.html', locked)])).rejects.toThrow(/Encrypt Export turned off/);
  });

  it('says so when a page isn’t an export at all', async () => {
    await expect(readExportFiles([fakeFile('messages.html', '<html><body>hi</body></html>')])).rejects.toThrow(
      /doesn’t look like a Telegram export/,
    );
  });
});
