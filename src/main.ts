import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import './style.css';
import { ExportError, parseExport } from './engine/parse';
import { pickSlides } from './engine/stats';
import { el } from './ui/slide';

import { WRAP_YEAR } from './config';
import { startViewer } from './ui/viewer';

const app = document.getElementById('app')!;

function landing() {
  const input = el('input') as HTMLInputElement;
  input.type = 'file';
  input.accept = '.json,application/json';
  input.hidden = true;

  const error = el('p', 'error');
  const drop = el(
    'label',
    'drop',
    input,
    el('span', 'drop-icon', '📂'),
    el('strong', '', 'Drop your result.json here'),
    el('span', 'muted', 'or tap to choose it'),
  );

  const steps = el(
    'ol',
    'steps',
    el('li', '', 'Open ', el('b', '', 'Telegram Desktop'), ' (the phone app can’t export).'),
    el('li', '', 'Open your chat, tap ', el('b', '', '⋮'), ' then ', el('b', '', 'Export chat history'), '.'),
    el('li', '', 'Untick photos and videos, set format to ', el('b', '', 'Machine-readable JSON'), '.'),
    el('li', '', 'Drop the ', el('b', '', 'result.json'), ' file below.'),
  );

  app.replaceChildren(
    el(
      'div',
      'landing',
      el('div', 'logo', 'Yapped'),
      el('p', 'tagline', 'Your Telegram year in texts. Who yaps more, who replies slower, and who laughs the loudest.'),
      steps,
      drop,
      error,
      el('p', 'privacy', '🔒 Runs entirely in your browser. Your chat never leaves your device.'),
    ),
  );

  async function load(file: File) {
    error.textContent = '';
    drop.classList.add('busy');
    try {
      const chat = parseExport(JSON.parse(await file.text()), WRAP_YEAR);
      const { slides } = pickSlides(chat);
      startViewer(app, slides, chat.year, landing);
    } catch (e) {
      error.textContent =
        e instanceof ExportError
          ? e.message
          : e instanceof SyntaxError
            ? 'That file isn’t valid JSON. Make sure you picked “Machine-readable JSON” when exporting.'
            : `Something went wrong: ${(e as Error).message}`;
    } finally {
      drop.classList.remove('busy');
    }
  }

  input.addEventListener('change', () => input.files?.[0] && load(input.files[0]));
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('over');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const f = e.dataTransfer?.files?.[0];
    if (f) load(f);
  });
}

landing();
