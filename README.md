# Yapped

Your Telegram or WhatsApp year in texts, story style. Drop in a Telegram export (`result.json` or
the HTML folder) or a WhatsApp one (`.zip` or `.txt`) of a 1-on-1 chat or a group
and get 10 swipeable slides: 5 fixed, plus the 5 most interesting stories for the mode you pick.
Modes: **Sayang** (nice), **Roast** (toxic) or **Mix** (2 nice + 3 roast). Every story is tagged
nice, roast or both in `TONE` (`src/engine/stats.ts`). With last year in the export, a
year-over-year verdict ("Friends No More?!") compares the same dates in both years.
Each slide can be shared or saved as a 1080×1920 Instagram Story image.

Everything runs in the browser. The chat is never uploaded anywhere.

## Run it

```sh
npm install
npm run dev          # local dev server (http://localhost:5173)
npm test             # unit tests (Vitest)
npm run typecheck
npm run lint         # Biome
npm run format       # fix formatting (CI runs format:check)
npm run build        # static site in dist/, host anywhere
npm run stats -- path/to/export roast   # print a deck (nice, roast or mix) in the terminal
```

**Demo story editor (dev only).** With `npm run dev` running, open `http://localhost:5173/#demo` to build a deck by hand for marketing shots: edit every card's words, numbers, bars, lists, mascot and colour, rename everyone at once, and download 1080×1920 PNGs. Decks autosave in the browser and can be saved as a JSON file. The production build leaves it out.

## How it flows

- **Groups:** after the drop, an optional "Which one is you?" step (likely bots are pre-ticked to
  leave out; anyone can be ticked or unticked), then the same modes. Stories
  are leaderboards: everyone in groups of up to 5, the top 3 in bigger ones (`src/engine/group.ts`).
- **Laptop:** drop the export → pick a mode → a QR code to watch on your phone (or "Watch here instead").
  The stats travel inside the link's `#` fragment, which browsers never send to a server.
- **Phone, from the QR:** the story opens straight away, ready to share to Instagram.
- **Phone, from scratch:** WhatsApp exports on the phone, so its tab takes the file right there. The
  Telegram tab says "Exporting needs a laptop", with a Send me the link button.
- **Quiet chats** (under 500 messages this year, no last year to compare): a "Warm-up year"
  story after the intro, only stories scoring 0.4+, and the Starter Pack finale (`src/engine/quiet.ts`).
- **Back button:** every step after the landing page has a history entry (`src/nav.ts`), so Back
  goes to the step before instead of leaving the site and losing the chat.
- **End screen:** thumbnails, unhide, save all, "Watch the Roast/Sayang version" (the flipped
  decks travel in the same link), and "Watch on your phone" on laptops.

## Deploy (Vercel)

- `vercel.json` sets the Vite build (`npm run build` → `dist`) and the CSP and other security
  headers for every response. Add any new outside script or host to the CSP there.
- `SITE_URL` in `src/config.ts` is the live address (slide footers and link previews use it).
- Page analytics: turn on Web Analytics for the project in the Vercel dashboard (Analytics →
  Enable). `src/analytics.ts` loads it from our own domain, never on story links (their `#` holds
  names and stats), and strips the `#` from every URL it reports.
- `node scripts/make-icons.mjs` redraws `public/og.png` and `public/apple-touch-icon.png`.

## Layout

- `src/engine/parse.ts`: reads the Telegram JSON export
- `src/engine/html-export.ts`, `src/engine/whatsapp-export.ts`: turn Telegram's HTML and WhatsApp's
  text into that same JSON shape; `src/engine/zip.ts` pulls the chat out of a WhatsApp zip
- `src/engine/text.ts`: laughs, Singlish, emojis, the private-info filter
- `src/engine/stats.ts`: every slide candidate, its copy and its score, plus `pickSlides()`
- `src/ui/slide.ts`: renders one 1080×1920 slide
- `src/ui/viewer.ts`: the story player (tap, swipe, hold to pause, hide, share)
- `src/ui/story.ts`, `src/ui/end-screen.ts`: slide order/hiding and the end screen
- `src/ui/screens.ts`: landing (with the export how-to animation), phone send-link, laptop→phone handoff
- `src/share-link.ts`: packs a finished story into a link; `src/links.ts`: share/copy and offline QR
- `src/ui/export.ts`: PNG export and the native share sheet
- `scripts/group-flow.mjs`: the same check for a group export
- `scripts/screenshot.mjs`, `scripts/flows.mjs`: headless Chrome checks of the slides and the laptop→phone flow
- `scripts/check-slides.mjs`: renders every slide a chat can make (plus a long-names stress slide) and fails on text that wraps, is cut off or leaves the frame
- `tests/`: Vitest suite, synthetic chats only (never commit a real export)

## Licence

The code is MIT licensed (see [LICENSE](LICENSE)).

The Yapped name, logo and mascot artwork (everything in `src/assets/mascots/`) are **not** covered
by the MIT licence, and neither are the icons and preview image drawn from them (`public/favicon.svg`,
`public/apple-touch-icon.png`, `public/og.png`). They are © 2026 De Kai, all rights reserved. Forks should swap in their own
art and name. The promo video's music is not part of this repository.
