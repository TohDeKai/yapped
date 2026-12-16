// Made-up Telegram exports for the About page's story gallery. Rick and Morty
// (and, in the group, the rest of the family) "chat" for two years, written so
// that as many stories as possible have enough data to show up. Never real chats.

type Raw = Record<string, unknown>;
interface Person {
  name: string;
  id: string;
}

export const RICK: Person = { name: 'Rick', id: 'user101' };
export const MORTY: Person = { name: 'Morty', id: 'user102' };
const SUMMER: Person = { name: 'Summer', id: 'user103' };
const BETH: Person = { name: 'Beth', id: 'user104' };
const JERRY: Person = { name: 'Jerry', id: 'user105' };

/** A tiny seeded random, so the gallery is the same on every visit. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;

class Writer {
  out: Raw[] = [];
  /** Replies to write once the year is done: [time, who, text, message replied to]. */
  later: [number, Person, string, number][] = [];
  private id = 1;
  constructor(private rand: () => number) {}

  msg(from: Person, at: Date, text: string | (string | Raw)[], extra: Raw = {}): Raw {
    const m = {
      id: this.id++,
      type: 'message',
      date: stamp(at),
      date_unixtime: String(Math.floor(at.getTime() / 1000)),
      from: from.name,
      from_id: from.id,
      text,
      text_entities: [],
      ...extra,
    };
    this.out.push(m);
    return m;
  }

  service(from: Person, at: Date, action: string, extra: Raw = {}) {
    this.out.push({
      id: this.id++,
      type: 'service',
      date: stamp(at),
      date_unixtime: String(Math.floor(at.getTime() / 1000)),
      actor: from.name,
      actor_id: from.id,
      action,
      text: '',
      text_entities: [],
      ...extra,
    });
  }

  /** Writes the replies queued in `later`. */
  flush() {
    for (const [t, who, text, to] of this.later) this.msg(who, new Date(t), text, { reply_to_message_id: to });
    this.later = [];
  }

  pick<T>(xs: T[]): T {
    return xs[Math.floor(this.rand() * xs.length)];
  }
}

const RICK_LINES = [
  'HAHAHAHA',
  'lah just come',
  'where are you?',
  'otw',
  'shit',
  'damn it Morty',
  'ok',
  'k',
  'what time?',
  'sia this one too much',
  'no',
  'WHO TOOK MY FLASK',
  'sorry',
  'gn',
  'science lah',
  'nope',
  'alr',
  'damn',
  'wubba',
  'reaching in 5',
];
const MORTY_LINES = [
  'HAHAHA',
  'oh geez',
  'love you grandpa, even if you turned me into a car that one time',
  'miss you',
  'sorry sorry',
  'where are you?',
  'are we going on an adventure today or can I finally do my homework for once?',
  'ok',
  'lol',
  'gn',
  'good night',
  'oh man',
  'can we go home now? I think something in the portal followed us back',
  'why is the garage glowing?',
  'i have school tmr leh and mr goldenfold already hates me',
  'what time ah?',
  'HAHAHAHA',
  'oh geez rick',
  'thanks',
  'is that safe?',
];
const NIGHT_ESSAY =
  'cannot sleep because I keep thinking about the council of ricks and whether any of them ever had a grandson who said no to an adventure and what happened to that morty and whether he is ok now';
const ESSAY =
  'ok so I need to explain what happened in the garage because nobody believes me and honestly I do not believe me either but the thing on the workbench started talking and then it asked for a snack and then it asked for a lawyer';

