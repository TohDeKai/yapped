import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import './style.css';
import { ExportError, parseExport } from './engine/parse';
import { pickSlides, type Slide } from './engine/stats';
import { SITE_URL, WRAP_YEAR } from './config';
import { decodeStory, storyUrl } from './share-link';
import { isPhone, qrSvg, sendLink } from './links';
import { el } from './ui/slide';
import { renderHandoff, renderLanding } from './ui/screens';
import { startViewer } from './ui/viewer';

const app = document.getElementById('app')!;
const siteUrl = () => SITE_URL || location.origin + location.pathname;

function errorText(e: unknown): string {
  if (e instanceof ExportError) return e.message;
  if (e instanceof SyntaxError) return 'That file isn’t valid JSON. Make sure you picked “Machine-readable JSON” when exporting.';
  return `Something went wrong: ${(e as Error).message}`;
}

function toast(msg: string) {
  const t = el('div', 'toast', msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => t.remove(), 2400);
}

function landing(error?: string) {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  const phone = isPhone();
  const linkText = { title: 'Yapped: make your Telegram Wrapped on a laptop' };
  app.replaceChildren(
    renderLanding(
      { phone, error },
      {
        onFile: load,
        onSendLink: async () => {
          const r = await sendLink(siteUrl(), navigator, linkText);
          if (r === 'copied') toast('Link copied. Paste it into Saved Messages.');
        },
        onCopyLink: async () => {
          const r = await sendLink(siteUrl(), navigator, { ...linkText, copyOnly: true });
          toast(r === 'copied' ? 'Link copied' : 'Couldn’t copy. Long-press the address bar instead.');
        },
      },
    ),
  );
  window.scrollTo(0, 0);
}

async function load(file: File) {
  document.body.classList.add('busy');
  try {
    const chat = parseExport(JSON.parse(await file.text()), WRAP_YEAR);
    const { slides } = pickSlides(chat);
    const names: [string, string] = [chat.people[0], chat.people[1]];
    if (isPhone()) watch(slides, chat.year, names);
    else await handoff(slides, chat.year, names);
  } catch (e) {
    landing(errorText(e));
  } finally {
    document.body.classList.remove('busy');
  }
}

function watch(slides: Slide[], year: number, names?: [string, string]) {
  startViewer(app, slides, year, () => landing(), {
    endExtras: (visible) =>
      names && !isPhone()
        ? [el('button', 'btn ghost', 'Watch on your phone')].map((b) => {
            b.addEventListener('click', () => handoff(visible, year, names));
            return b;
          })
        : [],
  });
}

async function handoff(slides: Slide[], year: number, names: [string, string]) {
  const url = await storyUrl(siteUrl(), { year, slides });
  const qr = await qrSvg(url);
  app.replaceChildren(
    renderHandoff({
      people: names,
      year,
      count: slides.length,
      url,
      qr,
      onCopy: async () => {
        const r = await sendLink(url, navigator, { copyOnly: true });
        toast(r === 'copied' ? 'Link copied. Keep it to yourself!' : 'Couldn’t copy the link.');
      },
      onWatchHere: () => watch(slides, year, names),
    }),
  );
  window.scrollTo(0, 0);
}

// Drop result.json anywhere on the landing page.
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  document.body.classList.add('dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) document.body.classList.remove('dragging');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  if ((e.target as HTMLElement).closest?.('.drop')) return; // the zone handles its own drop
  const f = e.dataTransfer?.files?.[0];
  if (f && app.querySelector('.landing')) load(f);
});

async function route() {
  if (location.hash.startsWith('#s=')) {
    const shared = await decodeStory(location.hash);
    if (shared) return watch(shared.slides, shared.year);
    return landing('That story link is broken or incomplete. Ask for it again, or make your own below.');
  }
  landing();
}

window.addEventListener('hashchange', route);
route();
