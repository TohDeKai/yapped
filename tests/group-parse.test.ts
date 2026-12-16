import { describe, expect, it } from 'vitest';
import { ExportError, isGroup, parseAnyExport, parseExport } from '../src/engine/parse';
import { BEN, ME, MEI, THEM, ZED, exportOf, groupOf, msg, service } from './fixtures';

const chatter = (year = 2026) => [
  msg({ from: ME, at: `${year}-03-01T10:00:00` }),
  msg({ from: ME, at: `${year}-03-01T10:01:00` }),
  msg({ from: THEM, at: `${year}-03-01T10:02:00` }),
  msg({ from: MEI, at: `${year}-03-01T10:03:00` }),
  msg({ from: MEI, at: `${year}-03-01T10:04:00` }),
  msg({ from: MEI, at: `${year}-03-01T10:05:00` }),
  msg({ from: BEN, at: `${year}-03-01T10:06:00` }),
];

describe('group exports', () => {
  it('still sends 1-on-1 chats to the 1-on-1 parser', () => {
    const chat = parseAnyExport(exportOf(chatter().slice(0, 3)), 2026);
    expect(isGroup(chat)).toBe(false);
  });

  it.each(['private_group', 'private_supergroup', 'public_supergroup'])('reads a %s', (type) => {
    const g = parseAnyExport(groupOf(chatter(), { type }), 2026);
    expect(isGroup(g)).toBe(true);
    if (!isGroup(g)) return;
    expect(g.title).toBe('Kopi Gang');
    expect(g.members).toEqual(['Mei', 'Kai', 'Sam', 'Ben']); // most active first
    expect(g.msgs).toHaveLength(7);
    expect(g.msgs[0].who).toBe(1);
  });

  it('turns away channels', () => {
    expect(() => parseAnyExport(groupOf(chatter(), { type: 'public_channel' }), 2026)).toThrow(/[Cc]hannel/);
  });

  it('keeps the 1-on-1 parser strict about groups', () => {
    expect(() => parseExport(groupOf(chatter()), 2026)).toThrow(ExportError);
  });

  it('keeps last year and the first day, like 1-on-1 chats', () => {
    const g = parseAnyExport(groupOf([...chatter(2024), ...chatter(2025), ...chatter(2026)]), 2026);
    if (!isGroup(g)) throw new Error('not a group');
    expect(g.prev).toHaveLength(7);
    expect(g.firstDay).toBe('2024-03-01');
  });

  it('counts joins, leaves, renames, pins and voice chats this year', () => {
    const g = parseAnyExport(
      groupOf([
        ...chatter(),
        service(ME, '2026-04-01T10:00:00', 'invite_members', { members: ['Zed'] }),
        service(ZED, '2026-04-02T10:00:00', 'join_group_by_link'),
        service(BEN, '2026-05-01T10:00:00', 'remove_members', { members: ['Ben'] }),
        service(MEI, '2026-05-02T10:00:00', 'edit_group_title', { title: 'Kopi Gang 2' }),
        service(MEI, '2026-05-03T10:00:00', 'edit_group_title', { title: 'Kopi Gang 3' }),
        service(ME, '2026-06-01T10:00:00', 'pin_message', { message_id: 1 }),
        service(ME, '2026-06-02T10:00:00', 'group_call', { duration_seconds: 3600 }),
        service(ME, '2025-06-02T10:00:00', 'edit_group_title', { title: 'old' }),
      ]),
      2026,
    );
    if (!isGroup(g)) throw new Error('not a group');
    expect(g.joins).toBe(2);
    expect(g.leaves).toBe(1);
    expect(g.titleChanges).toBe(2);
    expect(g.pins).toEqual([0, 1, 0, 0]); // per member: Mei, Kai, Sam, Ben
    expect(g.calls).toEqual([{ who: 1, ts: expect.any(Date), duration: 3600 }]);
  });

  it('does not count the group or its channel as a member', () => {
    const asGroup = { id: 'channel1234', name: 'Kopi Gang' };
    const linked = { id: 'channel5678', name: 'Kopi Gang Announcements' };
    const g = parseAnyExport(
      groupOf([
        ...chatter(),
        ...[1, 2, 3, 4].map((i) => msg({ from: asGroup, at: `2026-03-02T10:0${i}:00` })),
        msg({ from: linked, at: '2026-03-02T11:00:00' }),
      ]),
      2026,
    );
    if (!isGroup(g)) throw new Error('expected a group');
    expect(g.members).toEqual(['Mei', 'Kai', 'Sam', 'Ben']);
    expect(g.msgs).toHaveLength(7);
  });

  it('needs at least two people talking', () => {
    expect(() => parseAnyExport(groupOf([msg({ from: ME, at: '2026-01-01T10:00:00' })]), 2026)).toThrow(/two people/);
  });
});

