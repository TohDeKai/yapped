// Gets files out of a drop: loose files, or a whole export folder. Only the
// files Yapped can read are opened, so a folder full of photos stays fast.

const WANTED = /\.(json|html?|txt|zip)$/i;

type Entry = {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (ok: (f: File) => void, err: (e: unknown) => void) => void;
  createReader?: () => { readEntries: (ok: (e: Entry[]) => void, err: (e: unknown) => void) => void };
};

async function walk(entry: Entry, depth: number, out: File[]) {
  if (entry.isFile && entry.file) {
    if (WANTED.test(entry.name)) out.push(await new Promise<File>((ok, err) => entry.file!(ok, err)));
    return;
  }
  // The export folder holds the pages at its top; one level more covers a folder of folders.
  if (!entry.isDirectory || !entry.createReader || depth > 1) return;
  const reader = entry.createReader();
  for (;;) {
    const batch = await new Promise<Entry[]>((ok, err) => reader.readEntries(ok, err));
    if (batch.length === 0) break;
    for (const e of batch) await walk(e, depth + 1, out);
  }
}

export async function filesFromDrop(dt: DataTransfer | null | undefined): Promise<File[]> {
  if (!dt) return [];
  const entries = [...(dt.items ?? [])]
    .filter((i) => i.kind === 'file')
    .map((i) => (i as DataTransferItem & { webkitGetAsEntry?: () => Entry | null }).webkitGetAsEntry?.() ?? null);
  if (entries.length && entries.every((e) => e) && entries.some((e) => e!.isDirectory)) {
    const out: File[] = [];
    for (const e of entries) await walk(e!, 0, out);
    return out;
  }
  return [...(dt.files ?? [])];
}
