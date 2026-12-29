// The About page: what Yapped does with your chat (nothing), where the code
// lives, and a gallery of every story card, played by Rick and Morty.

import { REDDIT_URL, REPO_URL } from '../config';
import { GALLERY_YEAR, gallery, type GalleryCard, type GalleryKind } from '../about/gallery';
import { HOW } from '../about/how';
import { redditIcon } from './dom';
import { el, mascotEl, renderSlide } from './slide';
import { builtBy, header } from './screens';

export function link(text: string, href: string, cls: string, external = false): HTMLAnchorElement {
  const a = el('a', cls, href === REDDIT_URL ? redditIcon() : null, text) as HTMLAnchorElement;
  a.href = href;
  if (external) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  return a;
}

function card({ slide, label }: GalleryCard): HTMLElement {
  const s = renderSlide(slide, 0, GALLERY_YEAR);
  s.classList.add('no-anim');
  // The frame is sized from --card-scale in CSS, so phones get smaller cards.
  const frame = el('div', 'gallery-frame', s);
  const tone = slide.fixed || slide.tone === 'both' ? 'any' : (slide.tone ?? 'any');
  return el(
    'figure',
    'gallery-card',
    frame,
    el('figcaption', '', el('span', 'gallery-name', slide.kicker), el('span', `gallery-tag tag-${tone}`, label)),
    HOW[slide.id] ? el('p', 'gallery-how', HOW[slide.id]) : null,
  );
}

const TABS: { kind: GalleryKind; name: string; cast: string }[] = [
  { kind: 'duo', name: '1-on-1 chats', cast: 'Starring Rick and Morty, who did not consent.' },
  { kind: 'group', name: 'Group chats', cast: 'Starring the Smith family group chat. Jerry is, sadly, also there.' },
];

function galleryEl(): HTMLElement {
  const grid = el('div', 'gallery-grid');
  const cast = el('p', 'muted gallery-cast');
  const cache = new Map<GalleryKind, HTMLElement[]>();
  const buttons = TABS.map((t) => {
    const b = el('button', 'btn tab', t.name) as HTMLButtonElement;
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.addEventListener('click', () => show(t.kind));
    return b;
  });
  function show(kind: GalleryKind) {
    const i = TABS.findIndex((t) => t.kind === kind);
    buttons.forEach((b, j) => {
      b.classList.toggle('on', i === j);
      b.setAttribute('aria-selected', String(i === j));
    });
    if (!cache.has(kind)) cache.set(kind, gallery(kind).map(card));
    const cards = cache.get(kind)!;
    cast.textContent = `${TABS[i].cast} ${cards.length} cards. Every number is made up.`;
    grid.replaceChildren(...cards);
  }
  show('duo');
  const tabs = el('div', 'tabs', ...buttons);
  tabs.setAttribute('role', 'tablist');
  return el(
    'section',
    'about-gallery',
    el('h2', 'about-h2', 'Every story we could tell'),
    el(
      'p',
      'about-p',
      'Your deck only gets the stories your chat has the numbers for, so you’ll never see all of these at once. Here’s the whole lot.',
    ),
    tabs,
    cast,
    grid,
  );
}

export function renderAbout(): HTMLElement {
  const facts: [string, string][] = [
    ['No uploads.', 'Your own browser reads result.json. We have no server to send it to.'],
    ['Nothing is saved.', 'No accounts, no database, no cookies. Close the tab and it’s gone. We only count page views.'],
    [
      'Links keep your secrets.',
      'A story link carries the finished slides after the #, which browsers don’t send to servers. Your messages never go in it.',
    ],
  ];
  const intro = el(
    'section',
    'about-intro',
    mascotEl('ghost', 'hero-mascot'),
    el('h1', 'hero-title', 'We don’t want your chat. ', el('span', 'pink', 'Seriously.')),
    el(
      'p',
      'hero-sub',
      'Yapped reads your Telegram export, counts the HAHAs, judges your reply speed and hands you a story. All of it happens on your device. We see nothing. We’d rather not.',
    ),
    el('ul', 'about-facts', ...facts.map(([b, t]) => el('li', '', el('b', '', b), ' ', t))),
  );
  const code = el(
    'section',
    'about-code',
    el('h2', 'about-h2', 'Open source, so you don’t have to trust us'),
    el(
      'p',
      'about-p',
      'Every line is on GitHub. Check it, fork it, or tell us our regex for “HAHAHA” is wrong. The code is MIT. The mascots are ours, so please don’t nick them.',
    ),
    el(
      'div',
      'about-buttons',
      link('Read the code on GitHub', REPO_URL, 'btn primary big', true),
      link('Join r/Yapped', REDDIT_URL, 'btn ghost big', true),
    ),
  );
  const footer = el(
    'footer',
    'about-footer',
    'Bugs, ideas or fan mail? Post them on ',
    link('r/Yapped', REDDIT_URL, 'about-mail', true),
    '.',
    builtBy(),
  );
  return el('div', 'about', header(true), el('main', 'about-main', intro, code, galleryEl(), footer));
}
