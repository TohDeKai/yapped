// Full-page screens around the story: the landing page (laptop and phone
// versions) and the laptop → phone hand-off. All copy goes in as text.

import type { Mascot } from '../engine/mascots';
import { DEFAULT_STORIES, MAX_STORIES, MIN_STORIES, type Mode } from '../engine/stats';
import { el, mascotEl } from './slide';
import { filesFromDrop } from './files';

const LOCK_ICON =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7CFFB2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
const UPLOAD_ICON =
  '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#7CFFB2" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>';
const CURSOR =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 2l16 10-7 1.5L9.5 21z" fill="#F6F4EE" stroke="#0B0B0F" stroke-width="1.5" stroke-linejoin="round"/></svg>';

/** Static, trusted markup (icons only). Never pass user data here. */
function icon(svg: string, cls = 'icon'): HTMLElement {
  const s = el('span', cls);
  s.innerHTML = svg;
  return s;
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `btn ${cls}`, label) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function link(text: string, href: string, cls: string): HTMLAnchorElement {
  const a = el('a', cls, text) as HTMLAnchorElement;
  a.href = href;
  return a;
}

/**
 * The site header. With `nav`, the wordmark goes home and "About" goes to the
 * about page. Screens holding a loaded chat leave it off, so a stray click
 * can't throw the chat away.
 */
export function header(nav = false): HTMLElement {
  const mark = el(nav ? 'a' : 'span', 'brand-mark', 'yapped', el('span', 'dot', '.'));
  if (nav) (mark as HTMLAnchorElement).href = '#';
  const pill = el('span', 'pill', '#Yapped2026');
  return el(
    'header',
    'site-header',
    mark,
    nav ? el('nav', 'site-nav', link('Help', '#help', 'nav-link'), link('About', '#about', 'nav-link'), pill) : pill,
  );
}

function privacyLine(text: string): HTMLElement {
  return el('p', 'privacy', icon(LOCK_ICON), text);
}

// ---------- export how-to animation (12 s loop, CSS only) ----------

/** Which app the export guide is for: Telegram Desktop, Telegram for macOS or WhatsApp. */
export type ExportApp = 'desktop' | 'mac' | 'whatsapp';

const APP_KEY = 'yapped-export-app';

function chatWindow(dots = '⋮', lastChat = 'Saved Messages'): HTMLElement {
  const chats = ['Mum', 'Mei', 'Work group', lastChat].map((n) =>
    el('div', `fake-chat${n === 'Mei' ? ' on' : ''}`, el('span', 'fake-avatar'), n),
  );
  return el(
    'div',
    'fake-app',
    el('div', 'fake-list', ...chats),
    el(
      'div',
      'fake-main',
      el('div', 'fake-top', el('span', '', 'Mei'), el('span', 'fake-dots', dots)),
      el('div', 'fake-msgs', el('div', 'fake-in', 'HAHAHAHA no way'), el('div', 'fake-out', 'ok see u at 7 leh')),
    ),
  );
}

function caption(n: number, before: string, hi: string, after = ''): HTMLElement {
  return el('div', 'anim-cap', el('span', 'anim-num', String(n)), el('span', '', before, el('span', 'hi', hi), after));
}

function animStage(label: string, ...scenes: HTMLElement[]): HTMLElement {
  const stage = el('div', 'anim-stage', ...scenes);
  stage.setAttribute('role', 'img');
  stage.setAttribute('aria-label', label);
  return el('div', 'export-anim', stage);
}

