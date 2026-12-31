// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHandoff, renderLanding, renderMemberPicker, renderModePicker } from '../src/ui/screens';

describe('handoff screen (laptop → phone)', () => {
  const opts = () => ({
    who: 'Kai and <b>Mei</b>',
    year: 2026,
    count: 10,
    url: 'https://yapped.example/#s=v1.abc',
    qr: '<svg viewBox="0 0 10 10"><path d="M0 0h1v1H0z"/></svg>',
    onCopy: vi.fn(),
    onWatchHere: vi.fn(),
  });

  it('names both people as text and shows the QR code', () => {
    const el = renderHandoff(opts());
    expect(el.querySelector('h1')!.textContent).toBe("Kai and <b>Mei</b>'s 2026 is ready. Watch it on your phone.");
    expect(el.querySelector('h1 b')).toBeNull();
    expect(el.querySelector('.qr svg')).not.toBeNull();
  });

  it('warns that anyone with the link can see the story', () => {
    expect(renderHandoff(opts()).textContent).toMatch(/Keep it to yourself: anyone with it can see your story/);
  });

  it('copies the link or plays the story here', () => {
    const o = opts();
    const el = renderHandoff(o);
    const btn = (label: string) => [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(label)) as HTMLButtonElement;
    btn('Copy link').click();
    btn('Watch here instead').click();
    expect(o.onCopy).toHaveBeenCalled();
    expect(o.onWatchHere).toHaveBeenCalled();
  });
});

describe('landing', () => {
  const handlers = () => ({ onFiles: vi.fn(), onSendLink: vi.fn(), onCopyLink: vi.fn() });

  const pickTab = (root: HTMLElement, name: RegExp) =>
    [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => name.test(b.textContent ?? ''))!.click();
  beforeEach(() => sessionStorage.clear());

  it('on a laptop: shows the export steps, the animation and a drop zone', () => {
    const el = renderLanding({ phone: false }, handlers());
    expect(el.querySelector('.export-anim')).not.toBeNull();
    expect(el.querySelector('input[type=file]')).not.toBeNull();
    expect(el.textContent).toMatch(/Machine-readable JSON/);
  });

  it('takes result.json or the HTML pages, several at once', () => {
    const h = handlers();
    const el = renderLanding({ phone: false }, h);
    const input = el.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.multiple).toBe(true);
    expect(input.accept).toMatch(/\.json/);
    expect(input.accept).toMatch(/\.html/);
    expect(el.querySelector('.drop')!.textContent).toMatch(/export folder/);
    const files = [new File(['a'], 'messages.html'), new File(['b'], 'messages2.html')];
    Object.defineProperty(input, 'files', { value: files });
    input.dispatchEvent(new Event('change'));
    expect(h.onFiles).toHaveBeenCalledWith(files);
  });

  it('asks for two years of chat, from 1 Jan 2025, in the steps and the animation', () => {
    const el = renderLanding({ phone: false }, handlers());
    expect(el.querySelector('.steps')!.textContent).toMatch(/1 Jan 2025/);
    expect(el.querySelector('.fake-dialog')!.textContent).toMatch(/1 Jan 2025/);
  });

  describe('app switch', () => {
    beforeEach(() => sessionStorage.clear());
    const tab = (root: HTMLElement, name: RegExp) =>
      [...root.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => name.test(b.textContent ?? ''))!;

    it('starts on Telegram Desktop, with a Telegram for macOS option', () => {
      const el = renderLanding({ phone: false }, handlers());
      expect(tab(el, /Telegram Desktop/).getAttribute('aria-selected')).toBe('true');
      expect(tab(el, /macOS/).getAttribute('aria-selected')).toBe('false');
      expect(el.querySelector('.fake-dialog')).not.toBeNull();
    });

    it('swaps in the Mac animation and steps: Media and Encrypt Export off, from 1 Jan 2025, drag the folder', () => {
      const el = renderLanding({ phone: false }, handlers());
      tab(el, /macOS/).click();
      expect(tab(el, /macOS/).getAttribute('aria-selected')).toBe('true');
      expect(el.querySelector('.fake-dialog')).toBeNull();
      const dialog = el.querySelector('.mac-dialog')!.textContent!;
      expect(dialog).toMatch(/Media/);
      expect(dialog).toMatch(/Encrypt Export/);
      expect(dialog).toMatch(/1 Jan 2025/);
      const steps = el.querySelector('.steps')!.textContent!;
      expect(steps).toMatch(/Export Chat/);
      expect(steps).toMatch(/Encrypt Export/);
      expect(steps).toMatch(/1 Jan 2025/);
      expect(steps).toMatch(/export folder/);
      expect(steps).not.toMatch(/JSON/);
    });

    it('remembers the pick when the landing page is drawn again', () => {
      tab(renderLanding({ phone: false }, handlers()), /macOS/).click();
      const again = renderLanding({ phone: false }, handlers());
      expect(tab(again, /macOS/).getAttribute('aria-selected')).toBe('true');
      expect(again.querySelector('.mac-dialog')).not.toBeNull();
    });
  });

  it('on a phone: explains that a Telegram export needs a laptop and offers to send the link', () => {
    const h = handlers();
    const el = renderLanding({ phone: true }, h);
    pickTab(el, /Telegram/);
    expect(el.textContent).toMatch(/Exporting needs a laptop/);
    const send = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Send me the link')) as HTMLButtonElement;
    send.click();
    expect(h.onSendLink).toHaveBeenCalled();
  });

  it('on a phone: still lets people pick a result.json they already have', () => {
    const el = renderLanding({ phone: true }, handlers());
    pickTab(el, /Telegram/);
    const reveal = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('already have result.json')) as HTMLButtonElement;
    expect(el.querySelector('.drop')!.hasAttribute('hidden')).toBe(true);
    reveal.click();
    expect(el.querySelector('.drop')!.hasAttribute('hidden')).toBe(false);
  });

  it('on a phone: starts on WhatsApp, with its steps and the file picker ready', () => {
    const el = renderLanding({ phone: true }, handlers());
    expect(el.querySelector('.steps')!.textContent).toMatch(/Export chat.*Without media/);
    expect(el.querySelector('.export-anim')).not.toBeNull();
    expect(el.querySelector('.drop')!.hasAttribute('hidden')).toBe(false);
    expect(el.textContent).not.toMatch(/needs a laptop/);
  });

  it('on a laptop: the WhatsApp tab swaps the steps, the animation and what the drop zone asks for', () => {
    const el = renderLanding({ phone: false }, handlers());
    pickTab(el, /WhatsApp/);
    expect(el.querySelector('.steps')!.textContent).toMatch(/Export chat.*1 Jan 2025.*zip/);
    expect(el.querySelector('.wa-dialog')).not.toBeNull();
    expect(el.querySelector('.drop')!.textContent).toMatch(/WhatsApp zip/);
    expect((el.querySelector('input[type=file]') as HTMLInputElement).accept).toMatch(/\.zip,\.txt/);
    pickTab(el, /Desktop/);
    expect(el.querySelector('.drop')!.textContent).toMatch(/export folder/);
  });

  it('can show an error, as text', () => {
    const el = renderLanding({ phone: false, error: 'That file isn’t <i>JSON</i>' }, handlers());
    expect(el.querySelector('.error')!.textContent).toContain('That file isn’t <i>JSON</i>');
    expect(el.querySelector('.error i')).toBeNull();
  });
});

