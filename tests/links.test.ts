import { describe, expect, it, vi } from 'vitest';
import { isPhoneLike, qrSvg, sendLink } from '../src/links';

describe('isPhoneLike', () => {
  it('treats a narrow touch screen as a phone', () => {
    expect(isPhoneLike({ coarsePointer: true, width: 390 })).toBe(true);
  });
  it('treats a laptop as not a phone, even when the window is narrow', () => {
    expect(isPhoneLike({ coarsePointer: false, width: 390 })).toBe(false);
  });
  it('treats a tablet-sized touch screen as not a phone', () => {
    expect(isPhoneLike({ coarsePointer: true, width: 1024 })).toBe(false);
  });
});

describe('sendLink', () => {
  const url = 'https://yapped.example/';

  it('opens the share sheet when there is one', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await sendLink(url, { share, clipboard: { writeText: vi.fn() } })).toBe('shared');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url }));
  });

  it('copies the link when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await sendLink(url, { clipboard: { writeText } })).toBe('copied');
    expect(writeText).toHaveBeenCalledWith(url);
  });

  it('treats closing the share sheet as fine, not an error', async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error('x'), { name: 'AbortError' }));
    expect(await sendLink(url, { share, clipboard: { writeText: vi.fn() } })).toBe('cancelled');
  });

  it('falls back to copying if sharing fails', async () => {
    const share = vi.fn().mockRejectedValue(new Error('nope'));
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await sendLink(url, { share, clipboard: { writeText } })).toBe('copied');
  });

  it('can be told to copy only', async () => {
    const share = vi.fn();
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await sendLink(url, { share, clipboard: { writeText } }, { copyOnly: true })).toBe('copied');
    expect(share).not.toHaveBeenCalled();
  });

  it('reports failure when nothing works', async () => {
    expect(await sendLink(url, {})).toBe('failed');
  });
});

describe('qrSvg', () => {
  it('draws a QR code for a long story link, offline', async () => {
    const svg = await qrSvg('https://yapped.example/#s=v1.' + 'A'.repeat(1500));
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('<path');
  });

  it('packs the uppercase story part of a v2 link densely, so its QR is smaller', async () => {
    const side = (svg: string) => Number(svg.match(/viewBox="0 0 (\d+)/)![1]);
    const v2 = await qrSvg('https://yapped.example/#s=v2.' + '0A:'.repeat(600));
    const mixedCase = await qrSvg('https://yapped.example/#s=v1.' + '0a_'.repeat(600));
    expect(side(v2)).toBeLessThan(side(mixedCase));
  });
});