function desktopAnimation(): HTMLElement {
  const s1 = el('div', 'sc s1', chatWindow(), icon(CURSOR, 'cur c1'), caption(1, 'Open your chat in ', 'Telegram Desktop'));
  const s2 = el(
    'div',
    'sc s2',
    chatWindow(),
    el('div', 'fake-menu', el('div', '', 'Mute notifications'), el('div', '', 'Search'), el('div', 'on', 'Export chat history')),
    icon(CURSOR, 'cur c2'),
    caption(2, 'Click ⋮, then ', 'Export chat history'),
  );
  const s3 = el(
    'div',
    'sc s3',
    chatWindow(),
    el('div', 'fake-dim'),
    el(
      'div',
      'fake-dialog',
      el('div', 'fake-dialog-title', 'Chat export settings'),
      ...['Photos', 'Videos'].map((t) => el('div', 'fake-check', el('span', 'box'), t)),
      el('div', 'fake-label', 'FORMAT'),
      el('div', 'fake-radio', el('span', 'dot-off'), 'HTML'),
      el('div', 'fake-radio on', el('span', 'dot-on'), 'Machine-readable JSON'),
      el('div', 'fake-range', 'From: ', el('b', '', '1 Jan 2025'), ' till: present'),
      el('div', 'fake-export', 'Export'),
    ),
    icon(CURSOR, 'cur c3'),
    caption(3, 'Untick media, pick JSON, start from ', '1 Jan 2025'),
  );
  const s4 = el(
    'div',
    'sc s4',
    el(
      'div',
      'fake-folder',
      el('div', 'fake-path', 'Downloads › ChatExport_2026-12-14'),
      el('div', '', 'files'),
      el('div', '', 'stickers'),
      el('div', 'ghost-file', 'result.json'),
    ),
    el(
      'div',
      'fake-drop',
      mascotEl('yappy', 'fake-drop-mascot'),
      el('div', 'brand-mark small', 'yapped', el('span', 'dot', '.')),
      el('div', '', 'Drop result.json here'),
    ),
    el('div', 'drag', 'result.json', icon(CURSOR)),
    caption(4, 'Drag ', 'result.json', ' into Yapped'),
  );
  return animStage(
    'Animation: open your chat in Telegram Desktop, choose Export chat history from the three-dot menu, untick media, pick Machine-readable JSON and set the date range to start from 1 January 2025, then drag result.json into Yapped',
    s1,
    s2,
    s3,
    s4,
  );
}

/** One row of the Mac app's Export Chat window, with an optional switch that is off. */
function macRow(label: string, value: HTMLElement | string, cls = ''): HTMLElement {
  return el(
    'div',
    `mac-row${cls ? ` ${cls}` : ''}`,
    el('span', '', label),
    typeof value === 'string' ? el('span', 'mac-val', value) : value,
  );
}

function macAnimation(): HTMLElement {
  const off = () => el('span', 'mac-switch');
  const s1 = el('div', 'sc s1', chatWindow('⋯'), icon(CURSOR, 'cur c1'), caption(1, 'Open your chat in ', 'Telegram for macOS'));
  const s2 = el(
    'div',
    'sc s2',
    chatWindow('⋯'),
    el('div', 'fake-menu', el('div', '', 'Mute'), el('div', '', 'Search'), el('div', 'on', 'Export Chat')),
    icon(CURSOR, 'cur c2'),
    caption(2, 'Click ⋯, then ', 'Export Chat'),
  );
  const s3 = el(
    'div',
    'sc s3',
    chatWindow('⋯'),
    el('div', 'fake-dim'),
    el(
      'div',
      'mac-dialog',
      el('div', 'mac-title', 'Export Chat'),
      macRow('Media', off(), 'hi'),
      el('div', 'mac-group', macRow('From', el('b', '', '1 Jan 2025'), 'hi'), macRow('To', 'Present')),
      macRow('Encrypt Export', off(), 'hi'),
      el('div', 'mac-export', 'Export'),
    ),
    icon(CURSOR, 'cur c3m'),
    caption(3, 'Turn off Media and Encrypt Export, start from ', '1 Jan 2025'),
  );
  const s4 = el(
    'div',
    'sc s4',
    el(
      'div',
      'fake-folder',
      el('div', 'fake-path', 'Downloads'),
      el('div', 'ghost-file', '📁 ChatExport_2026-12-18'),
      el('div', 'fake-sub', 'css'),
      el('div', 'fake-sub', 'js'),
      el('div', 'fake-sub', 'messages.html'),
    ),
    el(
      'div',
      'fake-drop',
      mascotEl('yappy', 'fake-drop-mascot'),
      el('div', 'brand-mark small', 'yapped', el('span', 'dot', '.')),
      el('div', '', 'Drop the folder here'),
    ),
    el('div', 'drag', '📁 ChatExport', icon(CURSOR)),
    caption(4, 'Drag the whole ', 'export folder', ' into Yapped'),
  );
  return animStage(
    'Animation: open your chat in Telegram for macOS, choose Export Chat from the ⋯ menu, turn off Media and Encrypt Export and set From to 1 January 2025, then drag the whole export folder into Yapped',
    s1,
    s2,
    s3,
    s4,
  );
}

