import { describe, expect, it } from 'vitest';
import { censor, editDistance, emojisIn, isLaughOnly, laughsIn, looksSensitive, swearsIn, wordRows, words } from '../src/engine/text';

describe('laughs', () => {
  it.each(['HAHA', 'HAHAHS', 'GAHAHAHA', 'HAHAH', 'hahaha', 'hehe', 'LOL', 'lmaooo'])('counts %s as a laugh', (t) => {
    expect(laughsIn(t)).toEqual([t]);
  });

  it.each(['has', 'aha', 'he has', 'hello'])('does not count %s', (t) => {
    expect(laughsIn(t)).toEqual([]);
  });

  it('finds laughs inside a sentence and laughing emoji', () => {
    expect(laughsIn('i just went to check again HAHAHA 😂')).toEqual(['HAHAHA', '😂']);
  });

  it('knows a laugh-only message', () => {
    expect(isLaughOnly('HAHAHA LOL')).toBe(true);
    expect(isLaughOnly('HOT')).toBe(false);
  });
});

describe('private-info filter', () => {
  it.each([
    'Passport No: K1234567X',
    'my nric S1234567A',
    'call me 9123 4567',
    'email me at someone@example.com',
    'otp is 4821',
    'https://example.com/secret',
  ])('flags %s', (t) => expect(looksSensitive(t)).toBe(true));

  it.each(['meet at buona?', 'HAHAHA', 'see u at 7'])('lets %s through', (t) => expect(looksSensitive(t)).toBe(false));
});

describe('helpers', () => {
  it('splits words and drops apostrophes', () => {
    expect(words("I’m the backpack kid, don't ask")).toEqual(['im', 'the', 'backpack', 'kid', 'dont', 'ask']);
  });

  it('finds emoji, including joined ones', () => {
    expect(emojisIn('ok 😭👍🏽 ❤️')).toHaveLength(3);
  });

  it('measures edit distance', () => {
    expect(editDistance('stab', 'stan')).toBe(1);
    expect(editDistance('naything', 'anything')).toBe(2);
  });
});

describe('swears', () => {
  it('groups spelling variants under one root word', () => {
    expect(swearsIn('fk this, FUCKING hell, shitttt')).toEqual(['fuck', 'fuck', 'shit']);
  });

  it('knows Singlish and Hokkien swears', () => {
    expect(swearsIn('knn the bus late again ccb')).toEqual(['knn', 'cb']);
  });

  it('leaves clean words alone', () => {
    expect(swearsIn('pass the class, assess the damage, scrap the shitake plan, fly to fukuoka, go arsenal')).toEqual([]);
  });

  it('censors all but the first letter', () => {
    expect(censor('fuck')).toBe('f***');
    expect(censor('knn')).toBe('k**');
  });
});

describe('wordRows (top words)', () => {
  const fmt = (n: number) => String(n);
  it('stars out swears the way Pottymouth does', () => {
    expect(
      wordRows(
        [
          ['damn', 9],
          ['shit', 5],
          ['lah', 4],
        ],
        fmt,
      ).items.map((r) => r.text),
    ).toEqual(['d***', 's***', 'lah']);
  });
});
