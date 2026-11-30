import { Platform } from 'react-native';
import { weekStartFor } from '@cocon/calendar';
import type { StoreProfile, Tracker, UnitSystem } from '@cocon/schemas';

// Spec 085 FR-001/FR-003: what the phone (or browser) already knows, for the onboarding Settings
// step. Read through `Intl` on every platform (build plan Q5: no new native module).

export type TimeFormat = '24h' | '12h';
export type WeekStart = 'monday' | 'sunday';
export type DefaultField = 'language' | 'timeFormat' | 'units' | 'weekStart' | 'storeProfile';

export interface DeviceDefaults {
  /** The device's language code ("fr", "de"), kept even with no translation yet. */
  language: string;
  timeFormat: TimeFormat;
  units: UnitSystem;
  weekStart: WeekStart;
  storeProfile: StoreProfile;
  timeZone: string | null;
  /** False where reading failed and the fallback is shown (no "From your phone" for it). */
  detected: Record<DefaultField, boolean>;
}

/** What was read from the device; null where it couldn't say. */
export interface DeviceReading {
  /** "en-US", "fr-FR". */
  locale: string | null;
  /** `Intl.DateTimeFormat#resolvedOptions().hourCycle`. */
  hourCycle: string | null;
  /** `Intl.Locale#getWeekInfo().firstDay`: 1 Monday … 7 Sunday. */
  firstDay: number | null;
  timeZone: string | null;
}

/** Regions that measure in imperial (FR-003). */
const IMPERIAL_REGIONS = new Set(['US', 'LR', 'MM']);

function attempt<T>(read: () => T | null | undefined): T | null {
  try {
    return read() ?? null;
  } catch {
    return null;
  }
}

/** Reads the device; each value on its own, so one failure doesn't lose the others. */
export function readDevice(): DeviceReading {
  const locale = attempt(() =>
    Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.language ? navigator.language : Intl.DateTimeFormat().resolvedOptions().locale,
  );
  return {
    locale,
    hourCycle: attempt(() => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle),
    firstDay: attempt(() => {
      if (!locale || typeof Intl.Locale !== 'function') return null;
      const l = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
      return (l.getWeekInfo?.() ?? l.weekInfo)?.firstDay;
    }),
    timeZone: attempt(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
  };
}

/** "en-US" → "US"; "fr" → "FR" where `Intl.Locale` can fill it in (Hermes may not have it). */
export function regionOf(locale: string | null): string | null {
  if (!locale) return null;
  const maximized = attempt(() => (typeof Intl.Locale === 'function' ? new Intl.Locale(locale).maximize().region : null));
  if (maximized) return maximized.toUpperCase();
  return /[-_]([A-Za-z]{2})(?:[-_]|$)/.exec(locale)?.[1]?.toUpperCase() ?? null;
}

/**
 * FR-001: the defaults the Settings step opens with. Anything unknown falls back to English,
 * 24-hour, Metric, Europe, Monday (edge cases), marked not detected.
 */
export function detectDefaults(reading: DeviceReading = readDevice()): DeviceDefaults {
  const language = reading.locale ? /^([a-z]{2,3})\b/i.exec(reading.locale)?.[1]?.toLowerCase() ?? null : null;
  const region = regionOf(reading.locale);
  const timeFormat: TimeFormat | null = reading.hourCycle ? (reading.hourCycle === 'h23' || reading.hourCycle === 'h24' ? '24h' : '12h') : null;
  // Only Monday and Sunday are offered (spec 029): a Saturday-first locale (firstDay 6) starts on Monday.
  const weekStart: WeekStart | null = reading.firstDay ? (reading.firstDay === 7 ? 'sunday' : 'monday') : region ? (weekStartFor('automatic', region) === 0 ? 'sunday' : 'monday') : null;
  return {
    language: language ?? 'en',
    timeFormat: timeFormat ?? '24h',
    units: region && IMPERIAL_REGIONS.has(region) ? 'imperial' : 'metric',
    weekStart: weekStart ?? 'monday',
    // FR-007: follows the region (and so Units) on first detection only.
    storeProfile: region === 'US' ? 'us' : 'eu',
    timeZone: reading.timeZone,
    detected: { language: language !== null, timeFormat: timeFormat !== null, units: region !== null, weekStart: weekStart !== null, storeProfile: region !== null },
  };
}

/** The rows that changed from what the device said, as `onboarding_default_changed` (FR-007, Tracking). */
export function trackChanges(tracker: Tracker, found: DeviceDefaults, choice: Pick<DeviceDefaults, 'timeFormat' | 'units' | 'weekStart' | 'storeProfile'>, language: string) {
  const pairs = [
    ['time_format', found.timeFormat, choice.timeFormat],
    ['units', found.units, choice.units],
    ['week_start', found.weekStart, choice.weekStart],
    ['store_profile', found.storeProfile, choice.storeProfile],
    ['language', found.language, language],
  ] as const;
  for (const [field, from, to] of pairs) if (from !== to) tracker.track('onboarding_default_changed', { field, from, to });
}