function whatsappAnimation(): HTMLElement {
  const s1 = el('div', 'sc s1', chatWindow('⋮', 'Badminton'), icon(CURSOR, 'cur c1'), caption(1, 'Open your chat in ', 'WhatsApp Web'));
  const s2 = el(
    'div',
    'sc s2',
    chatWindow('⋮', 'Badminton'),
    el('div', 'fake-menu', el('div', '', 'Contact info'), el('div', '', 'Mute notifications'), el('div', 'on', 'Export chat')),
    icon(CURSOR, 'cur c2'),
    caption(2, 'Click ⋮, then ', 'Export chat'),
  );
  const s3 = el(
    'div',
    'sc s3',
    chatWindow('⋮', 'Badminton'),
    el('div', 'fake-dim'),
    el(
      'div',
      'fake-dialog wa-dialog',
      el('div', 'fake-dialog-title', 'Export chat'),
      el('div', 'fake-radio', el('span', 'dot-off'), 'All messages'),
      el('div', 'fake-radio on', el('span', 'dot-on'), 'Custom date range'),
      el('div', 'fake-range', 'From: ', el('b', '', '1 Jan 2025'), ' to: today'),
      el('div', 'fake-export', 'Export'),
    ),
    icon(CURSOR, 'cur c3w'),
    caption(3, 'Pick a date range, start from ', '1 Jan 2025'),
  );
  const s4 = el(
    'div',
    'sc s4',
    el(
      'div',
      'fake-folder',
      el('div', 'fake-path', 'Downloads'),
      el('div', '', 'cat.jpg'),
      el('div', 'ghost-file', 'WhatsApp Chat - Mei.zip'),
    ),
    el(
      'div',
      'fake-drop',
      mascotEl('yappy', 'fake-drop-mascot'),
      el('div', 'brand-mark small', 'yapped', el('span', 'dot', '.')),
      el('div', '', 'Drop the zip here'),
    ),
    el('div', 'drag', 'Chat.zip', icon(CURSOR)),
    caption(4, 'Drag the ', 'zip', ' into Yapped'),
  );
  return animStage(
    'Animation: open your chat in WhatsApp Web, choose Export chat from the three-dot menu, pick a custom date range starting from 1 January 2025, then drag the zip into Yapped',
    s1,
    s2,
    s3,
    s4,
  );
}

const TAP = '<span class="tap-dot"></span>';

/** The iPhone version, for people already on their phone. */
function whatsappPhoneAnimation(): HTMLElement {
  const phone = (...kids: HTMLElement[]) => el('div', 'wa-phone', ...kids);
  const chat = () => [
    el('div', 'wa-top', el('span', 'fake-avatar'), el('b', '', 'Mei')),
    el('div', 'fake-msgs', el('div', 'fake-out', 'see u at 7 leh')),
  ];
  const s1 = el('div', 'sc s1', phone(...chat(), icon(TAP, 'tap t1')), caption(1, 'Tap ', 'their name', ' up top'));
  const s2 = el(
    'div',
    'sc s2',
    phone(
      el('div', 'wa-info', el('span', 'fake-avatar'), el('b', '', 'Mei')),
      el('div', 'wa-row', 'Starred messages'),
      el('div', 'wa-row on', 'Export chat'),
      el('div', 'wa-row', 'Clear chat'),
      icon(TAP, 'tap t2'),
    ),
    caption(2, 'Scroll down, tap ', 'Export chat'),
  );
  const s3 = el(
    'div',
    'sc s3',
    phone(
      ...chat(),
      el('div', 'wa-sheet', el('div', 'wa-row', 'With all media'), el('div', 'wa-row on', 'Without media')),
      icon(TAP, 'tap t3'),
    ),
    caption(3, 'Pick ', 'Without media', ', save to Files'),
  );
  const s4 = el(
    'div',
    'sc s4',
    phone(
      el('div', 'wa-yapped', mascotEl('yappy', 'fake-drop-mascot'), el('div', 'brand-mark small', 'yapped', el('span', 'dot', '.'))),
      el('div', 'wa-pick', 'Choose the zip'),
      icon(TAP, 'tap t4'),
    ),
    caption(4, 'Choose the ', 'zip', ' in Yapped'),
  );
  return animStage(
    'Animation: tap the name at the top of your WhatsApp chat, scroll down and tap Export chat, pick Without media and save it to Files, then choose the zip in Yapped',
    s1,
    s2,
    s3,
    s4,
  );
}

// ---------- landing ----------

export interface LandingState {
  phone: boolean;
  error?: string;
}

