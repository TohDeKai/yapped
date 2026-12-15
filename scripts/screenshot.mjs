// Dev check: loads a chat export in headless Chrome, screenshots every slide,
// and saves the exported PNG of each. Usage: node scripts/screenshot.mjs <url> <result.json> <outdir>
import { chromium } from 'playwright-core';
const [url, file, out] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2, acceptDownloads: true });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url);
await page.screenshot({ path: `${out}/00-landing.png` });
await page.setInputFiles('input[type=file]', file);
await page.waitForSelector('.mode-card');
await page.screenshot({ path: `${out}/00-modes.png` });
await page.click(`.mode-card[data-mode=${process.env.MODE || 'nice'}]`);
await page.waitForSelector('.slide');
const n = await page.locator('.seg').count();
for (let i = 0; i < n; i++) {
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${String(i + 1).padStart(2, '0')}-view.png` });
  const dl = page.waitForEvent('download');
  await page.click('text=Share to Story');
  const d = await dl;
  await d.saveAs(`${out}/${String(i + 1).padStart(2, '0')}-export.png`);
  await page.keyboard.press('ArrowRight');
}
await page.waitForSelector('.end-screen');
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/99-end.png`, fullPage: true });
const thumbs = await page.locator('.thumb').count();
console.log(`end screen with ${thumbs} thumbnails`);
console.log(`${n} slides`, errors.length ? `errors: ${errors.join(' | ')}` : 'no console errors');
await browser.close();
