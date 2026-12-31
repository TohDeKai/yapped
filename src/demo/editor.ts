// The hidden demo editor (#demo, dev builds only): build a story deck by hand
// for marketing shots, see each card as you type, then save 1080×1920 PNGs.
// Nothing here is linked from the site, and the production build leaves it out.

import './demo.css';
import { daysOn, LAYOUT_BY_ID, layoutOf } from '../engine/layouts';
import { MASCOT_THEME } from '../engine/mascots';
import type { Bar, ListRow, Slide, SlideList } from '../engine/stats';
import { downloadAll, downloadSlide } from '../ui/export';
import { el, renderSlide, W, H } from '../ui/slide';
import {
  type Deck,
  duplicate,
  insert,
  makeDots,
  MASCOTS,
  move,
  namesIn,
  parseDeck,
  parseNumbers,
  remove,
  rename,
  replace,
  seedDeck,
  STORAGE_KEY,
  templates,
  THEMES,
} from './deck';

const LAYOUT_NEEDS: Record<string, string> = {
  versus: 'exactly 2 bars',
  towers: 'exactly 2 bars',
  dots: 'day dots',
  bubble: 'a big word',
  receipt: 'a list',
};

export function renderDemo(app: HTMLElement): () => void {
  let deck: Deck = parseDeck(localStorage.getItem(STORAGE_KEY) ?? '') ?? seedDeck();
  let at = 0;
  const allTemplates = templates();

  const listCol = el('div', 'demo-list');
  const formCol = el('div', 'demo-form');
  const previewBox = el('div', 'demo-preview-frame');
  const previewCol = el('div', 'demo-preview', previewBox);
  const status = el('span', 'demo-status');

  const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(deck));
  const current = () => deck.slides[at];

  function flash(msg: string) {
    status.textContent = msg;
    setTimeout(() => {
      if (status.textContent === msg) status.textContent = '';
    }, 2500);
  }

  function fitPreview() {
    const r = previewCol.getBoundingClientRect();
    const scale = Math.min((r.width - 16) / W, (window.innerHeight - r.top - 24) / H, 0.6);
    previewBox.style.setProperty('--s', String(Math.max(0.15, scale)));
  }

  function drawPreview() {
    const s = current();
    if (!s) {
      previewBox.replaceChildren(el('p', 'demo-empty', 'No cards. Add one on the left.'));
      return;
    }
    const node = renderSlide(s, at, deck.year);
    node.classList.add('no-anim');
    previewBox.replaceChildren(node);
  }

  /** Something on the current card changed: save, redraw the preview and the list label. */
  function changed(next: Slide) {
    deck = replace(deck, at, next);
    save();
    drawPreview();
    drawList();
  }

  /** The deck's shape changed (order, add, remove, rename): redraw everything. */
  function reshaped(next: Deck, select = at) {
    deck = next;
    at = Math.max(0, Math.min(select, deck.slides.length - 1));
    save();
    drawAll();
  }

  // ---------- left: the deck ----------

  function drawList() {
    const rows = deck.slides.map((s, i) => {
      const b = el(
        'button',
        `demo-card${i === at ? ' on' : ''}`,
        el('span', 'demo-card-n', String(i + 1)),
        el('span', 'demo-card-text', el('b', '', s.kicker || '(no kicker)'), el('small', '', `${s.id} · ${layoutOf(s)}`)),
      );
      b.addEventListener('click', () => {
        at = i;
        drawAll();
      });
      return b;
    });
    const btn = (label: string, fn: () => void, title = label) => {
      const b = el('button', 'btn ghost small', label);
      b.title = title;
      b.addEventListener('click', fn);
      return b;
    };
    const tools = el(
      'div',
      'demo-tools',
      btn('↑', () => reshaped(move(deck, at, at - 1), at - 1), 'Move up'),
      btn('↓', () => reshaped(move(deck, at, at + 1), at + 1), 'Move down'),
      btn('Duplicate', () => reshaped(duplicate(deck, at), at + 1)),
      btn('Delete', () => reshaped(remove(deck, at), at)),
    );
    const pick = el('select', 'demo-input') as HTMLSelectElement;
    for (const t of allTemplates) {
      const o = el('option', '', t.name) as HTMLOptionElement;
      o.value = t.key;
      pick.append(o);
    }
    const add = btn('Add after this card', () => {
      const t = allTemplates.find((x) => x.key === pick.value);
      if (t) reshaped(insert(deck, at + 1, t.slide), deck.slides.length ? at + 1 : 0);
    });
    listCol.replaceChildren(
      ...[
        el('h2', '', `Cards (${deck.slides.length})`),
        el('div', 'demo-cards', ...rows),
        ...(deck.slides.length ? [tools] : []),
        el('label', 'demo-label', 'Add a story', pick),
        add,
      ],
    );
  }

  // ---------- middle: the card's fields ----------

  function field(label: string, input: HTMLElement, hint?: string): HTMLElement {
    return el('label', 'demo-label', label, input, hint ? el('small', 'demo-hint', hint) : null);
  }

  function text(value: string | undefined, onInput: (v: string) => void, multi = false): HTMLElement {
    const i = el(multi ? 'textarea' : 'input', 'demo-input') as HTMLInputElement;
    i.value = value ?? '';
    if (multi) (i as unknown as HTMLTextAreaElement).rows = 3;
    i.addEventListener('input', () => onInput(i.value));
    return i;
  }

  function num(value: number | undefined, onInput: (v: number) => void): HTMLElement {
    const i = el('input', 'demo-input num') as HTMLInputElement;
    i.type = 'number';
    i.value = value === undefined ? '' : String(value);
    i.addEventListener('input', () => onInput(Number(i.value) || 0));
    return i;
  }

  function select(options: string[], value: string, onChange: (v: string) => void): HTMLSelectElement {
    const s = el('select', 'demo-input') as HTMLSelectElement;
    for (const v of options) {
      const o = el('option', '', v) as HTMLOptionElement;
      o.value = v;
      o.selected = v === value;
      s.append(o);
    }
    s.addEventListener('change', () => onChange(s.value));
    return s;
  }

  /** Sets a field, dropping it when blank so optional parts disappear from the card. */
  function set<K extends keyof Slide>(k: K, v: Slide[K] | '' | undefined) {
    const next = { ...current()! };
    if (v === '' || v === undefined) delete next[k];
    else next[k] = v as Slide[K];
    changed(next);
  }

  function section(title: string, ...children: (HTMLElement | null)[]): HTMLElement {
    return el('fieldset', 'demo-section', el('legend', '', title), ...children);
  }

  function barsSection(s: Slide): HTMLElement {
    const bars = s.bars ?? [];
    const setBars = (next: Bar[], redraw = false) => {
      set('bars', next.length ? next : undefined);
      if (redraw) drawForm();
    };
    const rows = bars.map((b, i) => {
      const upd = (patch: Partial<Bar>) => setBars(bars.map((x, k) => (k === i ? { ...x, ...patch } : x)));
      const del = el('button', 'btn ghost small', '✕');
      del.addEventListener('click', () =>
        setBars(
          bars.filter((_, k) => k !== i),
          true,
        ),
      );
      return el(
        'div',
        'demo-row',
        field(
          'Label',
          text(b.label, (v) => {
            b.label = v;
            upd({ label: v });
          }),
        ),
        field(
          'Size',
          num(b.value, (v) => {
            b.value = v;
            upd({ value: v });
          }),
        ),
        field(
          'Shown as',
          text(b.display, (v) => {
            b.display = v;
            upd({ display: v });
          }),
        ),
        del,
      );
    });
    const add = el('button', 'btn ghost small', '+ Add bar');
    add.addEventListener('click', () => setBars([...bars, { label: 'Name', value: 1, display: '1' }], true));
    return section(
      'Bars',
      el(
        'small',
        'demo-hint',
        'Size sets the bar length. "Shown as" is the text printed beside it, like "4.2k" or "3 min". On face-off layouts the first bar goes on top.',
      ),
      ...rows,
      add,
    );
  }

  function chartSection(s: Slide): HTMLElement {
    const c = s.chart;
    const kind = select(['none', 'hours', 'months', 'trend'], c?.kind ?? 'none', (k) => {
      if (k === 'none') set('chart', undefined);
      else {
        const len = k === 'hours' ? 24 : 12;
        const values = c?.values.length === len ? c.values : Array.from({ length: len }, (_, i) => 1 + ((i * 7) % 5));
        set('chart', {
          kind: k as 'hours',
          values,
          highlight: Math.min(c?.highlight ?? 0, len - 1),
          ...(k === 'trend' ? { prev: c?.prev ?? values.map((v) => v * 0.7) } : {}),
        });
      }
      drawForm();
    });
    const upd = (patch: Partial<NonNullable<Slide['chart']>>) => set('chart', { ...current()!.chart!, ...patch });
    return section(
      'Chart',
      field('Kind', kind),
      c
        ? field(
            'Values',
            text(c.values.join(', '), (v) => upd({ values: parseNumbers(v) })),
            c.kind === 'hours' ? '24 numbers, midnight first' : '12 numbers, January first',
          )
        : null,
      c && c.kind !== 'trend'
        ? field(
            'Highlighted bar (from 0)',
            num(c.highlight, (v) => upd({ highlight: v })),
          )
        : null,
      c?.kind === 'trend'
        ? field(
            'Last year',
            text((c.prev ?? []).join(', '), (v) => upd({ prev: parseNumbers(v) })),
          )
        : null,
    );
  }

  const rowsToText = (rows: ListRow[]) => rows.map((r) => (r.count ? `${r.text} | ${r.count}` : r.text)).join('\n');
  const textToRows = (t: string): ListRow[] =>
    t
      .split('\n')
      .filter((l) => l.trim())
      .map((l) => {
        const [text, count] = l.split('|').map((x) => x.trim());
        return count ? { text: text ?? '', count } : { text: text ?? '' };
      });

  function listsSection(s: Slide): HTMLElement {
    const lists = s.lists ?? [];
    const setLists = (next: SlideList[], redraw = false) => {
      set('lists', next.length ? next : undefined);
      if (redraw) drawForm();
    };
    const blocks = lists.map((l, i) => {
      const upd = (patch: Partial<SlideList>) => {
        Object.assign(l, patch);
        setLists(lists.map((x, k) => (k === i ? { ...l } : x)));
      };
      const ranked = el('input') as HTMLInputElement;
      ranked.type = 'checkbox';
      ranked.checked = l.ranked !== false;
      ranked.addEventListener('change', () => upd({ ranked: ranked.checked ? undefined : false }));
      const del = el('button', 'btn ghost small', 'Remove list');
      del.addEventListener('click', () =>
        setLists(
          lists.filter((_, k) => k !== i),
          true,
        ),
      );
      return el(
        'div',
        'demo-subsection',
        field(
          'Heading',
          text(l.who, (v) => upd({ who: v })),
        ),
        el('label', 'demo-check', ranked, 'Numbered'),
        field(
          'Rows',
          text(rowsToText(l.items), (v) => upd({ items: textToRows(v) }), true),
          'One per line, as "word | 42×"',
        ),
        field(
          'Emoji row',
          text(l.emoji ? rowsToText([l.emoji]) : '', (v) => upd({ emoji: textToRows(v)[0] })),
          'Optional, as "😂 | 120×"',
        ),
        del,
      );
    });
    const add = el('button', 'btn ghost small', '+ Add list');
    add.addEventListener('click', () => setLists([...lists, { who: 'Name', items: [{ text: 'word', count: '10×' }] }], true));
    return section('Lists', ...blocks, add);
  }

  function dotsSection(s: Slide): HTMLElement {
    const d = s.days;
    const on = d ? daysOn(d).filter(Boolean).length : 0;
    const spec = { len: d?.len ?? 355, active: on || 300, hi: d?.hi, gap: d?.gap };
    const regen = () => set('days', makeDots(spec, deck.year));
    const range = (label: string, key: 'hi' | 'gap') => {
      const r = spec[key];
      const a = num(r?.[0], (v) => {
        spec[key] = [v, spec[key]?.[1] ?? v];
        regen();
      });
      const b = num(r?.[1], (v) => {
        spec[key] = [spec[key]?.[0] ?? v, v];
        regen();
      });
      const clear = el('button', 'btn ghost small', 'Clear');
      clear.addEventListener('click', () => {
        spec[key] = undefined;
        regen();
        drawForm();
      });
      return el('div', 'demo-row', field(`${label} from day`, a), field('to day', b), clear);
    };
    const toggle = el('button', 'btn ghost small', d ? 'Remove day dots' : '+ Add day dots');
    toggle.addEventListener('click', () => {
      if (d) set('days', undefined);
      else regen();
      drawForm();
    });
    return section(
      'Day dots',
      el('small', 'demo-hint', 'Day 0 is 1 January. The run is lit up, the gap stays dark, and the rest are filled in at random.'),
      d
        ? el(
            'div',
            'demo-row',
            field(
              'Days covered',
              num(spec.len, (v) => {
                spec.len = v;
                regen();
              }),
            ),
            field(
              'Days with messages',
              num(spec.active, (v) => {
                spec.active = v;
                regen();
              }),
            ),
          )
        : null,
      d ? range('Highlighted run', 'hi') : null,
      d ? range('Silent gap', 'gap') : null,
      toggle,
    );
  }

  function rawSection(s: Slide): HTMLElement {
    const area = el('textarea', 'demo-input demo-raw') as HTMLTextAreaElement;
    area.value = JSON.stringify(s, null, 2);
    area.rows = 12;
    const apply = el('button', 'btn ghost small', 'Apply JSON');
    apply.addEventListener('click', () => {
      try {
        const next = JSON.parse(area.value) as Slide;
        const check = parseDeck(JSON.stringify({ year: deck.year, slides: [next] }));
        if (!check) throw new Error('needs id, kicker, title, a known theme and mascot');
        changed(next);
        drawForm();
        flash('Applied');
      } catch (e) {
        flash(`Bad JSON: ${(e as Error).message}`);
      }
    });
    const d = el('details', 'demo-section', el('summary', '', 'Raw card JSON'), area, apply);
    return d;
  }

  function drawForm() {
    const s = current();
    if (!s) {
      formCol.replaceChildren();
      return;
    }
    const layout = layoutOf(s);
    const want = LAYOUT_BY_ID[s.id];
    const ids = [...new Set([...Object.keys(LAYOUT_BY_ID), ...allTemplates.map((t) => t.slide.id)])].sort();
    const idList = el('datalist');
    idList.id = 'demo-ids';
    for (const id of ids) {
      const o = el('option') as HTMLOptionElement;
      o.value = id;
      idList.append(o);
    }
    const idInput = text(s.id, (v) => {
      set('id', v.trim() || 'custom');
      layoutNote.textContent = note();
    }) as HTMLInputElement;
    idInput.setAttribute('list', 'demo-ids');
    const note = () => {
      const c = current()!;
      const w = LAYOUT_BY_ID[c.id];
      const l = layoutOf(c);
      return w && w !== l ? `Layout: ${l}. The ${w} layout needs ${LAYOUT_NEEDS[w]}.` : `Layout: ${l}`;
    };
    const layoutNote = el('small', 'demo-hint', note());

    const mascot = select(MASCOTS, s.mascot, (v) => set('mascot', v as Slide['mascot']));
    const theme = select(THEMES, s.theme, (v) => set('theme', v as Slide['theme']));
    const matchTheme = el('button', 'btn ghost small', 'Use the mascot’s colour');
    matchTheme.addEventListener('click', () => {
      set('theme', MASCOT_THEME[current()!.mascot]);
      drawForm();
    });

    formCol.replaceChildren(
      el('h2', '', `Card ${at + 1}`),
      section('Story', field('Story id', idInput), layoutNote, idList),
      section('Look', el('div', 'demo-row', field('Mascot', mascot), field('Colour', theme)), matchTheme),
      section(
        'Words',
        field(
          'Kicker',
          text(s.kicker, (v) => set('kicker', v)),
        ),
        field(
          'Big number or word',
          text(s.big, (v) => set('big', v)),
          layout === 'bubble' || want === 'bubble' ? 'The bubble layout shouts this' : 'Optional',
        ),
        field(
          'Headline',
          text(s.title, (v) => set('title', v), true),
        ),
        field(
          'Body',
          text(s.body, (v) => set('body', v), true),
          'Optional speech bubble at the bottom',
        ),
        field(
          'Crowned person',
          text(s.who, (v) => set('who', v)),
          'Finale only: the receipt names them',
        ),
      ),
      barsSection(s),
      listsSection(s),
      chartSection(s),
      dotsSection(s),
      rawSection(s),
    );
  }

  // ---------- top bar ----------

  function topBar(): HTMLElement {
    const names = namesIn(deck).slice(0, 4);
    const pairs: [HTMLInputElement, HTMLInputElement][] = names
      .concat(['', ''])
      .slice(0, Math.max(2, names.length))
      .map((n) => {
        const from = el('input', 'demo-input') as HTMLInputElement;
        from.value = n;
        from.placeholder = 'Old name';
        const to = el('input', 'demo-input') as HTMLInputElement;
        to.placeholder = 'New name';
        return [from, to];
      });
    const renameBtn = el('button', 'btn small', 'Rename everywhere');
    renameBtn.addEventListener('click', () => {
      const p = pairs.map(([f, t]) => [f.value, t.value] as [string, string]).filter(([f, t]) => f.trim() && t.trim());
      if (!p.length) return flash('Fill in a new name first');
      reshaped(rename(deck, p));
      drawTop();
      flash('Renamed');
    });

    const year = num(deck.year, (v) => {
      deck = { ...deck, year: v || deck.year };
      save();
      drawPreview();
    });

    const btn = (label: string, fn: () => void, cls = 'btn ghost small') => {
      const b = el('button', cls, label);
      b.addEventListener('click', fn);
      return b;
    };
    const busy = async (b: HTMLElement, fn: () => Promise<void>) => {
      b.setAttribute('disabled', '');
      try {
        await fn();
      } finally {
        b.removeAttribute('disabled');
      }
    };
    const one: HTMLElement = btn('Download this card', () => busy(one, () => downloadSlide(current()!, at, deck.year)), 'btn small');
    const all: HTMLElement = btn('Download all', () => busy(all, () => downloadAll(deck.slides, deck.year)), 'btn small');

    const file = el('input') as HTMLInputElement;
    file.type = 'file';
    file.accept = 'application/json,.json';
    file.hidden = true;
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      file.value = '';
      if (!f) return;
      const d = parseDeck(await f.text());
      if (!d) return flash('That file isn’t a saved demo deck');
      reshaped(d, 0);
      drawTop();
      flash('Loaded');
    });

    return el(
      'div',
      'demo-top',
      el('div', 'demo-title', el('b', '', 'Yapped demo editor'), el('small', '', 'Local only. Edits save in this browser.')),
      el('div', 'demo-rename', el('span', 'demo-label', 'Names'), ...pairs.map(([f, t]) => el('span', 'demo-pair', f, '→', t)), renameBtn),
      el('label', 'demo-label inline', 'Year', year),
      el(
        'div',
        'demo-actions',
        one,
        all,
        btn('Save deck file', () => {
          const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
          const a = el('a') as HTMLAnchorElement;
          a.href = URL.createObjectURL(blob);
          a.download = 'yapped-demo-deck.json';
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        }),
        btn('Load deck file', () => file.click()),
        btn('Start over', () => {
          if (!window.confirm('Throw away this deck and start from the sample?')) return;
          reshaped(seedDeck(), 0);
          drawTop();
        }),
        file,
        status,
      ),
    );
  }

  let top = topBar();
  function drawTop() {
    const next = topBar();
    top.replaceWith(next);
    top = next;
  }

  function drawAll() {
    drawList();
    drawForm();
    drawPreview();
    fitPreview();
  }

  app.replaceChildren(el('div', 'demo', top, el('div', 'demo-body', listCol, formCol, previewCol)));
  document.title = 'Yapped demo editor';
  drawAll();
  window.addEventListener('resize', fitPreview);
  return () => window.removeEventListener('resize', fitPreview);
}