/** Two years of Rick and Morty, with last year quieter so "closeness" has a verdict. */
export function rickAndMorty(withLastYear = true): Raw {
  const rand = seeded(42);
  const w = new Writer(rand);
  const years = withLastYear ? [2025, 2026] : [2026];
  for (const year of years) {
    const busy = year === 2026;
    for (let d = 0; d < 350; d += busy ? 1 : 3) {
      const month = Math.floor(d / 30.5);
      if (busy && month === 6 && d % 6) continue; // a quiet July: the ghost month
      if (busy && d >= 100 && d < 106) continue; // a cold war
      const day = new Date(Date.UTC(year, 0, 1 + d));
      let t = day.getTime() + (8 + Math.floor(rand() * 10)) * 3600_000;
      const n = (busy ? 6 : 3) + Math.floor(rand() * (busy ? 18 : 6)) + (d === 200 ? 80 : 0);
      // This year Morty does the chasing; last year it was Rick.
      const keen = busy ? MORTY : RICK;
      const cool = keen === MORTY ? RICK : MORTY;
      let who = rand() < 0.75 ? keen : cool;
      for (let i = 0; i < n; i++) {
        t += (who === keen ? 30 : 4 * 60) * 1000 * (1 + Math.floor(rand() * 6));
        const at = new Date(t);
        const r = rand();
        const extra: Raw = {};
        let text = w.pick(who === RICK ? RICK_LINES : MORTY_LINES);
        if (r < 0.04) {
          extra.media_type = 'sticker';
          extra.sticker_emoji = '🧪';
          text = '';
        } else if (r < 0.07) {
          extra.media_type = 'voice_message';
          extra.duration_seconds = 20 + Math.floor(rand() * 90);
          text = '';
        } else if (r < 0.08) {
          extra.media_type = 'video_message';
          extra.duration_seconds = 15;
          text = '';
        } else if (r < 0.1) {
          extra.photo = 'photos/photo.jpg';
          text = '';
        } else if (r < 0.12) extra.forwarded_from = 'Interdimensional Cable';
        else if (r < 0.16) extra.edited = stamp(new Date(t + 60_000));
        else if (r < 0.22 && w.out.length) extra.reply_to_message_id = (w.out[w.out.length - 1] as { id: number }).id;
        else if (r < 0.3)
          extra.reactions = [
            {
              type: 'emoji',
              emoji: '❤',
              count: 1,
              recent: [{ from: (who === RICK ? MORTY : RICK).name, from_id: (who === RICK ? MORTY : RICK).id }],
            },
          ];
        if (busy && d === 150 && i === 0 && who === MORTY) text = ESSAY;
        w.msg(who, at, text, extra);
        // The keen one double-texts.
        if (who === keen && rand() < 0.35) continue;
        if (rand() < 0.6) who = who === RICK ? MORTY : RICK;
      }
      // Goodnights, late-night texts and the odd question left on read.
      const night = new Date(day.getTime() + (23 * 60 + Math.floor(rand() * 50)) * 60_000);
      if (busy && d % 2 === 0) w.msg(MORTY, night, 'gn rick');
      if (busy && d % 7 === 0) w.msg(RICK, new Date(day.getTime() + (24 * 60 + 130) * 60_000), 'MORTY wake up we have to go');
      if (busy && d % 40 === 5) {
        w.msg(MORTY, new Date(day.getTime() + 22 * 3600_000), 'did you take my homework into another dimension?');
        w.msg(RICK, new Date(day.getTime() + 34 * 3600_000), 'maybe');
      }
      if (busy) {
        const at = (h: number, m = 0) => new Date(day.getTime() + (h * 60 + m) * 60_000);
        // Goodnight, then one more thing.
        if (d % 10 === 0) w.msg(MORTY, at(23, 55), 'wait one more thing');
        // "Reaching": Rick takes his time, Morty doesn't.
        if (d % 9 === 3) {
          w.msg(RICK, at(17, 0), 'otw');
          w.msg(MORTY, at(17, 5), 'omw');
          w.msg(MORTY, at(17, 14), 'reached');
          w.msg(RICK, at(17, 48), 'here');
        }
        // Food talk.
        if (d % 3 === 1) {
          w.msg(MORTY, at(7, 30), 'makan?');
          w.msg(RICK, at(7, 31), 'chicken rice lah');
        }
        if (d % 4 === 2) w.msg(MORTY, at(7, 0), 'i think i need a break, my brain hurts and i am tired');
        // A meme that lands.
        if (d % 8 === 4) {
          w.msg(RICK, at(6, 0), '', { photo: 'photos/meme.jpg' });
          w.msg(MORTY, at(6, 2), 'HAHAHAHA');
        }
        // Replying to something from days ago.
        if (d % 30 === 12) {
          const old = w.msg(MORTY, at(6, 30), 'remember the pickle thing?');
          w.later.push([at(6, 30).getTime() + 4 * 86400_000, RICK, 'never speak of it again', old.id as number]);
        }
        if (d === 77) w.msg(MORTY, at(3, 12), NIGHT_ESSAY);
        if (d === 95) w.msg(MORTY, at(0, 0), 'HAPPY BIRTHDAY RICK!!');
        if (d === 250) w.msg(RICK, at(15, 47), 'hbd morty');
      }
      if (d % 45 === 10)
        w.service(rand() < 0.5 ? RICK : MORTY, new Date(t + 600_000), 'phone_call', { duration_seconds: 300 + Math.floor(rand() * 2400) });
    }
  }
  w.flush();
  w.out.sort((a, b) => Number(a.date_unixtime) - Number(b.date_unixtime));
  return { name: RICK.name, type: 'personal_chat', id: 1, messages: w.out };
}

const GROUP_LINES = [
  'HAHAHA',
  'where are we meeting?',
  'who is in?',
  'dinner at 7',
  'ok',
  'lol',
  'can lah',
  'shit',
  'reaching',
  'what time ah',
  'love you all',
  'gn',
  'HAHAHAHA',
  'family meeting!!',
  'not again',
  'sia',
];

