import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/500.css';
import '@fontsource/space-grotesk/700.css';
import './style.css';
import { readExportFiles } from './engine/html-export';
import { ExportError, isGroup, parseAnyExport, withoutMembers, type Chat, type GroupChat } from './engine/parse';
import { pickGroupSlides } from './engine/group';
import { FIXED_STORIES, MAX_STORIES, pickSlides, type Mode, type Slide } from './engine/stats';
import { WRAP_YEAR } from './config';
import { startAnalytics } from './analytics';
import { decodeStory, qrStoryUrl, storyUrl, type SharedStory } from './share-link';
import { isPhone, qrSvg, sendLink } from './links';
import { el } from './ui/slide';
import { MODE_INFO, renderHandoff, renderLanding, renderMemberPicker, renderModePicker } from './ui/screens';
import { startViewer } from './ui/viewer';
import { filesFromDrop } from './ui/files';
import { renderAbout } from './ui/about';
import { renderHelp } from './ui/help';
import { createNav } from './nav';

const app = document.getElementById('app')!;
// Each step gets a history entry, so Back goes to the step before instead of off the site.
const nav = createNav(history);
// Links point wherever this copy runs (live site, preview or localhost), so they always open.
const siteUrl = () => location.origin + location.pathname;

function errorText(e: unknown): string {
  if (e instanceof ExportError) return e.message;
  if (e instanceof SyntaxError) return 'That file isn’t a chat export Yapped can read. Drop Telegram’s export folder or WhatsApp’s zip.';
  return `Something went wrong: ${(e as Error).message}`;
}

function toast(msg: string) {
  const t = el('div', 'toast', msg);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => t.remove(), 2400);
}

function landing(error?: string) {
  nav.home(() => drawLanding(error), location.pathname + location.search);
}

