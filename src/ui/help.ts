// The Help page: fixes for the ways a Telegram export goes wrong, so people
// who get stuck before the first slide can get unstuck.

import { REDDIT_URL } from '../config';
import type { Mascot } from '../engine/mascots';
import { link } from './about';
import { header } from './screens';
import { el, mascotEl } from './slide';

export interface HelpItem {
  /** The element id, so tests and CSS can find each item. */
  id: string;
  q: string;
  /** Paragraphs. Each is plain text or text with bold parts, as [text, bold, text, ...]. */
  a: (string | string[])[];
  mascot: Mascot;
  /** A 5-second loop that shows the fix, from public/help/: <name>.mp4 plus <name>.png, its last frame. */
  clip?: { name: string; alt: string };
}

export const TELEGRAM_DESKTOP_URL = 'https://desktop.telegram.org/';

export const HELP: HelpItem[] = [
  {
    id: 'help-no-export',
    q: 'No “Export chat history”, or no JSON option',
    mascot: 'ghost',
    clip: {
      name: 'telegram-desktop',
      alt: 'No JSON option? Mac App Store: crossed out, exports HTML only. desktop.telegram.org: ticked, Telegram Desktop, exports JSON. The Mac App Store app only exports HTML. Get Telegram Desktop instead.',
    },
    a: [
      [
        'Open the chat, click ',
        '⋮',
        ' at the top right, and it should be in that menu. Not there? You probably have the wrong Telegram app.',
      ],
      ['The Mac App Store app only exports HTML. Get ', 'Telegram Desktop', ' from desktop.telegram.org.'],
    ],
  },
  {
    id: 'help-slow',
    q: 'The export is huge or taking forever',
    mascot: 'sloth',
    clip: {
      name: 'slow-export',
      alt: 'Taking forever? In the chat export settings, Photos and Videos get unticked and From is set to 1 Jan 2025.',
    },
    a: [
      [
        'In the export window, untick ',
        'photos, videos',
        ' and every other media box. Yapped only needs the text, so the export stays small and fast.',
      ],
    ],
  },
  {
    id: 'help-json',
    q: 'Yapped says my file isn’t valid',
    mascot: 'chilli',
    clip: {
      name: 'pick-json',
      alt: 'Got HTML files? In the chat export settings, Format switches from HTML to Machine-readable JSON.',
    },
    a: [
      ['Set the format to ', 'Machine-readable JSON', ', not HTML. HTML gives you a folder of web pages that Yapped can’t read.'],
      ['Then drag in ', 'result.json', ' from the export folder, not the whole folder.'],
      'No JSON option at all? You have the Mac App Store app. See the first question.',
    ],
  },
  {
    id: 'help-date',
    q: 'Why start from 1 Jan 2025?',
    mascot: 'calendar',
    a: [
      [
        'Set the date range to start at ',
        '1 Jan 2025',
        '. Yapped compares this year with last year to tell you if you two got closer or drifted apart. Without 2025, you just miss that story.',
      ],
    ],
  },
  {
    id: 'help-phone',
    q: 'Can I do this on my phone?',
    mascot: 'mrt',
    a: [
      'Not the export. Telegram’s phone apps can’t export chats, so you need Telegram Desktop on a laptop.',
      'Open Yapped on your phone and tap “Send me the link” to send it to yourself for later. Once your story is made, you can watch and share it on your phone.',
    ],
  },
];

function paragraph(p: string | string[]): HTMLElement {
  if (typeof p === 'string') return el('p', 'help-p', p);
  return el('p', 'help-p', ...p.map((t, i) => (i % 2 ? el('b', '', t) : t)));
}

function clipEl({ name, alt }: { name: string; alt: string }): HTMLElement {
  const base = `${import.meta.env.BASE_URL}help/${name}`;
  // People who ask for less motion get the last frame as a still.
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) {
    const img = document.createElement('img');
    img.src = `${base}.png`;
    img.alt = alt;
    img.loading = 'lazy';
    img.width = 600;
    img.height = 711;
    img.className = 'help-clip';
    return img;
  }
  const v = document.createElement('video');
  v.src = `${base}.mp4`;
  v.poster = `${base}.png`;
  v.autoplay = v.loop = v.muted = v.playsInline = true;
  v.preload = 'metadata';
  v.width = 600;
  v.height = 711;
  v.setAttribute('aria-label', alt);
  v.setAttribute('role', 'img');
  v.className = 'help-clip';
  return v;
}

function itemEl(item: HelpItem): HTMLElement {
  const extra = item.id === 'help-no-export' ? link('Get Telegram Desktop', TELEGRAM_DESKTOP_URL, 'btn primary', true) : null;
  const card = el(
    'article',
    `help-item${item.clip ? ' has-clip' : ''}`,
    // The loops have their own mascot, so the card only gets one when there's no loop.
    item.clip ? null : mascotEl(item.mascot, 'help-mascot'),
    el('div', 'help-body', el('h2', 'help-q', item.q), ...item.a.map(paragraph), extra),
    item.clip ? clipEl(item.clip) : null,
  );
  card.id = item.id;
  return card;
}

export function renderHelp(): HTMLElement {
  const intro = el(
    'section',
    'about-intro',
    el('h1', 'hero-title', 'Stuck? ', el('span', 'pink', 'Happens.')),
    el('p', 'hero-sub', 'Telegram’s export has a few traps. Here’s the way out of each one.'),
  );
  const footer = el('footer', 'about-footer', 'Still stuck? Ask on ', link('r/Yapped', REDDIT_URL, 'about-mail', true), '.');
  return el('div', 'about help', header(true), el('main', 'about-main', intro, el('section', 'help-list', ...HELP.map(itemEl)), footer));
}
