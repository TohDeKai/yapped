import { describe, expect, it } from 'vitest';
import { previewTags } from '../src/meta';

describe('link previews', () => {
  it('uses absolute URLs for the page and image', () => {
    const html = previewTags('https://yapped2026.lol');
    expect(html).toContain('<link rel="canonical" href="https://yapped2026.lol/" />');
    expect(html).toContain('<meta property="og:image" content="https://yapped2026.lol/og.png" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it('adds nothing until the site URL is set', () => {
    expect(previewTags('')).toBe('');
  });
});
