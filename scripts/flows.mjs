// Dev check for the landing → handoff → phone flow.
// Usage: node scripts/flows.mjs <url> <result.json> <outdir>
import { chromium } from 'playwright-core';
const [url, file, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const watch = (p) => {
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
};

// Laptop: landing, drop, handoff.
const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
watch(desk);
await desk.goto(url);
await desk.waitForTimeout(6800); // land on the JSON scene of the animation
await desk.screenshot({ path: `${out}/desk-landing.png` });
await desk.setInputFiles('input[type=file]', file);
await desk.waitForSelector('.mode-card');
await desk.screenshot({ path: `${out}/desk-modes.png` });
await desk.click('.mode-card[data-mode=nice]');
await desk.waitForSelector('.handoff .qr svg');
await desk.screenshot({ path: `${out}/desk-handoff.png` });
await desk.context().grantPermissions(['clipboard-read', 'clipboard-write']);
await desk.click('text=Copy link');
const link = await desk.evaluate(() => navigator.clipboard.readText());
console.log('handoff link length', link.length, link.slice(0, 40) + '…');
await desk.click('text=Watch here instead');
await desk.waitForSelector('.slide');
console.log('watch here →', await desk.locator('.seg').count(), 'slides');

// Phone: the link from the QR opens the story directly.
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const phone = await ctx.newPage();
watch(phone);
await phone.goto(link);
await phone.waitForSelector('.slide');
await phone.waitForTimeout(1500);
await phone.screenshot({ path: `${out}/phone-from-link.png` });
console.log('phone link →', await phone.locator('.seg').count(), 'slides');
// Skip to the end and flip to the roast version.
for (let i = 0; i < 12; i++) await phone.keyboard.press('ArrowRight');
await phone.waitForSelector('.end-screen');
await phone.screenshot({ path: `${out}/phone-end.png`, fullPage: true });
await phone.click('text=Watch the Roast version');
await phone.waitForSelector('.slide');
await phone.waitForTimeout(1200);
await phone.screenshot({ path: `${out}/phone-roast-first.png` });
for (let i = 0; i < 12; i++) await phone.keyboard.press('ArrowRight');
await phone.waitForSelector('.end-screen');
console.log('flipped →', await phone.locator('.end-screen .flip').allTextContents());

// Phone landing and a broken link.
await phone.goto(url);
await phone.screenshot({ path: `${out}/phone-landing.png`, fullPage: true });
await phone.goto(url + '#s=v1.broken');
await phone.waitForSelector('.error');
console.log('broken link →', await phone.locator('.error').textContent());
console.log(errors.length ? `errors: ${errors.join(' | ')}` : 'no console errors');
await browser.close();