/** The Smith family group: Rick yaps, Jerry gets ignored, Beth lurks. */
export function smithFamily(withLastYear = true): Raw {
  const rand = seeded(7);
  const w = new Writer(rand);
  const weights = [RICK, RICK, RICK, RICK, MORTY, MORTY, MORTY, SUMMER, SUMMER, JERRY, JERRY, BETH];
  for (const year of withLastYear ? [2025, 2026] : [2026]) {
    const busy = year === 2026;
    for (let d = 0; d < 350; d += busy ? 1 : 3) {
      if (busy && d >= 180 && d < 186) continue;
      const day = new Date(Date.UTC(year, 0, 1 + d));
      let t = day.getTime() + (9 + Math.floor(rand() * 10)) * 3600_000;
      const n = (busy ? 5 : 3) + Math.floor(rand() * 20) + (d === 250 ? 90 : 0);
      for (let i = 0; i < n; i++) {
        t += 60_000 * (1 + Math.floor(rand() * 10));
        // Beth goes MIA in the second half of 2026; Summer gets chattier.
        let who = w.pick(weights);
        if (busy && d > 180 && who === BETH) who = SUMMER;
        if (!busy && who === SUMMER && rand() < 0.5) who = BETH;
        const at = rand() < 0.05 ? new Date(day.getTime() + (25 * 60 + Math.floor(rand() * 60)) * 60_000) : new Date(t);
        const r = rand();
        const extra: Raw = {};
        let text = w.pick(GROUP_LINES);
        if (r < 0.04) {
          extra.media_type = 'sticker';
          extra.sticker_emoji = '🥒';
          text = '';
        } else if (r < 0.07) {
          extra.media_type = 'voice_message';
          extra.duration_seconds = 30;
          text = '';
        } else if (r < 0.1) {
          extra.photo = 'photos/photo.jpg';
          text = '';
        } else if (r < 0.12) extra.forwarded_from = 'Galactic Federation News';
        else if (r < 0.2 && w.out.length) extra.reply_to_message_id = (w.out[w.out.length - 1] as { id: number }).id;
        else if (r < 0.32) {
          const by = w.pick([RICK, MORTY, SUMMER, BETH]);
          extra.reactions = [{ type: 'emoji', emoji: '😂', count: 1, recent: [{ from: by.name, from_id: by.id }] }];
        }
        w.msg(who, at, text, extra);
      }
      // Jerry's messages die in the chat.
      if (busy && d % 5 === 0) w.msg(JERRY, new Date(t + 6 * 3600_000), 'anyone want to see my new putter?');
      if (busy) {
        const at = (h: number, m = 0) => new Date(day.getTime() + (h * 60 + m) * 60_000);
        // Jerry is always late; Summer isn't.
        if (d % 10 === 3) {
          w.msg(JERRY, at(7, 0), 'otw');
          w.msg(SUMMER, at(7, 5), 'omw');
          w.msg(SUMMER, at(7, 20), 'reached');
          w.msg(JERRY, at(7, 55), 'here');
        }
        // Everyone tags Jerry.
        if (d % 6 === 1)
          w.msg(w.pick([SUMMER, RICK, BETH]), at(8, 0), [{ type: 'mention_name', text: 'Jerry', user_id: 105 }, ' the bins']);
        if (d % 30 === 15) {
          const old = w.msg(SUMMER, at(8, 30), 'who ate my yoghurt');
          w.later.push([at(8, 30).getTime() + 5 * 86400_000, JERRY, 'sorry', old.id as number]);
        }
        if (d === 300) {
          const by = (p: Person) => ({ from: p.name, from_id: p.id });
          w.msg(MORTY, at(8, 45), 'I PASSED', {
            reactions: [
              { type: 'emoji', emoji: '🎉', count: 3, recent: [by(RICK), by(SUMMER), by(BETH)] },
              { type: 'emoji', emoji: '❤', count: 2, recent: [by(JERRY), by(BETH)] },
            ],
          });
        }
      }
      if (busy && d % 60 === 3) w.service(RICK, new Date(t), 'group_call', { duration_seconds: 1200 });
      if (busy && d % 70 === 1) w.service(SUMMER, new Date(t), 'pin_message', { message_id: 1 });
      if (busy && d % 90 === 2) w.service(MORTY, new Date(t), 'edit_group_title', { title: 'Smith Family' });
      if (busy && d % 100 === 4) {
        w.service(JERRY, new Date(t), 'remove_members', { members: ['Jerry'] });
        w.service(BETH, new Date(t + 3600_000), 'invite_members', { members: ['Jerry'] });
      }
    }
  }
  w.flush();
  w.out.sort((a, b) => Number(a.date_unixtime) - Number(b.date_unixtime));
  return { name: 'Smith Family', type: 'private_group', id: 2, messages: w.out };
}
