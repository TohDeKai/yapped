// Link-preview tags for index.html (Telegram, WhatsApp, iMessage, X), filled in at build time
// from SITE_URL so the image and canonical URL are absolute, as scrapers need.

export const PREVIEW = {
  title: 'Yapped · your Telegram year in texts',
  description: 'Your chat, wrapped. See who yaps more, replies slower and laughs loudest. Runs in your browser.',
  image: 'og.png',
  imageAlt: 'Yappy, the Yapped mascot, next to the words: Your chat, wrapped. Your yap, exposed.',
  width: 1200,
  height: 630,
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The <head> tags that make a shared link show a card. Empty without a site URL. */
export function previewTags(siteUrl: string): string {
  if (!siteUrl) return '';
  const base = siteUrl.endsWith('/') ? siteUrl : `${siteUrl}/`;
  const tags: [string, string, string][] = [
    ['property', 'og:type', 'website'],
    ['property', 'og:site_name', 'Yapped'],
    ['property', 'og:title', PREVIEW.title],
    ['property', 'og:description', PREVIEW.description],
    ['property', 'og:url', base],
    ['property', 'og:image', base + PREVIEW.image],
    ['property', 'og:image:width', String(PREVIEW.width)],
    ['property', 'og:image:height', String(PREVIEW.height)],
    ['property', 'og:image:alt', PREVIEW.imageAlt],
    ['name', 'twitter:card', 'summary_large_image'],
  ];
  return [
    `<link rel="canonical" href="${esc(base)}" />`,
    ...tags.map(([attr, key, value]) => `<meta ${attr}="${key}" content="${esc(value)}" />`),
  ].join('\n    ');
}
