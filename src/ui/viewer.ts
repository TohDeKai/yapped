// The story player: progress bars, tap left/right, swipe, hold to pause,
// arrow keys, plus Share and Hide buttons for the current slide.

import type { Slide } from '../engine/stats';
import { downloadAll, shareSlide } from './export';
import { H, W, el, renderSlide } from './slide';

const SLIDE_MS = 7000;

export function startViewer(root: HTMLElement, all: Slide[], year: number, onRestart: () => void) {
  const hidden = new Set<string>();
  const visible = () => all.filter((s) => !hidden.has(s.id));
  let index = 0;
  let elapsed = 0;
  let paused = false;
  let last = performance.now();
  let raf = 0;
  const ac = new AbortController(); // removes window listeners on restart

  const progress = el('div', 'progress');
  const inner = el('div', 'stage-inner');
  const stage = el('div', 'stage', inner);
  const toast = el('div', 'toast');
  const shareBtn = el('button', 'btn primary', 'Share to Story');
  const hideBtn = el('button', 'btn ghost', 'Hide slide');
  const allBtn = el('button', 'btn ghost', 'Save all');
  const againBtn = el('button', 'btn ghost', 'New chat');
  const controls = el('div', 'controls', hideBtn, shareBtn, allBtn, againBtn);
  const viewer = el('div', 'viewer', progress, stage, controls, toast);
  root.replaceChildren(viewer);

  function fit() {
    const avail = viewer.clientHeight - progress.offsetHeight - controls.offsetHeight - 24;
    const scale = Math.min((viewer.clientWidth - 16) / W, avail / H);
    inner.style.transform = `scale(${scale})`;
    stage.style.width = `${W * scale}px`;
    stage.style.height = `${H * scale}px`;
  }

  function say(msg: string) {
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2200);
  }

  function show(i: number) {
    const list = visible();
    index = Math.max(0, Math.min(i, list.length - 1));
    elapsed = 0;
    inner.replaceChildren(renderSlide(list[index], index, year));
    progress.replaceChildren(
      ...list.map((_, j) => el('div', 'seg' + (j < index ? ' done' : ''), el('div', 'seg-fill'))),
    );
    // The first and last slides frame the story, so they can't be hidden.
    hideBtn.toggleAttribute('disabled', list[index].fixed && (list[index].id === 'intro' || list[index].id === 'finale'));
  }

  function tick(now: number) {
    if (!paused) elapsed += now - last;
    last = now;
    const fill = progress.children[index]?.firstElementChild as HTMLElement | undefined;
    if (fill) fill.style.transform = `scaleX(${Math.min(1, elapsed / SLIDE_MS)})`;
    if (elapsed >= SLIDE_MS && index < visible().length - 1) show(index + 1);
    raf = requestAnimationFrame(tick);
  }

  // Tap left third = back, otherwise next. Hold = pause. Horizontal swipe = navigate.
  let downAt = 0;
  let downX = 0;
  stage.addEventListener('pointerdown', (e) => {
    downAt = performance.now();
    downX = e.clientX;
    paused = true;
  });
  stage.addEventListener('pointerup', (e) => {
    paused = false;
    const dx = e.clientX - downX;
    if (Math.abs(dx) > 40) return show(index + (dx < 0 ? 1 : -1));
    if (performance.now() - downAt > 350) return; // that was a hold
    const r = stage.getBoundingClientRect();
    show(index + (e.clientX - r.left < r.width / 3 ? -1 : 1));
  });
  stage.addEventListener('pointercancel', () => (paused = false));
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ') show(index + 1);
      if (e.key === 'ArrowLeft') show(index - 1);
    },
    { signal: ac.signal },
  );

  shareBtn.addEventListener('click', async () => {
    paused = true;
    shareBtn.setAttribute('disabled', '');
    try {
      const how = await shareSlide(visible()[index], index, year);
      if (how === 'downloaded') say('Saved! Post it to your Story 📲');
    } catch (err) {
      say(`Couldn't save the image: ${(err as Error).message}`);
    } finally {
      shareBtn.removeAttribute('disabled');
      paused = false;
    }
  });
  hideBtn.addEventListener('click', () => {
    hidden.add(visible()[index].id);
    say('Slide hidden. It won’t be shared.');
    show(index);
  });
  allBtn.addEventListener('click', async () => {
    paused = true;
    say('Saving all slides…');
    try {
      await downloadAll(visible(), year);
      say('All slides saved 🎉');
    } catch (err) {
      say(`Couldn't save: ${(err as Error).message}`);
    }
    paused = false;
  });
  againBtn.addEventListener('click', () => {
    cancelAnimationFrame(raf);
    ac.abort();
    onRestart();
  });

  window.addEventListener('resize', fit, { signal: ac.signal });
  show(0);
  fit();
  raf = requestAnimationFrame(tick);
}
