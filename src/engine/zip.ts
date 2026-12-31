// Pulls one text file out of a zip without loading the whole zip: the file list
// sits at the end, so a zip full of photos stays cheap to open, even on a phone.

import { inflateSync } from 'fflate';
import { ExportError, checkExportSize } from './parse';

const BAD_ZIP = 'Couldn’t open that zip. Export the chat again and drop in the new file.';
const END_SIG = 0x06054b50;
const ENTRY_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

interface Entry {
  name: string;
  method: number;
  packed: number;
  size: number;
  offset: number;
}

const viewOf = async (file: Blob, from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer());

async function entriesOf(file: Blob): Promise<Entry[]> {
  // The end record is 22 bytes plus a comment of up to 64 KB.
  const tail = await viewOf(file, Math.max(0, file.size - 65557), file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== END_SIG) end--;
  if (end < 0) throw new ExportError(BAD_ZIP);
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (start === 0xffffffff) throw new ExportError('That zip is too big to read here. Export again without media.');

  const dir = await viewOf(file, start, start + size);
  const out: Entry[] = [];
  for (let p = 0; p + 46 <= dir.byteLength && dir.getUint32(p, true) === ENTRY_SIG; ) {
    const nameLen = dir.getUint16(p + 28, true);
    out.push({
      name: new TextDecoder().decode(new Uint8Array(dir.buffer, p + 46, Math.min(nameLen, dir.byteLength - p - 46))),
      method: dir.getUint16(p + 10, true),
      packed: dir.getUint32(p + 20, true),
      size: dir.getUint32(p + 24, true),
      offset: dir.getUint32(p + 42, true),
    });
    p += 46 + nameLen + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
  }
  return out;
}

/** The text of the file `pick` chooses from the zip's file names, or undefined if it picks none. */
export async function textFromZip(file: Blob, pick: (names: string[]) => string | undefined): Promise<string | undefined> {
  const entries = await entriesOf(file).catch((e) => {
    throw e instanceof RangeError ? new ExportError(BAD_ZIP) : e;
  });
  const name = pick(entries.map((e) => e.name));
  const entry = entries.find((e) => e.name === name);
  if (!entry) return undefined;
  checkExportSize(entry.size);
  const head = await viewOf(file, entry.offset, entry.offset + 30);
  if (head.byteLength < 30 || head.getUint32(0, true) !== LOCAL_SIG) throw new ExportError(BAD_ZIP);
  const from = entry.offset + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const packed = new Uint8Array(await file.slice(from, from + entry.packed).arrayBuffer());
  if (entry.method === 0) return new TextDecoder().decode(packed);
  if (entry.method !== 8) throw new ExportError(BAD_ZIP);
  try {
    return new TextDecoder().decode(inflateSync(packed, { out: new Uint8Array(entry.size) }));
  } catch {
    throw new ExportError(BAD_ZIP);
  }
}