export interface LandingHandlers {
  /** One file, several, or the files from a dropped folder. */
  onFiles: (files: File[]) => void;
  onSendLink: () => void;
  onCopyLink: () => void;
}

/** What the drop zone asks for: [headline, what to choose]. */
const DROP_COPY = {
  telegram: ['Drag the export folder here', 'choose result.json or the messages files'],
  whatsapp: ['Drag the WhatsApp zip here', 'choose the .zip or .txt'],
  phone: ['Choose your WhatsApp export', 'the .zip or .txt you just saved'],
} as const;

interface DropZone {
  el: HTMLElement;
  ask: (what: keyof typeof DROP_COPY) => void;
}

function dropZone(onFiles: (f: File[]) => void): DropZone {
  const input = el('input') as HTMLInputElement;
  input.type = 'file';
  input.multiple = true;
  input.accept = '.json,.html,.htm,.zip,.txt,application/json,text/html,application/zip,text/plain';
  input.className = 'visually-hidden';
  const head = el('strong');
  const or = el('span', '', 'or ');
  const choose = el('span', 'link');
  const zone = el('label', 'drop', input, icon(UPLOAD_ICON), head, el('span', 'muted', or, choose));
  const ask: DropZone['ask'] = (what) => {
    [head.textContent, choose.textContent] = DROP_COPY[what];
    or.hidden = what === 'phone';
  };
  ask('telegram');
  input.addEventListener('change', () => input.files?.length && onFiles([...input.files]));
  zone.addEventListener('dragover', (e) => {
    e.preventDefault();
    zone.classList.add('over');
  });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    filesFromDrop(e.dataTransfer).then((f) => {
      if (f.length) onFiles(f);
    });
  });
  return { el: zone, ask };
}

const STEPS: Record<ExportApp, [string, string, string][]> = {
  desktop: [
    ['Open your chat in ', 'Telegram Desktop', '.'],
    ['Click ⋮ at the top right, then ', 'Export chat history', '.'],
    ['Untick photos and videos. Pick ', 'Machine-readable JSON', ' if you can (HTML works too).'],
    ['Start the date range at ', '1 Jan 2025', ' to compare with last year.'],
    ['Drag the ', 'export folder', ' in below.'],
  ],
  mac: [
    ['Open your chat in ', 'Telegram for macOS', '.'],
    ['Click ⋯ at the top right, then ', 'Export Chat', '.'],
    ['Turn off ', 'Media and Encrypt Export', '.'],
    ['Set From to ', '1 Jan 2025', ' to compare with last year.'],
    ['Drag the whole ', 'export folder', ' in below. Delete it once your story is made.'],
  ],
  whatsapp: [
    ['Open your chat in ', 'WhatsApp Web', ' or the Windows app.'],
    ['Click ⋮ at the top right, then ', 'Export chat', '.'],
    ['Pick a custom date range from ', '1 Jan 2025', ' to compare with last year.'],
    ['Drag the ', 'zip', ' in below.'],
  ],
};

const APP_NAME: Record<ExportApp, string> = { desktop: 'Telegram Desktop', mac: 'Telegram for macOS', whatsapp: 'WhatsApp' };
const ANIMATION: Record<ExportApp, () => HTMLElement> = { desktop: desktopAnimation, mac: macAnimation, whatsapp: whatsappAnimation };

const PHONE_STEPS: [string, string, string][] = [
  ['Open your chat and tap ', 'their name', ' at the top. On Android, tap ⋮, then More.'],
  ['Tap ', 'Export chat', ', then Without media.'],
  ['Save it to ', 'Files', ' or Drive.'],
  ['Choose that ', 'zip or txt', ' below.'],
];

const stepList = (steps: [string, string, string][]) =>
  el(
    'ol',
    'steps',
    ...steps.map(([a, b, c], i) => el('li', '', el('span', 'step-num', String(i + 1)), el('span', '', a, el('b', '', b), c))),
  );

function savedApp(): ExportApp | undefined {
  try {
    const app = sessionStorage.getItem(APP_KEY);
    return app && app in APP_NAME ? (app as ExportApp) : undefined;
  } catch {
    return undefined;
  }
}

