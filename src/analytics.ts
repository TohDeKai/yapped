// Page views via Cloudflare Web Analytics: cookieless, no chat data.
// Loaded from here, not Cloudflare's dashboard toggle, so it can stay off
// story links: their # holds names and stats, and the beacon reports the URL.

export const BEACON_SRC = 'https://static.cloudflareinsights.com/beacon.min.js';

/** The beacon script for this page, or null where it must not run. */
export function beaconScript(token: string, hash: string): HTMLScriptElement | null {
  if (!token || hash.startsWith('#s=')) return null;
  const s = document.createElement('script');
  s.defer = true;
  s.src = BEACON_SRC;
  // spa: false, so moving to a story link inside the app never sends that URL.
  s.dataset.cfBeacon = JSON.stringify({ token, spa: false });
  return s;
}