describe('mode picker', () => {
  it('offers Sayang, Roast and Mix, and reports the pick', () => {
    const onPick = vi.fn();
    const el = renderModePicker({ who: 'Kai and <i>Sam</i>', year: 2026, onPick });
    expect(el.querySelector('h1')!.textContent).toMatch(/Kai and <i>Sam<\/i>/);
    expect(el.querySelector('h1 i')).toBeNull();
    const cards = [...el.querySelectorAll('button.mode-card')] as HTMLButtonElement[];
    expect(cards.map((c) => c.dataset.mode)).toEqual(['nice', 'roast', 'mix']);
    expect(cards[0].textContent).toMatch(/Sayang/);
    expect(cards[1].textContent).toMatch(/Roast/);
    cards[1].click();
    expect(onPick).toHaveBeenCalledWith('roast', 10);
  });

  it('says you can watch the other version at the end', () => {
    const el = renderModePicker({ who: 'Kai and Sam', year: 2026, onPick: vi.fn() });
    expect(el.textContent).toMatch(/other version at the end/);
  });
});

describe('story count slider', () => {
  const slider = (el: HTMLElement) => el.querySelector('input[type=range]') as HTMLInputElement;
  const slide = (el: HTMLElement, n: number) => {
    slider(el).value = String(n);
    slider(el).dispatchEvent(new Event('input'));
  };

  it('goes from 6 to 20, starting at 10', () => {
    const el = renderModePicker({ who: 'Kai and Sam', year: 2026, onPick: vi.fn() });
    expect([slider(el).min, slider(el).max, slider(el).value]).toEqual(['6', '20', '10']);
    expect(el.querySelector('.count-value')!.textContent).toBe('10');
  });

  it('sends the picked number with the vibe', () => {
    const onPick = vi.fn();
    const el = renderModePicker({ who: 'Kai and Sam', year: 2026, onPick });
    slide(el, 15);
    expect(el.querySelector('.count-value')!.textContent).toBe('15');
    (el.querySelector('button.mode-card[data-mode=mix]') as HTMLButtonElement).click();
    expect(onPick).toHaveBeenCalledWith('mix', 15);
  });

  it('says so when the chat has fewer stories than picked', () => {
    const el = renderModePicker({ who: 'Kai and Sam', year: 2026, available: 13, onPick: vi.fn() });
    const note = () => el.querySelector('.count-note')!.textContent;
    expect(note()).toBe('');
    slide(el, 16);
    expect(note()).toMatch(/only has 13 stories/);
  });
});

