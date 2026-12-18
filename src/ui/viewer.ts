// The story player: progress bars, tap left/right, swipe, hold to pause,
// arrow keys, Share and Hide for the current slide, and the end screen.

import type { Slide } from '../engine/stats';
import { renderEndScreen } from './end-screen';
import { downloadAll, shareSlide } from './export';
import { H, W, el, renderSlide } from './slide';
import { Story } from './story';

const SLIDE_MS = 7000;

export interface ViewerOptions {
  /** Extra buttons for the end screen, e.g. "Watch on your phone". */
  endExtras?: (visible: Slide[]) => HTMLElement[];
}

/** Starts the player. Returns a function that stops it (animation loop and window listeners). */
export function startViewer(root: HTMLElement, all: Slide[], year: number, onRestart: () => void, opts: ViewerOptions = {}): () => void {
  const story = new Story(all);
  let elapsed = 0;
  let paused = false;
  let last = performance.now();
  let raf = 0;
  const ac = new AbortController(); // removes window listeners on restart

  const progress = el('div', 'progress');
  const inner = el('div', 'stage-inner');
  const stage = el('div', 'stage', inner);
  const toast = el('div', 'toast');
  toast.setAttribute('role', 'status');
  const shareBtn = el('button', 'btn primary', 'Share to Story') as HTMLButtonElement;
  const hideBtn = el('button', 'btn ghost', 'Hide slide') as HTMLButtonElement;
  const controls = el('div', 'controls', hideBtn, shareBtn);
  const player = el('div', 'player', progress, stage, controls);
  const end = el('div', 'end-host');
  const viewer = el('div', 'viewer', player, end, toast);
  root.replaceChildren(viewer);

  function fit() {
    const avail = player.clientHeight - progress.offsetHeight - controls.offsetHeight - 24;
    const scale = Math.max(0.1, Math.min((player.clientWidth - 16) / W, avail / H));
    inner.style.transform = `scale(${scale})`;
    stage.style.width = `${W * scale}px`;
    stage.style.height = `${H * scale}px`;
  }

  function say(msg: string) {
    toast.textContent = msg;
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 2200);
  }

  async function share(slide: Slide, index: number) {
    paused = true;
    try {
      const how = await shareSlide(slide, index, year);
      if (how === 'downloaded') say('Saved! Post it to your Story 📲');
    } catch (err) {
      say(`Couldn't save the image: ${(err as Error).message}`);
    } finally {
      paused = false;
    }
  }

  function showEnd() {
    player.hidden = true;
    end.hidden = false;
    end.replaceChildren(
      renderEndScreen(
        { visible: story.visible, hidden: story.hidden, year, canHide: (id) => story.canHide(id) },
        {
          onShare: share,
          onHide: (id) => {
            story.hide(id);
            story.goTo(story.visible.length);
            render();
          },
          onUnhide: (id) => {
            story.unhide(id);
            story.goTo(story.visible.length);
            render();
          },
          onSaveAll: async () => {
            say('Saving all slides…');
            try {
              await downloadAll(story.visible, year);
              say('All slides saved 🎉');
            } catch (err) {
              say(`Couldn't save: ${(err as Error).message}`);
            }
          },
          onReplay: () => {
            story.restart();
            render();
          },
          onNewChat: () => {
            stop();
            onRestart();
          },
          extra: opts.endExtras?.(story.visible),
        },
      ),
    );
  }

  function render() {
    elapsed = 0;
    const slide = story.current;
    if (!slide) return showEnd();
    player.hidden = false;
    end.hidden = true;
    inner.replaceChildren(renderSlide(slide, story.index, year));
    progress.replaceChildren(...story.visible.map((_, j) => el('div', 'seg' + (j < story.index ? ' done' : ''), el('div', 'seg-fill'))));
    hideBtn.disabled = !story.canHide(slide.id);
    fit();
  }

  function tick(now: number) {
    if (!paused && !story.atEnd) elapsed += now - last;
    last = now;
    const fill = progress.children[story.index]?.firstElementChild as HTMLElement | undefined;
    if (fill) fill.style.transform = `scaleX(${Math.min(1, elapsed / SLIDE_MS)})`;
    if (elapsed >= SLIDE_MS && !story.atEnd) {
      story.next();
      render();
    }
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
    if (Math.abs(dx) > 40) {
      dx < 0 ? story.next() : story.prev();
      return render();
    }
    if (performance.now() - downAt > 350) return; // that was a hold
    const r = stage.getBoundingClientRect();
    e.clientX - r.left < r.width / 3 ? story.prev() : story.next();
    render();
  });
  stage.addEventListener('pointercancel', () => (paused = false));
  window.addEventListener(
    'keydown',
    (e) => {
      if (story.atEnd && e.key !== 'ArrowLeft') return;
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        story.next();
        render();
      }
      if (e.key === 'ArrowLeft') {
        story.prev();
        render();
      }
    },
    { signal: ac.signal },
  );

  shareBtn.addEventListener('click', async () => {
    const slide = story.current;
    if (!slide) return;
    shareBtn.disabled = true;
    await share(slide, story.index);
    shareBtn.disabled = false;
  });
  hideBtn.addEventListener('click', () => {
    const slide = story.current;
    if (!slide) return;
    story.hide(slide.id);
    say('Slide hidden. You can bring it back at the end.');
    render();
  });

  window.addEventListener('resize', fit, { signal: ac.signal });
  render();
  raf = requestAnimationFrame(tick);

  function stop() {
    cancelAnimationFrame(raf);
    ac.abort();
  }
  return stop;
}
