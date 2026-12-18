// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { rickAndMorty, smithFamily } from '../src/about/demo-chats';
import { pickGroupSlides } from '../src/engine/group';
import { LAYOUT_BY_ID, dayDots, daysOn, layoutOf, orderVersus, spreadLayouts, validDayDots } from '../src/engine/layouts';
import { parseExport, parseGroupExport } from '../src/engine/parse';
import { pickSlides, pinned, type Slide } from '../src/engine/stats';
import { decodeStory, encodeStory } from '../src/share-link';
import { renderSlide } from '../src/ui/slide';
import { splitValue } from '../src/ui/layouts';

const slide = (over: Partial<Slide>): Slide => ({
  id: 'x',
  group: 'g',
  fixed: false,
  score: 1,
  theme: 'mint',
  mascot: 'yappy',
  kicker: 'Kicker',
  title: 'Title',
  ...over,
});
const duel = [
  { label: 'Kai', value: 3, display: '3 min' },
  { label: 'Sam', value: 12, display: '12 min' },
];

describe('layoutOf', () => {
  it('follows the story id', () => {
    expect(layoutOf(slide({ id: 'reply-speed', bars: duel }))).toBe('versus');
    expect(layoutOf(slide({ id: 'sorry', bars: duel }))).toBe('towers');
    expect(layoutOf(slide({ id: 'caps-lock', big: 'WHY ARE WE YELLING' }))).toBe('bubble');
    expect(layoutOf(slide({ id: 'finale', lists: [{ who: 'Your year', items: [] }] }))).toBe('receipt');
    expect(layoutOf(slide({ id: 'calls' }))).toBe('classic');
  });

  it('falls back to classic when the data for a layout is missing', () => {
    expect(layoutOf(slide({ id: 'reply-speed' }))).toBe('classic');
    expect(layoutOf(slide({ id: 'g-killer', bars: [...duel, ...duel] }))).toBe('classic');
    expect(layoutOf(slide({ id: 'streak' }))).toBe('classic'); // a link made before day dots existed
  });

  it('only names stories that exist', () => {
    const duo = pickSlides(parseExport(rickAndMorty(), 2026), 'mix', 15);
    const group = pickGroupSlides(parseGroupExport(smithFamily(), 2026), 'mix', 0, 15);
    const ids = new Set([...duo.pool, ...duo.slides, ...group.pool, ...group.slides].map((s) => s.id));
    for (const id of Object.keys(LAYOUT_BY_ID)) if (!['sorry', 'one-sided-gn', 'g-dead'].includes(id)) expect(ids).toContain(id);
  });
});

