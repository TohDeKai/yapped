# Yapped

Your Telegram year in texts, story style. Drop in a Telegram Desktop chat export (`result.json`)
and get 10 swipeable slides: 5 fixed, plus the 5 most interesting picked from a pool of 31.
Each slide can be shared or saved as a 1080×1920 Instagram Story image.

Everything runs in the browser. The chat is never uploaded anywhere.

## Run it

```sh
npm install
npm run dev          # local dev server
npm run build        # static site in dist/, host anywhere
npm run stats -- path/to/result.json   # print the slides in the terminal
```

## Layout

- `src/engine/parse.ts`: reads the Telegram JSON export
- `src/engine/text.ts`: laughs, Singlish, emojis, the private-info filter
- `src/engine/stats.ts`: every slide candidate, its copy and its score, plus `pickSlides()`
- `src/ui/slide.ts`: renders one 1080×1920 slide
- `src/ui/viewer.ts`: the story player (tap, swipe, hold to pause, hide, share)
- `src/ui/export.ts`: PNG export and the native share sheet
- `scripts/screenshot.mjs`: dev check that screenshots every slide in headless Chrome
