// The Help page: fixes for the ways a Telegram or WhatsApp export goes wrong, so people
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
  clip?: Clip;
}

/** A 5-second loop, 600 px wide. Most are 711 px tall; the Mac one is taller. */
interface Clip {
  name: string;
  alt: string;
  height?: number;
}

export const TELEGRAM_DESKTOP_URL = 'https://desktop.telegram.org/';

export const HELP: HelpItem[] = [
  {
    id: 'help-mac',
    q: 'Using the Mac App Store Telegram app?',
    mascot: 'tick',
    clip: {
      name: 'mac-unencrypted',
      height: 1106,
      alt: 'Mac App Store? In the Export Chat window, Media and Encrypt Export get turned off and From is set to 1 Jan 2025. Turn off Media and Encrypt Export. Start from 1 Jan 2025.',
    },
    a: [
      ['That works too. In the Export Chat window, turn off ', 'Media', ' and ', 'Encrypt Export', ', and set From to ', '1 Jan 2025', '.'],
      ['Then drag the whole ', 'export folder', ' into Yapped.'],
      [
        'Without encryption, the export is a normal folder that anyone using your Mac can open. Once your story is made, ',
        'delete the folder',
        '.',
      ],
    ],
  },
  {
    id: 'help-no-export',
    q: 'Can’t find Telegram’s “Export chat history”',
    mascot: 'ghost',
    a: [
      ['Open the chat, click ', '⋮', ' at the top right, and it should be in that menu.'],
      [
        'Not there? Telegram on the web and on phones can’t export. Use ',
        'Telegram Desktop',
        ' from desktop.telegram.org, or the Mac App Store app.',
      ],
    ],
  },
  {
    id: 'help-whatsapp',
    q: 'How do I export a WhatsApp chat?',
    mascot: 'yappy',
    a: [
      ['iPhone or Mac: open the chat, open its info by its name at the top, then ', 'Export chat', '. Pick ', 'Without media', '.'],
      ['Android: open the chat, tap ⋮, then ', 'More', ' and ', 'Export chat', '. Pick ', 'Without media', '.'],
      ['WhatsApp Web or Windows: open the chat, click ⋮, then ', 'Export chat', '. You can start it from ', '1 Jan 2025', '.'],
      'Drop the zip or txt into Yapped as it is. No need to unzip.',
    ],
  },
  {
    id: 'help-whatsapp-blocked',
    q: 'WhatsApp won’t let me export',
    mascot: 'ice',
    a: [
      [
        'Someone in the chat may have turned on ',
        'Advanced Chat Privacy',
        ', which blocks exports for everyone in it. It’s in the chat’s info. Ask before you switch it off.',
      ],
    ],
  },
  {
    id: 'help-whatsapp-missing',
    q: 'Why does my WhatsApp story skip some cards?',
    mascot: 'magnet',
    a: [
      'WhatsApp leaves reactions and replies out of its exports, so there are no cards about those. Android doesn’t say which messages were photos or stickers either.',
      ['Yapped reads WhatsApp’s own labels in ', 'English', ' only. In another language, calls and photos may be missed.'],
      'Very long chats can lose their oldest messages when WhatsApp exports them.',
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
    id: 'help-invalid',
    q: 'Yapped says my file isn’t valid',
    mascot: 'chilli',
    a: [
      [
        'Drag in the whole ',
        'export folder',
        ', or every messages file in it (messages.html, messages2.html and so on). One page on its own is only part of the chat.',
      ],
      [
        'Only got a file called ',
        'Telegram Export.html',
        '? That export is encrypted. Export again with ',
        'Encrypt Export',
        ' turned off.',
      ],
      ['From WhatsApp, use the ', 'zip or txt', ' that Export chat made.'],
      ['JSON and HTML both work. If your app offers ', 'Machine-readable JSON', ', pick it: its times are a little more exact.'],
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
      'WhatsApp, yes: export the chat, then open Yapped on the same phone and choose the file.',
      'Telegram, not the export. Its phone apps can’t export chats, so you need Telegram on a laptop: Telegram Desktop, or the Mac App Store app.',
      'Open Yapped on your phone and tap “Send me the link” to send it to yourself for later. Once your story is made, you can watch and share it on your phone.',
    ],
  },
];

function paragraph(p: string | string[]): HTMLElement {
  if (typeof p === 'string') return el('p', 'help-p', p);
  return el('p', 'help-p', ...p.map((t, i) => (i % 2 ? el('b', '', t) : t)));
}

function clipEl({ name, alt, height = 711 }: Clip): HTMLElement {
  const base = `${import.meta.env.BASE_URL}help/${name}`;
  // People who ask for less motion get the last frame as a still.
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) {
    const img = document.createElement('img');
    img.src = `${base}.png`;
    img.alt = alt;
    img.loading = 'lazy';
    img.width = 600;
    img.height = height;
    img.className = 'help-clip';
    return img;
  }
  const v = document.createElement('video');
  v.src = `${base}.mp4`;
  v.poster = `${base}.png`;
  v.autoplay = v.loop = v.muted = v.playsInline = true;
  v.preload = 'metadata';
  v.width = 600;
  v.height = height;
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
    el('p', 'hero-sub', 'Chat exports have a few traps. Here’s the way out of each one.'),
  );
  const footer = el('footer', 'about-footer', 'Still stuck? Ask on ', link('r/Yapped', REDDIT_URL, 'about-mail', true), '.');
  return el('div', 'about help', header(true), el('main', 'about-main', intro, el('section', 'help-list', ...HELP.map(itemEl)), footer));
}
