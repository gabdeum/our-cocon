# Feature Specification: 085 — Settings pre-filled from the device

**Status**: Draft · **Depends on**: 003, 021 (`store_profile`), 027 (family units), 029 (Settings; `member_calendar_settings.week_start` and `time_format`), 071 (travel time zones), 076 (languages: `members.language`), 084
**Input**: Never ask what the phone already knows. Detect language, time format, units, week start and time zone, show them on one screen marked "From your phone", and let people change any of them in one tap.
**Design**: `OC-Onboarding-Settings.dc.html` (create), `OC-Onboarding-JoinSettings.dc.html` (join); `design/ui/OC-Onboarding.md` § Settings.

## User Scenarios & Testing

### User Story 1 — It's already right (P1)
**Given** an iPhone set to English (France), 24-hour time, metric, **When** Gabriel reaches Settings, **Then** he sees Language English, Time format 24-hour ("Dinner at 19:30"), Units Metric ("250 g · 200 ml · 180 °C"), Where you shop Europe, Week starts on Monday, and taps "Looks good".

### User Story 2 — Change one thing (P1)
**Given** the same screen, **When** he taps 12-hour, **Then** the sample reads "Dinner at 7:30 pm" and the choice is saved when he taps "Looks good".

### User Story 3 — Joiner keeps the family's choices (P1)
**Given** Léa joins the Martin Cocon from a US phone, **Then** her own language and time format come from her phone, while Units, Where you shop and Week starts show the family's values (Metric, Europe, Monday) read-only, with "Gabriel chose these for the whole family, so everyone's grocery list matches. Change them together in Settings."

### Edge cases
- Detection fails or a value is unknown: fall back to English, 24-hour, Metric, Europe, Monday, and don't show the "From your phone" tag for that row.
- `measurementSystem` is `uk`: Units Metric, Where you shop Europe.
- Detected language not supported yet: show English and keep the detected code for later.

## Requirements

- **FR-001**: Module `lib/locale/detectDefaults.ts` returns `{ language, timeFormat, units, temperatureUnit, weekStart, timeZone, storeProfile, detected: Record<field, boolean> }`. It's pure apart from reading the device, and unit-tested with mocked locales.
- **FR-002 Native** (`expo-localization`):
  - language: `getLocales()[0].languageCode`
  - time format: `getCalendars()[0].uses24hourClock` (true → `24h`)
  - units: `getLocales()[0].measurementSystem` (`metric` | `uk` → metric, `us` → imperial)
  - temperature: `getLocales()[0].temperatureUnit`
  - week start: `getCalendars()[0].firstWeekday` (1 = Sunday … 7 = Saturday)
  - time zone: `getCalendars()[0].timeZone`
  - store profile: `getLocales()[0].regionCode === 'US'` → `us`, else `eu`
- **FR-003 Web fallback**: `navigator.languages`; `Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hourCycle` (`h23`/`h24` → 24h); `new Intl.Locale(navigator.language).getWeekInfo?.().firstDay` (or `.weekInfo`), default Monday; region `US`, `LR`, `MM` → imperial; `Intl.DateTimeFormat().resolvedOptions().timeZone`.
- **FR-004 Where values live**:
  - Per person (member or profile): `language`, `time_format` (`24h` | `12h`), `time_zone` (saved silently, not shown).
  - Per family: `units` (existing setting from spec 027), `store_profile` (existing, spec 021), `week_start` (new unless the calendar specs already have it: reuse it).
- **FR-005**: Create path: the screen shows "Just for you" (Language, Time format) and "For the whole family" (Units, Where you shop, Week starts on). All editable. Joining path: "Just for you" editable; "Shared by the {family} Cocon" read-only on `surface-soft`.
- **FR-006**: Rows that were detected show the sage tag "From your phone" once, under the title, with "Tap anything to change it."
- **FR-007**: Live samples: time "Dinner at 19:30" / "Dinner at 7:30 pm"; units "250 g · 200 ml · 180 °C" / "1 cup · 7 oz · 350 °F". Where you shop follows Units on first detection only (Metric → Europe, Imperial → US); after that they change independently.
- **FR-008**: All time display in the app reads `time_format` from the person, never from the device after onboarding.
- **FR-009**: "Looks good" saves everything in one write.

## Success Criteria
- **SC-001**: On a fresh install, at least 80% of people tap "Looks good" without changing anything (PostHog).
- **SC-002**: Unit tests cover en-US, en-GB, fr-FR, de-DE, en-AU, and a device where detection throws.

## Tracking (PostHog)
| Event | Properties |
| --- | --- |
| `onboarding_defaults_detected` | `language`, `time_format`, `units`, `week_start`, `store_profile`, `platform` |
| `onboarding_default_changed` | `field`, `from`, `to` |

## Warnings and errors
None shown; detection failures fall back silently (FR edge cases).

## Needs your attention
- The app is English-only for now. I kept the Language row and store the detected code; the picker only lists languages that have translations. Say if you'd rather hide the row until French ships.
- Week start: if Calendar settings already store it, reuse that setting.
- The family Units setting from spec 027 is "Metric · Imperial"; the screen uses those words.

## Changelog
- 2026-11-29: First draft.
- 2026-11-30: Filed as 085 from cocon-onboarding-handoff-20261130 (placeholders O1–O6 → 084–089); Depends on points at the repo's specs.
- 2026-11-30: Built (PR A with 084). `apps/app/lib/device-defaults.ts` (the spec's `lib/locale/detectDefaults`; lib files are flat) reads everything through `Intl` on every platform (build plan Q5: no native module, so an update is enough); where Hermes lacks `Intl.Locale` the region comes from the locale string. "Looks good" calls `save_onboarding_settings` (one write, and the next step with it). Deviations:
  - Units and Week starts on are each person's (decision 25, spec 051; calendar C8), so they sit under "Just for you" on both paths, saved to `member_recipe_settings.units` and `member_calendar_settings.week_start`. "For the whole family" (create) and "Shared by {family}" (join, read-only) hold Where you shop; the creator's units also become the family's default.
  - Time format is saved as `24h`/`12h` (FR-008 holds through the existing calendar settings); Language stays Automatic unless changed on the existing Language page, which the row opens. No personal time zone is saved (Q5); FR-004's `time_zone` is only in the detection.
  - Temperature follows Units (°C with Metric); there's no separate setting.
  - Where you shop doesn't follow the Units toggle live as the mockup does (FR-007: first detection only).
  - Segmented items are 44 tall (`control-md`, the touch-target minimum), not 40. `SegmentedSettingRow` gained `aside` for the live samples.
  - FR-002's `expo-localization` reads are replaced by `Intl` (FR-003's web path, used everywhere). "Shared by the {family} Cocon" reads "Shared by The Martin Cocon" (the full name, decision Q11).
  - A detected language with no translation yet ("de") shows English and is kept only in `onboarding_defaults_detected`, not stored.
  - "Needs your attention" is settled: French and Spanish exist (spec 076), week start already lived in Calendar settings and is reused.

