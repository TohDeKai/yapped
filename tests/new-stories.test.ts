import { describe, expect, it } from 'vitest';
import { GROUP_CANDIDATES, GROUP_TONE, buildGroupCtx } from '../src/engine/group';
import { SLIDE_MASCOT } from '../src/engine/mascots';
import { parseExport, parseGroupExport } from '../src/engine/parse';
import { CANDIDATES, TONE, buildCtx, type Mode } from '../src/engine/stats';
import { BEN, ME, MEI, THEM, ZED, exportOf, groupOf, groupYear, msg } from './fixtures';

const card = (raw: unknown[], id: string, mode: Mode = 'roast') => {
  const ctx = buildCtx(parseExport(exportOf(raw), 2026), mode);
  return CANDIDATES.map((c) => c(ctx)).find((d) => d?.id === id) ?? null;
};
const gcard = (raw: unknown[], id: string, mode: Mode = 'roast') => {
  const ctx = buildGroupCtx(parseGroupExport(groupOf(raw), 2026), mode);
  return GROUP_CANDIDATES.map((c) => c(ctx)).find((d) => d?.id === id) ?? null;
};
const day = (d: number) => `2026-03-${String(d).padStart(2, '0')}`;

describe('new duo stories', () => {
  it('fake goodnight: said goodnight, then kept texting', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 4; d++) {
      raw.push(msg({ from: ME, at: `${day(d)}T23:00:00`, text: 'ok gn' }));
      raw.push(msg({ from: ME, at: `${day(d)}T23:10:00`, text: 'wait one more thing' }));
      raw.push(msg({ from: THEM, at: `${day(d)}T23:11:00`, text: 'gn' }));
    }
    const c = card(raw, 'fake-goodnight')!;
    expect(c.big).toBe('4');
    expect(c.title).toBe('times Kai said goodnight and kept texting');
  });

  it('reaching: how long "otw" really takes', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 4; d++) {
      raw.push(msg({ from: THEM, at: `${day(d)}T18:00:00`, text: 'reaching' }));
      raw.push(msg({ from: THEM, at: `${day(d)}T18:40:00`, text: 'here' }));
      raw.push(msg({ from: ME, at: `${day(d)}T19:00:00`, text: 'otw' }));
      raw.push(msg({ from: ME, at: `${day(d)}T19:05:00`, text: 'reached' }));
    }
    const c = card(raw, 'reaching')!;
    expect(c.big).toBe('40 min');
    expect(c.title).toBe('is how long "reaching" takes Sam');
    expect(c.bars!.map((b) => b.display)).toEqual(['5 min', '40 min']);
  });

  it('makan counter: how much of the chat is food', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 12; d++) {
      raw.push(msg({ from: ME, at: `${day(d)}T19:00:00`, text: 'makan?' }));
      raw.push(msg({ from: THEM, at: `${day(d)}T19:01:00`, text: 'chicken rice can' }));
      raw.push(msg({ from: THEM, at: `${day(d)}T10:00:00`, text: 'morning' }));
      raw.push(msg({ from: ME, at: `${day(d)}T10:01:00`, text: 'morning' }));
    }
    const c = card(raw, 'makan', 'nice')!;
    expect(c.big).toBe('50%');
    expect(c.title).toBe('of your chat is about food');
    expect(c.body).toBe('Hungriest hour: 7pm. Pass the chilli.');
  });

  it('3am essay: the longest message sent between 1am and 5am', () => {
    const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
    const raw = [
      msg({ from: THEM, at: `${day(1)}T03:14:00`, text: long }),
      msg({ from: ME, at: `${day(1)}T12:00:00`, text: `${long} ${long}` }),
      msg({ from: ME, at: `${day(2)}T12:00:00`, text: 'ok' }),
    ];
    const c = card(raw, '3am-essay')!;
    expect(c.big).toBe('40 words');
    expect(c.title).toBe('sent by Sam at 3am');
  });

  it('birthday sniper: who wished happy birthday right at midnight', () => {
    const raw = [
      msg({ from: ME, at: '2026-04-10T00:00:30', text: 'HAPPY BIRTHDAY!!' }),
      msg({ from: THEM, at: '2026-04-10T09:00:00', text: 'thanks!!' }),
      msg({ from: THEM, at: '2026-08-02T15:47:00', text: 'hbd' }),
      msg({ from: ME, at: '2026-08-02T16:00:00', text: 'thank u' }),
    ];
    const c = card(raw, 'birthday', 'nice')!;
    expect(c.big).toBe('12:00am');
    expect(c.title).toBe("Kai's birthday wish landed at midnight");
    expect(c.body).toBe("Sam's came at 3:47pm.");
  });

  it('me me me: who says "I" far more than "you"', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 25; d++) {
      raw.push(msg({ from: ME, at: `${day(d)}T10:00:00`, text: "i think i'm tired and my day was long, i need sleep, you?" }));
      raw.push(msg({ from: THEM, at: `${day(d)}T10:01:00`, text: 'how are you, did you eat? i hope your day was ok' }));
    }
    const c = card(raw, 'me-me-me')!;
    expect(c.title).toBe('Kai says "I" way more than "you"');
    expect(c.big).toBe('4.0×');
  });

  it('necromancer: replies to messages days old', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 3; d++) {
      const old = msg({ from: ME, at: `${day(d)}T10:00:00`, text: 'remember this' });
      raw.push(old);
      raw.push(msg({ from: THEM, at: `${day(d + 10)}T10:00:00`, text: 'LOL yes', extra: { reply_to_message_id: old.id } }));
    }
    const c = card(raw, 'necromancer')!;
    expect(c.big).toBe('3');
    expect(c.title).toBe('times Sam replied to a days-old message');
    expect(c.body).toBe('Oldest revival: 10 days later. Rest in peace.');
  });

  it('meme lord: whose forwards and photos got laughs', () => {
    const raw: unknown[] = [];
    for (let d = 1; d <= 6; d++) {
      raw.push(msg({ from: ME, at: `${day(d)}T12:00:00`, text: '', extra: { photo: 'p.jpg' } }));
      raw.push(msg({ from: THEM, at: `${day(d)}T12:02:00`, text: 'HAHAHAHA' }));
      raw.push(msg({ from: THEM, at: `${day(d)}T13:00:00`, text: 'look', extra: { forwarded_from: 'Memes' } }));
      raw.push(msg({ from: ME, at: `${day(d)}T13:30:00`, text: 'ok' }));
    }
    const c = card(raw, 'meme-lord')!;
    expect(c.big).toBe('6');
    expect(c.title).toBe("laughs from Kai's memes");
    expect(c.body).toBe("Sam's got 0. Tough crowd.");
  });

  it('every new story has a tone and a mascot', () => {
    for (const id of ['fake-goodnight', 'reaching', 'makan', '3am-essay', 'birthday', 'me-me-me', 'necromancer', 'meme-lord']) {
      expect(TONE[id], id).toBeTruthy();
      expect(SLIDE_MASCOT[id], id).toBeTruthy();
    }
    for (const id of ['g-late', 'g-tagged', 'g-fame', 'g-necromancer']) {
      expect(GROUP_TONE[id], id).toBeTruthy();
      expect(SLIDE_MASCOT[id], id).toBeTruthy();
    }
  });
});

