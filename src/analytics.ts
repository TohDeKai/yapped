// Page views via Vercel Web Analytics: cookieless, no chat data. The script and
// its reports stay on our own domain (/_vercel/insights). Story links carry
// names and stats after the #, so they are never tracked, and no URL leaves
// with its # attached.

import { type BeforeSendEvent, inject } from '@vercel/analytics';

/** Whether this page may load analytics at all. */
export const tracks = (hash: string) => !hash.startsWith('#s=');

/** Runs on every report before it is sent: drops story links, strips the # from the rest. */
export function scrub(event: BeforeSendEvent): BeforeSendEvent | null {
  const at = event.url.indexOf('#');
  if (at < 0) return event;
  if (event.url.startsWith('#s=', at)) return null;
  return { ...event, url: event.url.slice(0, at) };
}

export function startAnalytics(hash: string): void {
  if (!tracks(hash)) return;
  inject({ mode: import.meta.env.PROD ? 'production' : 'development', debug: false, beforeSend: scrub });
}
