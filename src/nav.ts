// Browser Back and Forward inside the app. The chat only lives in memory, so
// each step after the landing page (member picker, modes, hand-off, story)
// gets its own history entry and is drawn again from memory on Back. Pages a
// URL can describe on its own (landing, #about, a #s= story link) are "home"
// screens: they are read from the URL again instead.

/** Draws a screen. May return a function that stops it (timers, window listeners). */
export type Screen = () => (() => void) | undefined;

type HistoryLike = Pick<History, 'pushState' | 'replaceState'>;

const KEY = 'yapped';

export function createNav(history: HistoryLike) {
  const steps: Screen[] = []; // steps[0] is the home screen's slot
  let at = 0;
  let stop: (() => void) | undefined;

  function draw(screen: Screen) {
    stop?.();
    const s = screen();
    stop = typeof s === 'function' ? s : undefined;
  }

  return {
    /** A screen read from the URL. Replaces the current entry, or adds one when leaving a step. */
    home(screen: Screen, url?: string) {
      const state = { [KEY]: 0 };
      if (at === 0) history.replaceState(state, '', url);
      else history.pushState(state, '', url);
      at = 0;
      steps.length = 1;
      draw(screen);
    },
    /** A new step: Back returns to whatever is showing now. */
    push(screen: Screen) {
      at++;
      steps.length = at;
      steps.push(screen);
      history.pushState({ [KEY]: at }, '');
      draw(screen);
    },
    /** Handles a popstate. Returns false when the URL should decide the screen. */
    pop(state: unknown): boolean {
      const i = (state as Record<string, unknown> | null)?.[KEY];
      if (typeof i !== 'number' || i === 0 || !steps[i]) {
        at = 0;
        stop?.();
        stop = undefined;
        return false;
      }
      at = i;
      draw(steps[i]);
      return true;
    },
  };
}
