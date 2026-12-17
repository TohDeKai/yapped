import { describe, expect, it } from 'vitest';
import { ExportError, parseExport } from '../src/engine/parse';
import { ME, THEM, call, exportOf, msg } from './fixtures';

const two = (year = 2026) => [msg({ from: ME, at: `${year}-03-01T10:00:00` }), msg({ from: THEM, at: `${year}-03-01T10:05:00` })];

describe('parseExport', () => {
  it('rejects files that are not a Telegram export', () => {
    expect(() => parseExport({ foo: 1 })).toThrow(ExportError);
    expect(() => parseExport(null)).toThrow(ExportError);
  });

  it('rejects group chats', () => {
    expect(() => parseExport(exportOf(two(), { type: 'private_group' }), 2026)).toThrow(/1-on-1/);
  });

  it('needs messages from both people', () => {
    expect(() => parseExport(exportOf([msg({ at: '2026-01-01T10:00:00' })]), 2026)).toThrow(/both people/);
  });

  it('puts the exported chat partner second', () => {
    const chat = parseExport(exportOf([msg({ from: THEM, at: '2026-01-01T10:00:00' }), ...two()]), 2026);
    expect(chat.people).toEqual([ME.name, THEM.name]);
  });

  it('keeps only the requested year', () => {
    const chat = parseExport(exportOf([...two(2025), ...two(2026)]), 2026);
    expect(chat.year).toBe(2026);
    expect(chat.msgs).toHaveLength(2);
  });

  it('keeps last year separately, for year-over-year stories', () => {
    const chat = parseExport(exportOf([...two(2024), ...two(2025), msg({ from: ME, at: '2025-07-01T10:00:00' }), ...two(2026)]), 2026);
    expect(chat.msgs.every((m) => m.day.startsWith('2026'))).toBe(true);
    expect(chat.prev).toHaveLength(3);
    expect(chat.prev.every((m) => m.day.startsWith('2025'))).toBe(true);
    expect(chat.firstDay).toBe('2024-03-01');
  });

  it('has an empty last year when the export starts this year', () => {
    const chat = parseExport(exportOf(two(2026)), 2026);
    expect(chat.prev).toEqual([]);
    expect(chat.firstDay).toBe('2026-03-01');
  });

  it('explains when the year has no messages', () => {
    expect(() => parseExport(exportOf(two(2025)), 2026)).toThrow(/No messages from 2026/);
  });

  it('joins text split into entities', () => {
    const chat = parseExport(
      exportOf([msg({ at: '2026-01-01T10:00:00', text: ['see ', { type: 'link', text: 'this' }] }), ...two()]),
      2026,
    );
    expect(chat.msgs[0].text).toBe('see this');
  });

  it('reads local hour and day from the export, whatever the browser time zone', () => {
    const chat = parseExport(exportOf([msg({ at: '2026-07-04T23:30:00' }), ...two()]), 2026);
    const m = chat.msgs.find((x) => x.day === '2026-07-04')!;
    expect(m.hour).toBe(23);
    expect(m.weekday).toBe(6); // Saturday
    expect(m.month).toBe(6);
  });

  it('recognises stickers, voice notes and video notes', () => {
    const chat = parseExport(
      exportOf([
        msg({ at: '2026-01-01T10:00:00', text: '', extra: { media_type: 'sticker', sticker_emoji: '🤔' } }),
        msg({ at: '2026-01-01T10:01:00', text: '', extra: { media_type: 'voice_message', duration_seconds: 12 } }),
        msg({ at: '2026-01-01T10:02:00', text: '', extra: { media_type: 'video_message', duration_seconds: 3 } }),
        ...two(),
      ]),
      2026,
    );
    expect(chat.msgs.slice(0, 3).map((m) => m.kind)).toEqual(['sticker', 'voice', 'video_note']);
    expect(chat.msgs[0].stickerEmoji).toBe('🤔');
    expect(chat.msgs[1].duration).toBe(12);
  });

  it('collects calls and reactions', () => {
    const chat = parseExport(
      exportOf([
        call(THEM, '2026-02-01T10:00:00', 42),
        msg({
          at: '2026-02-01T11:00:00',
          extra: { reactions: [{ type: 'emoji', emoji: '❤', count: 1, recent: [{ from: THEM.name, from_id: THEM.id }] }] },
        }),
        ...two(),
      ]),
      2026,
    );
    expect(chat.calls).toEqual([expect.objectContaining({ who: 1, duration: 42 })]);
    expect(chat.msgs[0].reactions).toEqual([{ emoji: '❤', by: 1 }]);
  });
});

describe('checkExportSize', () => {
  it('accepts a normal export and turns away one too big to read in a tab', async () => {
    const { checkExportSize, MAX_EXPORT_MB } = await import('../src/engine/parse');
    expect(() => checkExportSize(40 * 1024 * 1024)).not.toThrow();
    expect(() => checkExportSize((MAX_EXPORT_MB + 1) * 1024 * 1024)).toThrow(ExportError);
    expect(() => checkExportSize((MAX_EXPORT_MB + 1) * 1024 * 1024)).toThrow(/1 Jan 2025/);
  });
});