describe('spreadLayouts', () => {
  it('never shows the same layout twice in a row when it can be helped, and leaves pinned slides alone', () => {
    const s = (id: string, extra: Partial<Slide> = {}) => slide({ id, bars: duel, ...extra });
    const deck = [
      s('intro', { fixed: true }),
      s('sorry'),
      s('love'),
      s('reply-speed'),
      s('calls'),
      s('finale', { fixed: true, lists: [{ who: 'Your year', items: [] }] }),
    ];
    const out = spreadLayouts(deck, pinned);
    expect(out.map((x) => x.id)[0]).toBe('intro');
    expect(out.at(-1)!.id).toBe('finale');
    expect(new Set(out)).toEqual(new Set(deck));
    const kinds = out.map(layoutOf);
    for (let i = 1; i < kinds.length; i++) expect(kinds[i]).not.toBe(kinds[i - 1]);
  });

  it('spreads the real demo decks', () => {
    for (const { slides } of [
      pickSlides(parseExport(rickAndMorty(), 2026), 'mix', 15),
      pickGroupSlides(parseGroupExport(smithFamily(), 2026), 'mix', 0, 15),
    ]) {
      const kinds = slides.map(layoutOf);
      const special = kinds.filter((k, i) => k !== 'classic' && k === kinds[i - 1]);
      expect(special).toEqual([]);
      expect(new Set(kinds).size).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('day dots', () => {
  it('packs which days had messages, plus the highlighted run', () => {
    const d = dayDots(['2026-01-01', '2026-01-03', '2026-02-01'], 2026, ['2026-01-01', '2026-01-03'], ['2026-01-02', '2026-01-02']);
    expect(d.len).toBe(32);
    expect(d.hi).toEqual([0, 2]);
    expect(d.gap).toEqual([1, 1]);
    const on = daysOn(d);
    expect([on[0], on[1], on[2], on[31]]).toEqual([true, false, true, true]);
    expect(validDayDots(d)).toBe(true);
  });

  it('rejects crafted day data', () => {
    expect(validDayDots({ mask: '<script>', len: 3 })).toBe(false);
    expect(validDayDots({ mask: 'A', len: 999 })).toBe(false);
    expect(validDayDots({ mask: 'A', len: 6, hi: [5, 1] })).toBe(false);
  });

  it('ride along in story links', async () => {
    const deck = pickSlides(parseExport(rickAndMorty(), 2026), 'nice', 20).slides;
    const streak = deck.find((s) => s.id === 'streak')!;
    expect(streak.days).toBeDefined();
    const back = await decodeStory(await encodeStory({ year: 2026, slides: deck }));
    expect(back!.slides.find((s) => s.id === 'streak')!.days).toEqual(streak.days);
  });
});

describe('orderVersus', () => {
  it('puts the person the headline is about on top, even with the smaller number', () => {
    expect(orderVersus(slide({ id: 'reply-speed', bars: duel, who: 'Kai' })).bars![0].label).toBe('Kai');
    expect(orderVersus(slide({ id: 'reaching', bars: duel, who: 'Sam' })).bars![0].label).toBe('Sam');
  });

  it('puts the bigger number on top when the headline names nobody', () => {
    expect(orderVersus(slide({ id: 'reply-speed', bars: duel })).bars![0].label).toBe('Sam');
  });

  it('leaves other layouts alone', () => {
    expect(orderVersus(slide({ id: 'sorry', bars: duel })).bars![0].label).toBe('Kai');
  });

  it('keeps the order through a story link', async () => {
    const deck = pickSlides(parseExport(rickAndMorty(), 2026), 'nice', 20).slides;
    const back = await decodeStory(await encodeStory({ year: 2026, slides: deck }));
    for (const s of deck.filter((x) => layoutOf(x) === 'versus'))
      expect(back!.slides.find((x) => x.id === s.id)!.bars![0].label).toBe(s.bars![0].label);
  });
});

describe('rendering', () => {
  it('splits a value into number and unit only when it has one number', () => {
    expect(splitValue('12 min')).toEqual(['12', 'min']);
    expect(splitValue('2.7 per turn')).toEqual(['2.7', 'per turn']);
    expect(splitValue('1 h 42 min')).toEqual(['1 h 42 min', '']);
    expect(splitValue('3,430')).toEqual(['3,430', '']);
  });

  it('draws each layout', () => {
    const vs = renderSlide(slide({ id: 'reply-speed', bars: duel }), 0, 2026);
    expect(vs.classList).toContain('layout-versus');
    expect([...vs.querySelectorAll('.vs-name')].map((e) => e.textContent)).toEqual(['Kai', 'Sam']);
    expect(vs.querySelector('.vs-badge')!.textContent).toBe('VS');

    const tw = renderSlide(slide({ id: 'sorry', big: '12', bars: duel }), 0, 2026);
    expect(tw.querySelectorAll('.tw')).toHaveLength(2);
    expect(tw.querySelector('.tw-hi .tw-perch svg')).not.toBeNull(); // the mascot sits on the winner

    const bubble = renderSlide(slide({ id: 'caps-lock', big: 'WHY ARE WE YELLING' }), 0, 2026);
    expect(bubble.querySelector('.speech .shout')!.textContent).toBe('WHY ARE WE YELLING');

    const days = dayDots(['2026-01-01', '2026-01-02'], 2026, ['2026-01-01', '2026-01-02']);
    const dots = renderSlide(slide({ id: 'streak', big: '2 days', days }), 0, 2026);
    expect(dots.querySelectorAll('.dots-row')).toHaveLength(12);
    expect(dots.querySelectorAll('.dots i.hi')).toHaveLength(2);

    const rc = renderSlide(
      slide({
        id: 'finale',
        fixed: true,
        title: 'The Lovebirds',
        lists: [{ who: 'Your year', ranked: false, items: [{ text: 'messages', count: '5,478' }] }],
      }),
      0,
      2026,
    );
    expect(rc.querySelector('.paper-row')!.textContent).toBe('messages5,478');
    expect(rc.querySelector('.paper-total')!.textContent).toBe('The Lovebirds');
  });

  it('never puts chat text through innerHTML', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const n = renderSlide(slide({ id: 'reply-speed', title: evil, bars: [{ ...duel[0], label: evil }, duel[1]] }), 0, 2026);
    expect(n.querySelector('img')).toBeNull();
  });
});
