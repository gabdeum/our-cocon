// Spec 085 FR-001/FR-003 and SC-002: the Settings step's defaults from what the device says.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectDefaults, readDevice, regionOf, type DeviceReading } from './device-defaults';

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
afterEach(() => vi.restoreAllMocks());

const phone = (locale: string, hourCycle: string, firstDay: number | null): DeviceReading => ({ locale, hourCycle, firstDay, timeZone: 'Europe/Paris' });
const pick = ({ language, timeFormat, units, weekStart, storeProfile }: ReturnType<typeof detectDefaults>) => ({ language, timeFormat, units, weekStart, storeProfile });

describe('detectDefaults (SC-002)', () => {
  it.each([
    ['en-US', 'h12', 7, { language: 'en', timeFormat: '12h', units: 'imperial', weekStart: 'sunday', storeProfile: 'us' }],
    ['en-GB', 'h23', 1, { language: 'en', timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' }],
    ['fr-FR', 'h23', 1, { language: 'fr', timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' }],
    ['de-DE', 'h23', 1, { language: 'de', timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' }],
    ['ar-EG', 'h12', 6, { language: 'ar', timeFormat: '12h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' }],
    ['en-AU', 'h12', 1, { language: 'en', timeFormat: '12h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' }],
  ] as const)('%s', (locale, hourCycle, firstDay, expected) => {
    const found = detectDefaults(phone(locale, hourCycle, firstDay));
    expect(pick(found)).toEqual(expected);
    expect(Object.values(found.detected).every(Boolean)).toBe(true);
  });

  it('US1: English (France), 24-hour: metric, Europe, Monday', () => {
    expect(pick(detectDefaults(phone('en-FR', 'h23', 1)))).toEqual({ language: 'en', timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' });
  });

  it('falls back when nothing can be read, and says nothing was detected', () => {
    const found = detectDefaults({ locale: null, hourCycle: null, firstDay: null, timeZone: null });
    expect(pick(found)).toEqual({ language: 'en', timeFormat: '24h', units: 'metric', weekStart: 'monday', storeProfile: 'eu' });
    expect(Object.values(found.detected).some(Boolean)).toBe(false);
  });

  it('uses the region for the week start when the device has no week info', () => {
    expect(detectDefaults(phone('en-US', 'h12', null)).weekStart).toBe('sunday');
    expect(detectDefaults(phone('fr-FR', 'h23', null)).weekStart).toBe('monday');
  });

  it('a device where reading throws gets the fallbacks', () => {
    vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
      throw new Error('no Intl');
    });
    vi.stubGlobal('navigator', {});
    const reading = readDevice();
    expect(reading).toEqual({ locale: null, hourCycle: null, firstDay: null, timeZone: null });
    expect(detectDefaults(reading).timeFormat).toBe('24h');
    vi.unstubAllGlobals();
  });
});

describe('regionOf', () => {
  it('reads the region from the locale when Intl.Locale is missing (Hermes)', () => {
    const saved = Intl.Locale;
    (Intl as { Locale?: unknown }).Locale = undefined;
    try {
      expect(regionOf('en-US')).toBe('US');
      expect(regionOf('zh_Hant_TW')).toBe('TW');
      expect(regionOf('fr')).toBe(null);
    } finally {
      (Intl as { Locale?: unknown }).Locale = saved;
    }
  });

  it('fills in the region where it can', () => {
    expect(regionOf('fr')).toBe('FR');
  });
});
