// Usage: npm run stats -- path/to/result.json (or a WhatsApp .zip or .txt) [nice|roast|mix] [your member index, groups only]
// Prints the slides Yapped would show for a chat export.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readExportFiles } from '../src/engine/html-export';
import { isGroup, parseAnyExport } from '../src/engine/parse';
import { pickGroupSlides } from '../src/engine/group';
import { pickSlides, type Mode } from '../src/engine/stats';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run stats -- path/to/result.json');
  process.exit(1);
}
const chat = parseAnyExport(await readExportFiles([new File([readFileSync(file)], basename(file))]), 2026);
const mode = (process.argv[3] ?? 'nice') as Mode;
const me = process.argv[4] ? Number(process.argv[4]) : undefined;
const { slides, pool } = isGroup(chat) ? pickGroupSlides(chat, mode, me) : pickSlides(chat, mode);
console.log(
  `${isGroup(chat) ? `${chat.title} (${chat.members.length} people)` : chat.people.join(' × ')} · ${chat.year} · ${mode} · ${chat.msgs.length} messages, ${chat.calls.length} calls\n`,
);
slides.forEach((s, i) => {
  console.log(`${String(i + 1).padStart(2)}. [${s.fixed ? 'fixed' : s.score.toFixed(2)}] ${s.kicker}`);
  if (s.big) console.log(`      ${s.big}`);
  console.log(`      ${s.title}   [${s.mascot}, ${s.theme}]`);
  if (s.body) console.log(`      ${s.body}`);
  for (const b of s.bars ?? []) console.log(`      ${b.label}: ${b.display}`);
  for (const l of s.lists ?? [])
    console.log(`      ${l.who}: ${l.items.map((i) => (i.count ? `${i.text} ${i.count}` : i.text)).join(', ')}`);
});
console.log(`\nPool (${pool.length} with enough data): ${pool.map((s) => `${s.id} ${s.score.toFixed(2)}`).join(', ')}`);
