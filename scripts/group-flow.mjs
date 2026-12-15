// Dev check for a group export: member picker → mode → handoff → story → flip.
// Usage: node scripts/group-flow.mjs <url> <result.json> <outdir>
import { chromium } from 'playwright-core';
const [url, file, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const errors = [];
const desk = await browser.newPage({ viewport: { width: 1440, height: 900 } });
desk.on('pageerror', (e) => errors.push(e.message));
desk.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await desk.goto(url);
await desk.setInputFiles('input[type=file]', file);
await desk.waitForSelector('.member-picker');
await desk.screenshot({ path: `${out}/g-members.png` });
await desk.click('button.member >> nth=2');
await desk.waitForSelector('.mode-card');
await desk.screenshot({ path: `${out}/g-modes.png` });
await desk.click('.mode-card[data-mode=roast]');
await desk.waitForSelector('.handoff .qr svg');
await desk.screenshot({ path: `${out}/g-handoff.png` });
await desk.click('text=Watch here instead');
await desk.waitForSelector('.slide');
await desk.keyboard.press('ArrowRight');
await desk.waitForTimeout(1500);
await desk.screenshot({ path: `${out}/g-slide2.png` });
for (let i = 0; i < 12; i++) await desk.keyboard.press('ArrowRight');
await desk.waitForSelector('.end-screen');
console.log('flips', await desk.locator('.end-screen .flip').allTextContents());
console.log(errors.length ? errors.join(' | ') : 'no console errors');
await browser.close();
