// Shown after the last slide: every slide as a thumbnail, so the maker can
// share one, hide or bring back slides, save them all, or start again.

import type { Slide } from '../engine/stats';
import { REDDIT_URL } from '../config';
import { redditIcon } from './dom';
import { H, W, el, renderSlide } from './slide';

const THUMB_SCALE = 0.14;

export interface EndScreenState {
  visible: Slide[];
  hidden: Slide[];
  year: number;
  canHide: (id: string) => boolean;
}

export interface EndScreenHandlers {
  onShare: (slide: Slide, index: number) => void;
  onHide: (id: string) => void;
  onUnhide: (id: string) => void;
  onSaveAll: () => void;
  onReplay: () => void;
  onNewChat: () => void;
  /** Extra actions (e.g. "Watch on your phone") appended to the action row. */
  extra?: HTMLElement[];
}

function button(label: string, cls: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', `btn ${cls}`, label) as HTMLButtonElement;
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

function thumb(slide: Slide, index: number, year: number, hidden: boolean, actions: HTMLElement[]): HTMLElement {
  const preview = renderSlide(slide, index, year);
  preview.classList.add('no-anim');
  preview.setAttribute('aria-hidden', 'true');
  const frame = el('div', 'thumb-frame', preview);
  frame.style.width = `${W * THUMB_SCALE}px`;
  frame.style.height = `${H * THUMB_SCALE}px`;
  preview.style.transform = `scale(${THUMB_SCALE})`;
  preview.style.transformOrigin = 'top left';
  return el('figure', `thumb${hidden ? ' is-hidden' : ''}`, frame, el('figcaption', 'thumb-actions', ...actions));
}

/** Asks for feedback on r/Yapped. A plain link: nothing from the chat goes with it. */
function feedback(): HTMLElement {
  const a = el('a', 'end-feedback-link', redditIcon(), 'r/Yapped') as HTMLAnchorElement;
  a.href = REDDIT_URL;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return el('p', 'end-feedback', 'Any feedback? Roasts, bugs, ideas: tell us on ', a, '.');
}

export function renderEndScreen(state: EndScreenState, h: EndScreenHandlers): HTMLElement {
  const shown = state.visible.map((s, i) =>
    thumb(
      s,
      i,
      state.year,
      false,
      [
        button('Share', 'primary small', () => h.onShare(s, i)),
        state.canHide(s.id) ? button('Hide', 'ghost small', () => h.onHide(s.id)) : null,
      ].filter((x): x is HTMLButtonElement => x !== null),
    ),
  );
  const hidden = state.hidden.map((s, i) => thumb(s, i, state.year, true, [button('Unhide', 'ghost small', () => h.onUnhide(s.id))]));

  return el(
    'section',
    'end-screen',
    el('h2', 'end-title', `That's your ${state.year}, yapped.`),
    el('p', 'end-sub', 'Share your favourites to your Story. Hidden slides never leave this page.'),
    el('div', 'thumbs', ...shown),
    hidden.length ? el('h3', 'end-hidden-title', 'Hidden') : null,
    hidden.length ? el('div', 'thumbs', ...hidden) : null,
    el(
      'div',
      'end-actions',
      button('Save all', 'primary', h.onSaveAll),
      ...(h.extra ?? []),
      button('Watch again', 'ghost', h.onReplay),
      button('New chat', 'ghost', h.onNewChat),
    ),
    feedback(),
  );
}
