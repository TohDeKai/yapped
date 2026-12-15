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

  it('needs at least two people talking', () => {
    expect(() => parseAnyExport(groupOf([msg({ from: ME, at: '2026-01-01T10:00:00' })]), 2026)).toThrow(/two people/);
  });
});