/** A row of tabs that remembers the pick for this visit. */
function appTabs(apps: [ExportApp, string][], start: ExportApp, onShow: (app: ExportApp) => void): HTMLElement {
  const buttons = apps.map(([app, name]) => {
    const b = button(name, 'tab', () => {
      try {
        sessionStorage.setItem(APP_KEY, app);
      } catch {
        /* private mode: just don't remember */
      }
      show(app);
    });
    b.setAttribute('role', 'tab');
    b.dataset.app = app;
    return b;
  });
  function show(app: ExportApp) {
    buttons.forEach((b) => {
      const on = b.dataset.app === app;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    onShow(app);
  }
  show(start);
  const tabs = el('div', 'tabs app-tabs', ...buttons);
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Which app is your chat in?');
  return tabs;
}

/** The app switch, the animation and the numbered steps, for whichever app is picked. */
function exportGuide(drop: DropZone): { tabs: HTMLElement; guide: HTMLElement } {
  const guide = el('div', 'export-guide');
  const tabs = appTabs(
    (['desktop', 'mac', 'whatsapp'] as const).map((a) => [a, APP_NAME[a]]),
    savedApp() ?? 'desktop',
    (app) => {
      guide.dataset.app = app;
      const more =
        app === 'whatsapp'
          ? el('p', 'tip', 'On the Mac app or your phone? Open the chat’s info, then ', el('b', '', 'Export chat'), ', without media.')
          : null;
      guide.replaceChildren(ANIMATION[app](), stepList(STEPS[app]), ...(more ? [more] : []));
      drop.ask(app === 'whatsapp' ? 'whatsapp' : 'telegram');
    },
  );
  return { tabs, guide };
}

/** On a phone, WhatsApp can export right there. Telegram needs a laptop. */
function phonePanel(drop: DropZone, error: HTMLElement, h: LandingHandlers): HTMLElement {
  const body = el('div', 'export-guide');
  const whatsapp = () => {
    drop.el.hidden = false;
    drop.ask('phone');
    return [el('h2', 'panel-title', 'Make yours right here'), whatsappPhoneAnimation(), stepList(PHONE_STEPS)];
  };
  const telegram = () => {
    drop.el.hidden = true;
    drop.ask('telegram');
    const reveal = button('I already have result.json on this phone', 'link-btn', () => {
      drop.el.hidden = false;
      reveal.hidden = true;
    });
    return [
      mascotEl('sloth', 'panel-mascot'),
      el('h2', 'panel-title', 'Exporting needs a laptop'),
      el('p', 'panel-sub', 'Telegram’s phone app can’t export chats. Send this link to yourself and open it on Telegram Desktop later.'),
      el('p', 'tip', 'Tip: share it to ', el('b', '', 'Saved Messages'), ' in Telegram. It’ll be waiting when you open Desktop.'),
      button('Send me the link', 'primary big', h.onSendLink),
      button('Copy link', 'ghost big', h.onCopyLink),
      reveal,
    ];
  };
  const saved = savedApp() ?? 'whatsapp';
  const tabs = appTabs(
    [
      ['whatsapp', 'WhatsApp'],
      ['desktop', 'Telegram'],
    ],
    saved === 'mac' ? 'desktop' : saved,
    (app) => {
      body.dataset.app = app;
      body.replaceChildren(...(app === 'whatsapp' ? whatsapp() : telegram()));
    },
  );
  return el('section', 'panel', tabs, body, link('Stuck exporting? See the fixes →', '#help', 'about-link help-link'), drop.el, error);
}

export function renderLanding(state: LandingState, h: LandingHandlers): HTMLElement {
  const error = el('p', 'error', state.error ?? '', state.error ? link(' See the fixes →', '#help', 'error-help') : null);
  error.setAttribute('role', 'alert');
  const drop = dropZone(h.onFiles);

  const hero = el(
    'section',
    'hero',
    mascotEl('yappy', 'hero-mascot'),
    el('h1', 'hero-title', 'Your chat, wrapped. Your yap, ', el('span', 'pink', 'exposed.')),
    el(
      'p',
      'hero-sub',
      'See who yaps more, replies slower and laughs loudest in your Telegram or WhatsApp chat this year, as slides ready for your Story.',
    ),
    el('div', 'mascot-row', ...(['durian', 'owl', 'tick', 'gremlin', 'sloth'] as const).map((m) => mascotEl(m, 'mini-mascot'))),
    privacyLine(
      state.phone
        ? 'Runs in your browser. Your chat never leaves this phone.'
        : 'Runs in your browser. Your chat never leaves this computer.',
    ),
    link('Open source, nothing saved. Don’t take our word for it →', '#about', 'about-link'),
  );

  let panel: HTMLElement;
  if (state.phone) {
    panel = phonePanel(drop, error, h);
  } else {
    const g = exportGuide(drop);
    panel = el(
      'section',
      'panel',
      el('div', 'panel-head', el('h2', 'panel-title', 'Make yours in 2 minutes')),
      g.tabs,
      g.guide,
      link('Stuck exporting? See the fixes →', '#help', 'about-link help-link'),
      drop.el,
      error,
    );
  }

  return el('div', `landing${state.phone ? ' is-phone' : ''}`, header(true), el('main', 'landing-main', hero, panel));
}

// ---------- pick a mode ----------

export const MODE_INFO: Record<Mode, { name: string; line: string; mascot: Mascot }> = {
  nice: { name: 'Sayang', line: 'The sweet version. Streaks, goodnights and all the love.', mascot: 'prata' },
  roast: { name: 'Roast', line: 'No mercy. Dry texts, ghosting and who is carrying who.', mascot: 'chilli' },
  mix: { name: 'Mix', line: 'A bit of both. Sweet, then savage.', mascot: 'yappy' },
};

export interface ModePickerOptions {
  who: string; // "Kai and Mei", or the group's name
  year: number;
  /** The most stories this chat can fill. Picking more shows a note. */
  available?: number;
  onPick: (mode: Mode, count: number) => void;
}

/** "How many stories?" A range input from 6 to 20, starting at 10. */
function storyCount(available: number | undefined): { el: HTMLElement; value: () => number } {
  const input = el('input', 'count-slider') as HTMLInputElement;
  input.type = 'range';
  input.min = String(MIN_STORIES);
  input.max = String(MAX_STORIES);
  input.step = '1';
  input.value = String(DEFAULT_STORIES);
  input.id = 'story-count';
  const value = el('span', 'count-value', String(DEFAULT_STORIES));
  const note = el('p', 'count-note');
  note.setAttribute('aria-live', 'polite');
  const label = el('label', 'count-label', 'How many stories? ', value);
  label.setAttribute('for', input.id);
  const update = () => {
    const n = Number(input.value);
    value.textContent = String(n);
    input.style.setProperty('--fill', `${((n - MIN_STORIES) / (MAX_STORIES - MIN_STORIES)) * 100}%`);
    note.textContent =
      available !== undefined && n > available ? `This chat only has ${available} stories, so you'll get ${available}.` : '';
  };
  input.addEventListener('input', update);
  update();
  const hints = el('div', 'count-hints', el('span', '', 'Quick'), el('span', '', 'Classic'), el('span', '', 'Extra long'));
  return { el: el('div', 'story-count', label, input, hints, note), value: () => Number(input.value) };
}

export function renderModePicker(o: ModePickerOptions): HTMLElement {
  const count = storyCount(o.available);
  const cards = (['nice', 'roast', 'mix'] as Mode[]).map((m) => {
    const info = MODE_INFO[m];
    const b = el(
      'button',
      `mode-card mode-${m}`,
      mascotEl(info.mascot, 'mode-mascot'),
      el('span', 'mode-name', info.name),
      el('span', 'mode-line', info.line),
    ) as HTMLButtonElement;
    b.type = 'button';
    b.dataset.mode = m;
    b.addEventListener('click', () => o.onPick(m, count.value()));
    return b;
  });
  return el(
    'div',
    'mode-picker',
    header(),
    el(
      'main',
      'mode-main',
      el('div', 'eyebrow', 'PICK YOUR VIBE'),
      el('h1', 'mode-title', `How should we wrap ${o.who}'s ${o.year}?`),
      count.el,
      el('div', 'mode-cards', ...cards),
      el('p', 'muted center', 'You can watch the other version at the end.'),
    ),
  );
}

// ---------- groups: which one is you? ----------

const MAX_MEMBERS_SHOWN = 12;

export interface MemberPickerOptions {
  title: string;
  year: number;
  members: string[]; // most active first
  bots: boolean[]; // likely bots, ticked to leave out from the start
  /** `me` is you (or undefined), `leaveOut` the members to drop before any stats. */
  onPick: (me: number | undefined, leaveOut: number[]) => void;
}

export function renderMemberPicker(o: MemberPickerOptions): HTMLElement {
  const idx = o.members.map((_, i) => i);
  const flagged = idx.filter((i) => o.bots[i]);
  // Everyone flagged as a bot, then the most active people, each once.
  const listed = [...new Set([...flagged, ...idx.slice(0, MAX_MEMBERS_SHOWN)])];
  const checks = new Map<number, HTMLInputElement>();
  const leaveOut = (me?: number) => listed.filter((i) => checks.get(i)!.checked && i !== me).sort((a, b) => a - b);
  let picked: number | undefined;

  // "You" options follow the ticks: the most active people who aren't ticked, up to 12.
  const candidates = [...new Set([...idx.slice(0, MAX_MEMBERS_SHOWN + flagged.length), ...flagged])].sort((a, b) => a - b);
  const people = candidates.map((i) => {
    const b = button(o.members[i], 'member', () => {
      picked = picked === i ? undefined : i; // tap again to unselect
      refresh();
    });
    b.dataset.who = String(i);
    return b;
  });
  const next = button('', 'primary big continue', () => o.onPick(picked, leaveOut(picked)));
  const refresh = () => {
    if (picked !== undefined && checks.get(picked)?.checked) picked = undefined; // ticked = left out, so not you
    let shown = 0;
    candidates.forEach((i, k) => {
      const show = !checks.get(i)?.checked && shown < MAX_MEMBERS_SHOWN;
      people[k].hidden = !show;
      if (show) shown++;
      if (!show && picked === i) picked = undefined;
      people[k].setAttribute('aria-pressed', String(picked === i));
    });
    next.textContent = picked === undefined ? 'Continue without picking' : 'Continue';
  };

  const rows = listed.map((i) => {
    const box = el('input') as HTMLInputElement;
    box.type = 'checkbox';
    box.checked = o.bots[i];
    box.addEventListener('click', refresh); // fires after the tick flips, for mouse and keyboard
    checks.set(i, box);
    return el('label', `leave-out${o.bots[i] ? ' is-bot' : ''}`, box, el('span', '', o.members[i]));
  });
  refresh();
  return el(
    'div',
    'mode-picker member-picker',
    header(),
    el(
      'main',
      'mode-main',
      el('div', 'eyebrow', `${o.title.toUpperCase()} · ${o.year}`),
      el('h1', 'mode-title', 'Which one is you?'),
      el('p', 'hero-sub', 'Optional. We’ll mark you on the leaderboards and add a slide about your year in the group.'),
      el('div', 'members', ...people),
      el(
        'section',
        'leave-outs',
        el('h2', 'leave-title', 'Leave out bots'),
        el('p', 'muted', 'We ticked the ones that look like bots. Untick anyone who isn’t. Ticked members are left out of every slide.'),
        el('div', 'leave-list', ...rows),
      ),
      next,
    ),
  );
}

// ---------- laptop → phone hand-off ----------

export interface HandoffOptions {
  who: string; // "Kai and Mei", or the group's name
  year: number;
  count: number;
  url: string;
  /** SVG markup from our own QR generator (contains no user text). */
  qr: string;
  onCopy: () => void;
  onWatchHere: () => void;
}

export function renderHandoff(o: HandoffOptions): HTMLElement {
  const qr = el('div', 'qr');
  qr.innerHTML = o.qr; // generated locally by the qrcode library: paths only
  qr.setAttribute('role', 'img');
  qr.setAttribute('aria-label', 'QR code that opens your Yapped story on your phone');

  return el(
    'div',
    'handoff',
    header(),
    el(
      'main',
      'handoff-main',
      el(
        'section',
        'handoff-copy',
        el('div', 'eyebrow', `READY · ${o.count} SLIDES`),
        el('h1', 'handoff-title', `${o.who}'s ${o.year} is ready. Watch it on your phone.`),
        el('p', 'hero-sub', 'Point your phone camera at the code. Your story opens right there, ready to post to Instagram.'),
        el(
          'div',
          'note',
          icon(LOCK_ICON),
          el(
            'p',
            '',
            'Your stats live in the link, nothing is uploaded. ',
            el('b', '', 'Keep it to yourself'),
            ': anyone with it can see your story.',
          ),
        ),
        el('div', 'row', button('Copy link', 'ghost big', o.onCopy), button('Watch here instead', 'link-btn', o.onWatchHere)),
      ),
      el(
        'section',
        'handoff-qr',
        qr,
        el('p', 'muted center', 'No camera? Copy the link and send it to ', el('b', '', 'Saved Messages'), ' in Telegram.'),
      ),
    ),
  );
}
