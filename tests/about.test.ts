// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { gallery } from '../src/about/gallery';
import { GROUP_TONE } from '../src/engine/group';
import { TONE } from '../src/engine/stats';
import { HOW } from '../src/about/how';
import { renderAbout } from '../src/ui/about';
import { renderLanding } from '../src/ui/screens';

const ids = (kind: 'duo' | 'group') => gallery(kind).map((c) => c.slide.id);
// Only quiet chats get the warm-up story; the demo chats are busy.
const QUIET_ONLY = new Set(['warm-up', 'g-warm-up']);

describe('story gallery', () => {
  it('shows every 1-on-1 story, both finales, once each', () => {
    const got = ids('duo');
    for (const id of [...Object.keys(TONE).filter((i) => !QUIET_ONLY.has(i)), 'intro', 'yapper', 'clock', 'vocab'])
      expect(got).toContain(id);
    expect(got.filter((i) => i === 'finale')).toHaveLength(2);
    expect(new Set(got.filter((i) => i !== 'finale')).size).toBe(got.length - 2);
  });

  it('shows every group story', () => {
    const got = ids('group');
    for (const id of [...Object.keys(GROUP_TONE).filter((i) => !QUIET_ONLY.has(i)), 'g-intro', 'g-yappers', 'clock', 'g-vocab', 'g-finale'])
      expect(got).toContain(id);
  });

  it('stars Rick and Morty, and the group stars the Smiths', () => {
    const duo = gallery('duo').map((c) => JSON.stringify(c.slide));
    expect(duo.some((s) => s.includes('Rick'))).toBe(true);
    expect(duo.some((s) => s.includes('Morty'))).toBe(true);
    expect(gallery('group').some((c) => JSON.stringify(c.slide).includes('Jerry'))).toBe(true);
  });

  it('explains how every story is worked out, in a line or two', () => {
    for (const kind of ['duo', 'group'] as const)
      for (const id of ids(kind)) {
        expect(HOW[id], id).toBeTruthy();
        expect(HOW[id].split(' ').length, id).toBeLessThanOrEqual(25);
      }
  });

  it('names the person, not a number, on receipt rows about one person', () => {
    for (const kind of ['duo', 'group'] as const) {
      const cards = gallery(kind).map((c) => c.slide);
      const byKicker = new Map(cards.filter((s) => s.who).map((s) => [s.kicker, s.who]));
      const rows = cards.filter((s) => s.id.endsWith('finale')).flatMap((s) => s.lists![0].items);
      const named = rows.filter((r) => byKicker.has(r.text));
      expect(named.length, kind).toBeGreaterThan(0);
      for (const r of named) expect(r.count).toBe(byKicker.get(r.text));
    }
  });

  it('labels each card with the decks it shows up in', () => {
    const labels = new Set(gallery('duo').map((c) => c.label));
    expect(labels).toEqual(new Set(['In every deck', 'Last slide, nice', 'Last slide, roast', 'Nice', 'Roast', 'Nice or roast']));
  });
});

describe('about page', () => {
  const page = () => renderAbout();
  const hrefs = (el: HTMLElement) => [...el.querySelectorAll('a')].map((a) => a.getAttribute('href'));

  it('says nothing is saved and links the repo and the subreddit, with no email', () => {
    const el = page();
    expect(el.textContent).toMatch(/Nothing is saved/);
    expect(el.textContent).toMatch(/Open source/);
    expect(hrefs(el)).toEqual(expect.arrayContaining(['https://github.com/TohDeKai/yapped', 'https://www.reddit.com/r/Yapped/']));
    expect(hrefs(el).some((h) => h?.startsWith('mailto:'))).toBe(false);
  });

  it('opens outside links in a new tab without leaking the opener', () => {
    const gh = page().querySelector('a[href^="https://github.com"]')!;
    expect(gh.getAttribute('target')).toBe('_blank');
    expect(gh.getAttribute('rel')).toContain('noopener');
  });

  it('switches the gallery between 1-on-1 and group stories', () => {
    const el = page();
    const count = () => el.querySelectorAll('.gallery-card').length;
    expect(count()).toBe(gallery('duo').length);
    const groupTab = [...el.querySelectorAll('button')].find((b) => b.textContent === 'Group chats')!;
    groupTab.click();
    expect(count()).toBe(gallery('group').length);
    expect(groupTab.getAttribute('aria-selected')).toBe('true');
  });

  it('credits de kai in the footer', () => {
    const a = page().querySelector('footer.about-footer a[href="https://www.tohdekai.com/"]')!;
    expect(a.parentElement!.textContent).toBe('built by de kai');
  });

  it('is linked from the landing page', () => {
    const el = renderLanding({ phone: false }, { onFiles: () => {}, onSendLink: () => {}, onCopyLink: () => {} });
    expect(hrefs(el).filter((h) => h === '#about').length).toBe(2);
  });
});
