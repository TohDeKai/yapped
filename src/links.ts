// Small helpers for moving between devices: is this a phone, send or copy a
// link, and draw a QR code (offline, no third-party service).

import QRCode from 'qrcode';

export function isPhoneLike(screen: { coarsePointer: boolean; width: number }): boolean {
  return screen.coarsePointer && screen.width < 820;
}

export function isPhone(): boolean {
  return isPhoneLike({
    coarsePointer: window.matchMedia?.('(pointer: coarse)').matches ?? false,
    width: Math.min(window.screen?.width ?? window.innerWidth, window.innerWidth),
  });
}

interface NavLike {
  share?: (data: ShareData) => Promise<void>;
  clipboard?: { writeText: (text: string) => Promise<void> };
}

export type SendResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/** Opens the share sheet if there is one, otherwise copies the link. */
export async function sendLink(
  url: string,
  nav: NavLike = navigator,
  opts: { copyOnly?: boolean; title?: string } = {},
): Promise<SendResult> {
  if (!opts.copyOnly && nav.share) {
    try {
      await nav.share({ url, title: opts.title ?? 'Yapped' });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  try {
    if (!nav.clipboard) return 'failed';
    await nav.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

/** The QR library packs a v2 link's uppercase story part in dense alphanumeric mode by itself. */
export function qrSvg(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: 'svg',
    errorCorrectionLevel: 'L',
    margin: 1,
    color: { dark: '#0b0b0f', light: '#f6f4ee' },
  });
}