function drawLanding(error?: string): undefined {
  const phone = isPhone();
  const linkText = { title: 'Yapped: get your chat wrapped on a laptop' };
  app.replaceChildren(
    renderLanding(
      { phone, error },
      {
        onFiles: load,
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
  // An error sits by the drop zone, often below the fold: bring it into view.
  const shown = error && app.querySelector('.error');
  if (shown) shown.scrollIntoView({ block: 'center' });
  else window.scrollTo(0, 0);
}

async function load(files: File[]) {
  document.body.classList.add('busy');
  try {
    const chat = parseAnyExport(await readExportFiles(files), WRAP_YEAR);
    if (isGroup(chat)) {
      nav.push(() => {
        app.replaceChildren(
          renderMemberPicker({
            title: chat.title,
            year: chat.year,
            members: chat.members,
            bots: chat.bots,
            onPick: (me, leaveOut) => {
              try {
                const { chat: kept, index } = withoutMembers(chat, leaveOut);
                pickMode(kept, me === undefined ? undefined : index(me));
              } catch (e) {
                landing(errorText(e));
              }
            },
          }),
        );
        window.scrollTo(0, 0);
      });
    } else pickMode(chat);
  } catch (e) {
    landing(errorText(e));
  } finally {
    document.body.classList.remove('busy');
  }
}

function pickMode(chat: Chat | GroupChat, me?: number) {
  const who = isGroup(chat) ? chat.title : `${chat.people[0]} and ${chat.people[1]}`;
  const most = available(chat, me);
  nav.push(() => {
    app.replaceChildren(renderModePicker({ who, year: chat.year, available: most, onPick: (mode, count) => begin(chat, mode, count, me) }));
    window.scrollTo(0, 0);
  });
}

/** The other version(s) offered at the end of each mode. */
const FLIPS: Record<Mode, Mode[]> = { nice: ['roast'], roast: ['nice'], mix: ['nice', 'roast'] };

/** The longest deck this chat can fill in any mode, up to the slider's max. */
function available(chat: Chat | GroupChat, me?: number): number {
  const most = MAX_STORIES - FIXED_STORIES;
  const lengths = (['nice', 'roast', 'mix'] as Mode[]).map(
    (m) => (isGroup(chat) ? pickGroupSlides(chat, m, me, most) : pickSlides(chat, m, most)).slides.length,
  );
  return Math.max(...lengths);
}

async function begin(chat: Chat | GroupChat, mode: Mode, count: number, me?: number) {
  try {
    const variable = count - FIXED_STORIES;
    const deck = (m: Mode) => (isGroup(chat) ? pickGroupSlides(chat, m, me, variable) : pickSlides(chat, m, variable)).slides;
    const story: SharedStory = {
      year: chat.year,
      mode,
      slides: deck(mode),
      alts: Object.fromEntries(FLIPS[mode].map((m) => [m, deck(m)])),
    };
    const who = isGroup(chat) ? chat.title : `${chat.people[0]} and ${chat.people[1]}`;
    if (isPhone()) watch(story, who);
    else await handoff(story, who);
  } catch (e) {
    landing(errorText(e));
  }
}

/** The same story, switched to another mode. The current deck becomes a flip option. */
function flipTo(story: SharedStory, mode: Mode): SharedStory {
  const all: Partial<Record<Mode, Slide[]>> = { ...story.alts, ...(story.mode ? { [story.mode]: story.slides } : {}) };
  const { [mode]: slides, ...alts } = all;
  return { year: story.year, mode, slides: slides!, alts };
}

/** Plays a story. `home` = opened from a story link, so the URL already describes it. */
function watch(story: SharedStory, who?: string, home = false) {
  const play = () =>
    startViewer(app, story.slides, story.year, () => landing(), {
      endExtras: (visible) => [
        ...(story.mode ? FLIPS[story.mode] : [])
          .filter((m) => story.alts?.[m])
          .map((m) => {
            const b = el('button', `btn flip flip-${m}`, `Watch the ${MODE_INFO[m].name} version`);
            b.addEventListener('click', () => watch(flipTo(story, m), who));
            return b;
          }),
        ...(who && !isPhone()
          ? [el('button', 'btn ghost', 'Watch on your phone')].map((b) => {
              b.addEventListener('click', () => handoff({ ...story, slides: visible }, who));
              return b;
            })
          : []),
      ],
    });
  if (home) nav.home(play);
  else nav.push(play);
}

async function handoff(story: SharedStory, who: string) {
  const url = await storyUrl(siteUrl(), story);
  const qr = await qrSvg(await qrStoryUrl(siteUrl(), story));
  nav.push(() => {
    app.replaceChildren(
      renderHandoff({
        who,
        year: story.year,
        count: story.slides.length,
        url,
        qr,
        onCopy: async () => {
          const r = await sendLink(url, navigator, { copyOnly: true });
          toast(r === 'copied' ? 'Link copied. Keep it to yourself!' : 'Couldn’t copy the link.');
        },
        onWatchHere: () => watch(story, who),
      }),
    );
    window.scrollTo(0, 0);
  });
}

// Drop an export (folder, result.json or WhatsApp zip) anywhere on the landing page.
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
  if (!app.querySelector('.landing')) return;
  filesFromDrop(e.dataTransfer).then((f) => {
    if (f.length) load(f);
  });
});

function about() {
  nav.home(() => {
    app.replaceChildren(renderAbout());
    window.scrollTo(0, 0);
  });
}

function help() {
  nav.home(() => {
    app.replaceChildren(renderHelp());
    window.scrollTo(0, 0);
  });
}

// The demo story editor, for marketing shots. Dev builds only: in a production
// build import.meta.env.DEV is false, so this branch and its import are dropped.
async function demo() {
  const { renderDemo } = await import('./demo/editor');
  nav.home(() => renderDemo(app));
}

async function route() {
  if (import.meta.env.DEV && location.hash === '#demo') return demo();
  if (location.hash === '#about') return about();
  if (location.hash === '#help') return help();
  if (location.hash.startsWith('#s=')) {
    const shared = await decodeStory(location.hash);
    if (shared) return watch(shared, undefined, true);
    return landing('That story link is broken or incomplete. Ask for it again, or make your own below.');
  }
  landing();
}

startAnalytics(location.hash);

// Fires for Back/Forward and for #about-style links.
window.addEventListener('popstate', (e) => {
  if (!nav.pop(e.state)) route();
});
route();
