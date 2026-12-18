// Settings to fill in at deploy time.

/** The live site: slide footers, share links and link previews (index.html) all use it. */
export const SITE_URL = 'https://yapped2026.lol/';

/**
 * Cloudflare Web Analytics site token (page views only, cookieless). Empty = no analytics.
 * Get it from Cloudflare › Web Analytics › Add a site › yapped2026.lol › the token in the JS snippet.
 * Leave Cloudflare's "automatic setup" off: src/analytics.ts keeps the beacon off story links.
 */
export const CF_ANALYTICS_TOKEN = '';

/** The year every story wraps. Hard-coded for the 2026 launch. */
export const WRAP_YEAR = 2026;

/** Linked from the About page. */
export const REPO_URL = 'https://github.com/TohDeKai/yapped';
export const REDDIT_URL = 'https://www.reddit.com/r/Yapped/';