describe('member picker (groups)', () => {
  const members = Array.from({ length: 20 }, (_, i) => (i === 0 ? '<b>Kai</b>' : i === 3 ? 'Rose Bot' : `Member ${i}`));
  const bots = members.map((m) => m === 'Rose Bot');
  const opts = (onPick = vi.fn()) => ({ title: 'Kopi Gang', year: 2026, members, bots, onPick });
  const boxes = (el: HTMLElement) => [...el.querySelectorAll('input[type=checkbox]')] as HTMLInputElement[];
  const go = (el: HTMLElement) => el.querySelector('button.continue') as HTMLButtonElement;
  const member = (el: HTMLElement, i: number) => el.querySelector(`button.member[data-who="${i}"]`) as HTMLButtonElement;

  it('lists up to 12 people to pick from, as text, leaving out likely bots', () => {
    const el = renderMemberPicker(opts());
    const people = [...el.querySelectorAll('button.member')].filter((b) => !(b as HTMLElement).hidden);
    expect(people).toHaveLength(12);
    expect(people[0].textContent).toBe('<b>Kai</b>');
    expect(el.querySelector('button.member b')).toBeNull();
    expect(people.map((b) => b.textContent)).not.toContain('Rose Bot');
  });

  it('brings an unticked bot back as someone you can pick, and hides anyone you tick', () => {
    const el = renderMemberPicker(opts());
    const names = () => [...el.querySelectorAll('button.member')].filter((b) => !(b as HTMLElement).hidden).map((b) => b.textContent);
    const find = (name: string) => boxes(el).find((x) => x.closest('label')!.textContent === name)!;
    expect(names()).not.toContain('Rose Bot');
    find('Rose Bot').click();
    expect(names()).toContain('Rose Bot');
    find('Member 5').click();
    expect(names()).not.toContain('Member 5');
  });

  it('lists members to leave out, with likely bots already ticked', () => {
    const el = renderMemberPicker(opts());
    const b = boxes(el);
    expect(b.length).toBeGreaterThanOrEqual(12);
    expect(b.filter((x) => x.checked).map((x) => x.closest('label')!.textContent)).toEqual(['Rose Bot']);
  });

  it('picking a name only selects it; Continue moves on', () => {
    const onPick = vi.fn();
    const el = renderMemberPicker(opts(onPick));
    expect(go(el).textContent).toBe('Continue without picking');
    member(el, 2).click();
    expect(onPick).not.toHaveBeenCalled();
    expect(member(el, 2).getAttribute('aria-pressed')).toBe('true');
    expect(go(el).textContent).toBe('Continue');
    member(el, 4).click();
    expect(member(el, 2).getAttribute('aria-pressed')).toBe('false');
    go(el).click();
    expect(onPick).toHaveBeenLastCalledWith(4, [3]);
  });

  it('tapping your name again unselects it', () => {
    const onPick = vi.fn();
    const el = renderMemberPicker(opts(onPick));
    member(el, 2).click();
    member(el, 2).click();
    expect(go(el).textContent).toBe('Continue without picking');
    go(el).click();
    expect(onPick).toHaveBeenLastCalledWith(undefined, [3]);
  });

  it('lets you untick a bot or tick someone else', () => {
    const onPick = vi.fn();
    const el = renderMemberPicker(opts(onPick));
    const find = (name: string) => boxes(el).find((x) => x.closest('label')!.textContent === name)!;
    find('Rose Bot').click();
    find('Member 5').click();
    go(el).click();
    expect(onPick).toHaveBeenLastCalledWith(undefined, [5]);
  });

  it('never leaves you out: ticking the person you picked unselects them', () => {
    const onPick = vi.fn();
    const el = renderMemberPicker(opts(onPick));
    member(el, 2).click();
    boxes(el)
      .find((x) => x.closest('label')!.textContent === 'Member 2')!
      .click();
    expect(member(el, 2).hidden).toBe(true);
    go(el).click();
    expect(onPick).toHaveBeenLastCalledWith(undefined, [2, 3]);
  });
});