describe('new group stories', () => {
  it('always late: whose "reaching" takes longest', () => {
    const raw: unknown[] = [...groupYear()];
    for (let d = 1; d <= 3; d++) {
      raw.push(msg({ from: ZED, at: `${day(d)}T18:00:00`, text: 'otw' }));
      raw.push(msg({ from: ZED, at: `${day(d)}T18:50:00`, text: 'reached' }));
      raw.push(msg({ from: BEN, at: `${day(d)}T18:05:00`, text: 'omw' }));
      raw.push(msg({ from: BEN, at: `${day(d)}T18:15:00`, text: 'here' }));
    }
    const c = gcard(raw, 'g-late')!;
    expect(c.title).toBe('Zed is always late');
    expect(c.big).toBe('50 min');
  });

  it('most tagged: who everyone @-mentions', () => {
    const raw: unknown[] = [...groupYear()];
    for (let d = 1; d <= 6; d++)
      raw.push(
        msg({
          from: d % 2 ? MEI : BEN,
          at: `${day(d)}T08:00:00`,
          text: [{ type: 'mention_name', text: 'Zed', user_id: 5 } as never, ' wake up'],
        }),
      );
    raw.push(msg({ from: MEI, at: `${day(9)}T08:00:00`, text: [{ type: 'mention', text: '@zed_the_great' }, ' hello'] }));
    const c = gcard(raw, 'g-tagged')!;
    expect(c.big).toBe('7');
    expect(c.title).toBe('times someone tagged Zed');
  });

  it('hall of fame: the most-reacted message, count only', () => {
    const recent = [MEI, BEN, ZED, THEM, ME].map((p) => ({ from: p.name, from_id: p.id }));
    const raw: unknown[] = [
      ...groupYear(),
      msg({ from: BEN, at: `${day(2)}T12:00:00`, text: 'a legendary take', extra: { reactions: [{ emoji: '😂', count: 5, recent }] } }),
    ];
    const c = gcard(raw, 'g-fame', 'nice')!;
    expect(c.big).toBe('5');
    expect(c.title).toBe("reactions on Ben's best message");
    expect(c.body).not.toContain('legendary');
  });

  it('necromancer: replying to days-old messages, groups too', () => {
    const raw: unknown[] = [...groupYear()];
    for (let d = 1; d <= 3; d++) {
      const old = msg({ from: MEI, at: `${day(d)}T07:00:00`, text: 'anyone?' });
      raw.push(old, msg({ from: ZED, at: `${day(d + 5)}T07:00:00`, text: 'me', extra: { reply_to_message_id: old.id } }));
    }
    const c = gcard(raw, 'g-necromancer')!;
    expect(c.title).toBe('times Zed replied to a days-old message');
  });
});
