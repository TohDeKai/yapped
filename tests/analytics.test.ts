// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { BEACON_SRC, beaconScript } from '../src/analytics';

describe('page analytics (Cloudflare Web Analytics)', () => {
  it('stays off without a token', () => {
    expect(beaconScript('', '')).toBeNull();
  });

  it('counts the landing and About pages', () => {
    for (const hash of ['', '#about']) {
      const s = beaconScript('abc123', hash)!;
      expect(s.src).toBe(BEACON_SRC);
      expect(s.defer).toBe(true);
      expect(JSON.parse(s.dataset.cfBeacon!)).toEqual({ token: 'abc123', spa: false });
    }
  });

  it('never loads on a story link, whose # carries names and stats', () => {
    expect(beaconScript('abc123', '#s=v2.ABC')).toBeNull();
    expect(beaconScript('abc123', '#s=v1.abc')).toBeNull();
  });
});
