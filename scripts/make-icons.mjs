// Renders public/og.png (1200×630 link preview) and public/apple-touch-icon.png (180×180)
// from Yappy and the brand fonts. Run after changing the logo: node scripts/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const root = new URL('..', import.meta.url);
const font = (p) => readFileSync(new URL(`node_modules/@fontsource/${p}`, root)).toString('base64');
const yappy = readFileSync(new URL('public/favicon.svg', root), 'utf8');
const css = `
@font-face { font-family: B; font-weight: 800; src: url(data:font/woff2;base64,${font('bricolage-grotesque/files/bricolage-grotesque-latin-800-normal.woff2')}); }
@font-face { font-family: S; font-weight: 500; src: url(data:font/woff2;base64,${font('space-grotesk/files/space-grotesk-latin-500-normal.woff2')}); }
* { margin: 0; box-sizing: border-box; }
body { background: #0b0b0f; color: #f6f4ee; }
.sticker svg { width: 100%; height: 100%; filter: drop-shadow(8px 0 0 #fff) drop-shadow(-8px 0 0 #fff) drop-shadow(0 8px 0 #fff) drop-shadow(0 -8px 0 #fff); }
`;

const og = `<style>${css}
.og { width: 1200px; height: 630px; display: flex; align-items: center; gap: 56px; padding: 0 90px; }
.sticker { width: 300px; height: 300px; flex: none; transform: rotate(-6deg); }
.word { font: 800 64px B; letter-spacing: -1px; } .word b { color: #7cffb2; }
h1 { font: 800 68px/1 B; white-space: nowrap; letter-spacing: -2px; margin-top: 18px; } h1 span { color: #ff4fa3; }
p { font: 500 30px S; color: #b9b7b0; margin-top: 26px; }
</style><div class="og"><div class="sticker">${yappy}</div><div>
<div class="word">yapped<b>.</b></div><h1>Your chat, wrapped.<br>Your yap, <span>exposed.</span></h1>
<p>yapped2026.lol · Telegram Wrapped</p></div></div>`;

const icon = `<style>${css}
.icon { width: 180px; height: 180px; background: #0b0b0f; display: grid; place-items: center; }
.icon .sticker { width: 140px; height: 140px; }
.icon .sticker svg { filter: none; }
</style><div class="icon"><div class="sticker">${yappy}</div></div>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
for (const [html, w, h, out] of [
  [og, 1200, 630, 'public/og.png'],
  [icon, 180, 180, 'public/apple-touch-icon.png'],
]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  writeFileSync(new URL(out, root), await page.screenshot({ type: 'png' }));
  await page.close();
}
await browser.close();
console.log('Wrote public/og.png and public/apple-touch-icon.png');