describe('bots in groups', () => {
  const ROSE = { name: 'Rose Bot', id: 'user90' };
  const QUIZ = { name: 'Quizzy', id: 'user91' };
  const raw = () => [
    ...chatter(),
    msg({ from: ROSE, at: '2026-03-02T10:00:00', text: 'Welcome!' }),
    msg({ from: QUIZ, at: '2026-03-02T10:01:00', text: 'Pick one', extra: { inline_bot_buttons: [[{ type: 'callback', text: 'A' }]] } }),
    msg({ from: QUIZ, at: '2026-03-02T10:02:00', text: 'Results' }),
    // A person sharing a bot's message via inline mode is not a bot.
    msg({
      from: BEN,
      at: '2026-03-02T10:03:00',
      text: 'gif',
      extra: { via_bot: '@gif', inline_bot_buttons: [[{ type: 'url', text: 'x' }]] },
    }),
  ];

  it.each([
    ['Rose Bot', true],
    ['rose_bot', true],
    ['QuizBot', true],
    ['Bot', true],
    ['Daily-bot', true],
    ['Talbot', false],
    ['Abbot', false],
    ['Combot', false],
    ['Bottle', false],
  ])('only counts "bot" in a name when it stands out: %s → %s', (name, flagged) => {
    const g = parseAnyExport(groupOf([...chatter(), msg({ from: { name, id: 'user92' }, at: '2026-03-02T10:00:00' })]), 2026);
    if (!isGroup(g)) throw new Error('not a group');
    expect(g.bots[g.members.indexOf(name)]).toBe(flagged);
  });

  it('flags likely bots: inline buttons, or a name ending in "bot"', () => {
    const g = parseAnyExport(groupOf(raw()), 2026);
    if (!isGroup(g)) throw new Error('not a group');
    const flagged = g.members.filter((_, i) => g.bots[i]);
    expect(flagged.sort()).toEqual(['Quizzy', 'Rose Bot']);
  });

  it('leaves members out and renumbers everything else', async () => {
    const { withoutMembers } = await import('../src/engine/parse');
    const g = parseAnyExport(groupOf([...raw(), service(ME, '2026-06-01T10:00:00', 'pin_message', { message_id: 1 })]), 2026);
    if (!isGroup(g)) throw new Error('not a group');
    const drop = g.members.map((_, i) => i).filter((i) => g.bots[i]);
    const { chat, index } = withoutMembers(g, drop);
    expect(chat.members).toEqual(['Mei', 'Kai', 'Ben', 'Sam']);
    expect(chat.bots).toEqual([false, false, false, false]);
    expect(chat.msgs).toHaveLength(8);
    expect(chat.msgs.every((m) => m.who >= 0 && m.who < 4)).toBe(true);
    expect(chat.pins).toEqual([0, 1, 0, 0]);
    expect(index(g.members.indexOf('Kai'))).toBe(1);
    expect(index(g.members.indexOf('Quizzy'))).toBe(-1);
  });

  it('refuses to leave fewer than two people', async () => {
    const { withoutMembers } = await import('../src/engine/parse');
    const g = parseAnyExport(groupOf(raw()), 2026);
    if (!isGroup(g)) throw new Error('not a group');
    expect(() => withoutMembers(g, g.members.map((_, i) => i).slice(1))).toThrow(/two people/);
  });
});
