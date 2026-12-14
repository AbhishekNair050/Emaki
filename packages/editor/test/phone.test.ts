import { describe, expect, it } from 'vitest';
import { CUSTOM, DEFAULTS, DEVICES, MAX_SIDE, MIN_SIDE, fitScale, isSideways, readSettings, screenSize } from '../src/phone.ts';

describe('phone preview settings', () => {
  it('falls back to the defaults for missing or broken storage', () => {
    expect(readSettings(null)).toEqual(DEFAULTS);
    expect(readSettings('not json')).toEqual(DEFAULTS);
    expect(readSettings('"a string"')).toEqual(DEFAULTS);
    expect(readSettings(JSON.stringify({ device: 'no-such-phone' })).device).toBe(DEFAULTS.device);
  });

  it('keeps the old on/off switch until the new settings are saved', () => {
    expect(readSettings(null, 'on').on).toBe(true);
    expect(readSettings(JSON.stringify({ on: false }), 'on').on).toBe(false);
  });

  it('keeps custom sizes within bounds', () => {
    const s = readSettings(JSON.stringify({ device: CUSTOM, custom: { w: 10, h: 99999 } }));
    expect(s.device).toBe(CUSTOM);
    expect(s.custom).toEqual({ w: MIN_SIDE, h: MAX_SIDE });
  });
});

describe('phone preview screen', () => {
  const phone = { ...DEFAULTS, device: DEVICES[0]!.id };

  it('holds a locked game its own way and turns an any-way game as asked', () => {
    expect(isSideways('landscape', { ...phone, sideways: false })).toBe(true);
    expect(isSideways('portrait', { ...phone, sideways: true })).toBe(false);
    expect(isSideways('any', { ...phone, sideways: true })).toBe(true);
    expect(isSideways('any', phone)).toBe(false);
  });

  it('uses the device size, long side across when sideways', () => {
    expect(screenSize(phone, false)).toEqual({ w: 390, h: 844 });
    expect(screenSize(phone, true)).toEqual({ w: 844, h: 390 });
    // A custom size typed sideways is still a phone held upright until turned.
    expect(screenSize({ ...phone, device: CUSTOM, custom: { w: 900, h: 400 } }, false)).toEqual({ w: 400, h: 900 });
  });

  it('scales the screen and its bezel to fit inside the margin', () => {
    const s = fitScale({ w: 390, h: 844 }, { w: 800, h: 600 }, 10, 12);
    expect(s).toBeCloseTo((600 - 24) / (844 + 20));
    expect(fitScale({ w: 390, h: 844 }, { w: 4000, h: 4000 }, 10, 12)).toBeGreaterThan(1);
  });
});
