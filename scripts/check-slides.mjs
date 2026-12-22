// Dev check: renders every slide a chat can produce (the picked 10 and the rest
// of the pool), plus a stress slide with long names and words, at full
// 1080×1920, then flags any text that wraps where it must not, is cut off, or
// spills out of the frame. Needs the dev server running (npm run dev).
// Usage: node scripts/check-slides.mjs <url> <result.json> [outdir for screenshots]
import fs from 'node:fs';
import { chromium } from 'playwright-core';

const [url, file, out] = process.argv.slice(2);
if (!url || !file) {
  console.error('usage: node scripts/check-slides.mjs <url> <result.json> [outdir]');
  process.exit(2);
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto(url);

const STRESS = {
  id: 'stress',
  group: 'fixed',
  fixed: true,
  score: 1,
  theme: 'blue',
  mascot: 'kopi',
  kicker: 'Your top words',
  title: 'Your vocabulary, ranked',
  lists: [
    {
      who: 'Christopher Tan Wei Ming Jonathan',
      items: [
        { text: 'hahahahahahahahaha', count: '1,234×' },
        { text: 'wahlaoeh', count: '88×' },
        { text: 'sayang', count: '7×' },
      ],
      emoji: { text: '😭', count: '120×' },
    },
    {
      who: 'Adi',
      items: [
        { text: 'basically', count: '42×' },
        { text: 'literally', count: '9×' },
        { text: 'actually', count: '3×' },
      ],
    },
  ],
};

const ids = await page.evaluate(
  async ({ json, stress }) => {
    await import('/src/style.css');
    const { isGroup, parseAnyExport } = await import('/src/engine/parse.ts');
    const { pickSlides } = await import('/src/engine/stats.ts');
    const { pickGroupSlides } = await import('/src/engine/group.ts');
    const { WRAP_YEAR } = await import('/src/config.ts');
    const chat = parseAnyExport(JSON.parse(json), WRAP_YEAR);
    const seen = new Set();
    const all = [];
    for (const mode of ['nice', 'roast', 'mix']) {
      const { slides, pool } = isGroup(chat) ? pickGroupSlides(chat, mode, 0) : pickSlides(chat, mode);
      for (const s of [...slides, ...pool]) {
        const key = `${s.id}|${s.title}`;
        if (!seen.has(key)) {
          seen.add(key);
          all.push(s);
        }
      }
    }
    window.__slides = [...all, stress];
    await document.fonts.ready;
    document.body.style.margin = '0';
    return window.__slides.map((s) => s.id);
  },
  { json: fs.readFileSync(file, 'utf8'), stress: STRESS },
);

let bad = 0;
for (let i = 0; i < ids.length; i++) {
  const issues = await page.evaluate(async (i) => {
    const { renderSlide } = await import('/src/ui/slide.ts');
    const n = renderSlide(window.__slides[i], i, 2026);
    n.querySelectorAll('*').forEach((e) => {
      e.style.animation = 'none';
    });
    document.body.replaceChildren(n);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const out = [];
    // The slide is shrunk into the safe zone, so "the frame" is the shrunk slide, not the whole image.
    const inner = n.querySelector(':scope > .slide');
    const frame = inner.getBoundingClientRect();
    const name = (e) => `${e.className || e.tagName.toLowerCase()} "${e.textContent.trim().slice(0, 24)}"`;
    for (const e of inner.querySelectorAll('*')) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.bottom > frame.bottom + 1 || r.right > frame.right + 1)) out.push(`outside the frame: ${name(e)}`);
    }
    // The big number must fit on one line, except caps lock's "WHY ARE WE YELLING", which is meant to stack.
    const oneLine =
      window.__slides[i].id === 'caps-lock' ? '.list li, .list-who, .bar-label, .kicker' : '.list li, .list-who, .bar-label, .kicker, .big';
    const oneLineToo = '.vs-name, .vs-num, .tw-val, .tw-who, .paper-row';
    for (const e of n.querySelectorAll(`${oneLine}, ${oneLineToo}`)) {
      const cs = getComputedStyle(e);
      const line = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
      // offsetHeight is in slide units, like the line height; the on-screen box is scaled down.
      if (e.offsetHeight > line * 1.5) out.push(`wraps: ${name(e)}`);
    }
    for (const e of n.querySelectorAll('.li-text, .list-who, .shout, .vs-name, .tw-who, .paper-item'))
      if (e.scrollWidth > e.clientWidth + 1) out.push(`cut off: ${name(e)}`);
    // New layouts: decorations must not sit on top of text.
    const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    const text = [...n.querySelectorAll('.title, .vs-num, .vs-body, .vs-name, .tw-val, .kicker, .bubble-body')];
    for (const d of n.querySelectorAll('.vs-badge, .vs-mascot, .tw-perch, .bubble-mascot')) {
      const dr = d.getBoundingClientRect();
      const ink = (t) => {
        const r = document.createRange();
        r.selectNodeContents(t);
        return r.getBoundingClientRect();
      };
      for (const t of text) if (!d.contains(t) && !t.contains(d) && hit(dr, ink(t))) out.push(`overlaps: ${d.className} on ${name(t)}`);
    }
    return [...new Set(out)];
  }, i);
  if (out) await page.screenshot({ path: `${out}/${String(i).padStart(2, '0')}-${ids[i]}.png` });
  const expected = ids[i] === 'stress'; // the stress names are meant to be cut
  const real = expected ? issues.filter((x) => !x.startsWith('cut off')) : issues;
  if (real.length) bad++;
  console.log(`${real.length ? '✗' : '✓'} ${ids[i]}${issues.length ? '\n    ' + issues.join('\n    ') : ''}`);
}
await browser.close();
console.log(bad ? `${bad} slide(s) with layout problems` : `${ids.length} slides, no layout problems`);
process.exit(bad ? 1 : 0);
