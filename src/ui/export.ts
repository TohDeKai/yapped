// Saves a slide as a 1080×1920 PNG (Instagram Story size). On phones that
// support it we open the native share sheet so it can go straight to Stories.

import { toBlob } from 'html-to-image';
import type { Slide } from '../engine/stats';
import { H, W, renderSlide } from './slide';

async function snapshot(slide: Slide, index: number, year: number): Promise<Blob> {
  // Render a fresh, animation-free copy off screen so nothing is caught mid-fade.
  const host = document.createElement('div');
  host.className = 'export-host';
  const node = renderSlide(slide, index, year);
  node.classList.add('no-anim');
  host.append(node);
  document.body.append(host);
  try {
    await document.fonts?.ready;
    const blob = await toBlob(node, { width: W, height: H, pixelRatio: 1, cacheBust: true });
    if (!blob) throw new Error('Could not create the image.');
    return blob;
  } finally {
    host.remove();
  }
}

const fileName = (slide: Slide, index: number, year: number) => `yapped-${year}-${String(index + 1).padStart(2, '0')}-${slide.id}.png`;

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function shareSlide(slide: Slide, index: number, year: number): Promise<'shared' | 'downloaded'> {
  const blob = await snapshot(slide, index, year);
  const name = fileName(slide, index, year);
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'shared';
    }
  }
  download(blob, name);
  return 'downloaded';
}

/** Saves one slide as a PNG, skipping the share sheet. */
export async function downloadSlide(slide: Slide, index: number, year: number): Promise<void> {
  download(await snapshot(slide, index, year), fileName(slide, index, year));
}

export async function downloadAll(slides: Slide[], year: number): Promise<void> {
  for (let i = 0; i < slides.length; i++) {
    const blob = await snapshot(slides[i], i, year);
    download(blob, fileName(slides[i], i, year));
    await new Promise((r) => setTimeout(r, 300)); // browsers throttle rapid downloads
  }
}
