// Small DOM helpers shared by every screen, and the brand mascots.

import type { Mascot } from '../engine/stats';

type Child = Node | string | null | undefined | false;

export function el(tag: string, cls?: string, ...children: Child[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) if (c) e.append(c); // strings become text nodes, never HTML
  return e;
}

// Mascot SVGs ship with the app (no network). They are our own brand files,
// so inlining their markup is safe; chat data never goes through innerHTML.
const MASCOT_SVG = Object.fromEntries(
  Object.entries(
    import.meta.glob('../assets/mascots/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>,
  ).map(([path, svg]) => [
    path.split('/').pop()!.replace('.svg', ''),
    svg.replace(/<metadata[\s\S]*?<\/metadata>/g, '').replace(/\s*xmlns:c2pa="[^"]*"/g, ''),
  ]),
) as Record<Mascot, string>;

export function mascotEl(name: Mascot, cls = 'mascot'): HTMLElement {
  const wrap = el('div', cls);
  wrap.innerHTML = MASCOT_SVG[name] ?? MASCOT_SVG.yappy;
  return wrap;
}

// The Reddit mark (round badge, alien head), drawn by us so it ships with the app.
// Fill comes from CSS (`.reddit-icon` colour), so it can follow the brand palette.
const REDDIT_SVG =
  '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">' +
  '<circle cx="12" cy="12" r="12" fill="currentColor"/>' +
  '<g fill="#0B0B0F"><ellipse cx="12" cy="14.2" rx="6.4" ry="4.4"/>' +
  '<circle cx="5.6" cy="11.6" r="1.7"/><circle cx="18.4" cy="11.6" r="1.7"/><circle cx="16.4" cy="5.6" r="1.4"/></g>' +
  '<path d="M12 9.8 13.1 5l3.3.6" fill="none" stroke="#0B0B0F" stroke-width="1" stroke-linecap="round"/>' +
  '<g fill="currentColor"><circle cx="9.6" cy="13.4" r="1.1"/><circle cx="14.4" cy="13.4" r="1.1"/></g>' +
  '<path d="M9.6 16.1q2.4 1.5 4.8 0" fill="none" stroke="currentColor" stroke-width="0.9" stroke-linecap="round"/>' +
  '</svg>';

/** A small Reddit logo to sit before any r/Yapped link text. */
export function redditIcon(): HTMLElement {
  const wrap = el('span', 'reddit-icon');
  wrap.innerHTML = REDDIT_SVG;
  return wrap;
}
