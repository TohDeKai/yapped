// Bytes as text that a QR code stores in its compact alphanumeric mode
// (5.5 bits a character, against 8 for ordinary text). Uses 43 of the 45 QR
// alphanumeric characters, leaving out space and %, which break in URLs.
// Every 2 bytes become 3 characters; a last odd byte becomes 2.

export const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ*+-./:';
const B = ALPHABET.length; // 43
const INDEX = new Map([...ALPHABET].map((c, i) => [c, i]));

export function toBase43(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 2) {
    if (i + 1 < bytes.length) {
      const n = (bytes[i] << 8) | bytes[i + 1];
      out += ALPHABET[n % B] + ALPHABET[Math.floor(n / B) % B] + ALPHABET[Math.floor(n / (B * B))];
    } else {
      const n = bytes[i];
      out += ALPHABET[n % B] + ALPHABET[Math.floor(n / B)];
    }
  }
  return out;
}

/** Throws on characters outside the alphabet or values that can't be bytes. */
export function fromBase43(text: string): Uint8Array {
  const digits = [...text].map((c) => {
    const d = INDEX.get(c);
    if (d === undefined) throw new Error('bad character');
    return d;
  });
  if (digits.length % 3 === 1) throw new Error('bad length');
  const out: number[] = [];
  for (let i = 0; i < digits.length; i += 3) {
    if (i + 2 < digits.length) {
      const n = digits[i] + digits[i + 1] * B + digits[i + 2] * B * B;
      if (n > 0xffff) throw new Error('bad value');
      out.push(n >> 8, n & 0xff);
    } else {
      const n = digits[i] + digits[i + 1] * B;
      if (n > 0xff) throw new Error('bad value');
      out.push(n);
    }
  }
  return Uint8Array.from(out);
}
