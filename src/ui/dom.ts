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
