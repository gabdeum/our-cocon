import { useState } from 'react';
import { View } from 'react-native';
import type { CalendarView, TimeFormatSetting, WeekStartSetting } from '@cocon/schemas/calendar';
import type { MemberCalendarSettingsUpdate, Tracker, UnitSystem } from '@cocon/schemas';
import { BottomSheet, Card, ListRow, RadioCard, SegmentedSettingRow, SettingRow, Text } from '@cocon/ui';
import type { CalendarPrefs } from '../../lib/calendar-prefs';
import { cityOf, sameClock } from '../../lib/travel';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { SettingsFlow, SettingsGroup, SettingsPage } from './SettingsPage';

const s = strings.settings.display;

export interface DisplaySettingsProps {
  /** The app's language, in its own words ("English"). */
  languageName: string;
  onOpenLanguage: () => void;
  /** Spec 051: the member's own units. */
  units: UnitSystem;
  onUnitsChange: (units: UnitSystem) => Promise<'saved' | 'failed'>;
  /** The member's calendar settings (spec 029 FR-007). */
  prefs: CalendarPrefs;
  onChange: (change: MemberCalendarSettingsUpdate) => Promise<'saved' | 'failed'>;
  /** Spec 071: the family's zone (null until the first phone claims it), the member's own, and this phone's. */
  familyTimeZone: string | null;
  myTimeZone: string | null;
  phoneTimeZone: string;
  /** No family zone yet: only the owner sets it, as on the old Calendar settings (spec 029 FR-010). */
  isOwner: boolean;
  /** Each throws when the database refuses. */
  onUsePhoneZone: () => Promise<void>;
  onUseFamilyZone: () => Promise<void>;
  onBack: () => void;
  tracker: Tracker;
  readOnly?: boolean;
}

/**
 * Menu › Language & display (`/settings/display`, spec 100 FR-007; OC-SettingsDisplay): how the app
 * reads for this member. Language and units, the time zone their times follow (FR-008), the clock,
 * and the calendar's own settings, all theirs alone.
 */
export function DisplaySettings(p: DisplaySettingsProps) {
  const { prefs, readOnly } = p;
  const toast = useToast();
  const [zoneOpen, setZoneOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // A failed save reverts and is a warn toast (spec 053 FR-015).
  const said = (result: 'saved' | 'failed') => {
    if (result === 'failed') toast.show({ text: s.saveFailed, tone: 'warn' });
  };
  const change = async (update: MemberCalendarSettingsUpdate) => said(await p.onChange(update));

  // FR-008: the zone the member's times follow: their own, else the family's (else this phone's, until it's claimed).
  const followed = p.myTimeZone ?? p.familyTimeZone ?? p.phoneTimeZone;
  const zoneEdits = !readOnly && (p.familyTimeZone !== null || p.isOwner);
  // "The family's time zone" only when it isn't the phone's already, or the member keeps their own.
  const offerFamily = p.familyTimeZone !== null && (p.myTimeZone !== null || !sameClock(p.familyTimeZone, p.phoneTimeZone));
  // The option in use, ticked: the family's while they follow it (the phone's when that's the same clock).
  // None while the family has no zone yet, so the owner's pick sets it.
  const inUse: 'phone' | 'family' | null =
    p.familyTimeZone === null ? null : p.myTimeZone === null ? (offerFamily ? 'family' : 'phone') : sameClock(p.myTimeZone, p.phoneTimeZone) ? 'phone' : null;

  async function choose(choice: 'phone' | 'family') {
    // Already the one in use: nothing to save.
    if (choice === inUse) return setZoneOpen(false);
    setSaving(true);
    try {
      await (choice === 'phone' ? p.onUsePhoneZone() : p.onUseFamilyZone());
      p.tracker.track('time_zone_set', { choice });
      setZoneOpen(false);
    } catch {
      toast.show({ text: s.saveFailed, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <SettingsPage title={s.title} scope="you" onBack={p.onBack} lead={s.lead} tracker={p.tracker}>
      <SettingsFlow>
        <SettingsGroup title={s.languageUnits}>
          <Card className="gap-0 px-16 py-4">
            <ListRow title={s.language} sub={s.languageHint} trailing={{ kind: 'chevron', text: p.languageName }} onPress={p.onOpenLanguage} flush />
            <SegmentedSettingRow<UnitSystem>
              label={s.units}
              hint={s.unitsHint}
              value={p.units}
              segments={[
                { key: 'metric', label: s.metric },
                { key: 'imperial', label: s.imperial },
              ]}
              onChange={(units) => units !== p.units && void p.onUnitsChange(units).then(said)}
              disabled={readOnly}
              last
            />
          </Card>
        </SettingsGroup>

        <SettingsGroup title={s.time}>
          <Card className="gap-0 px-16 py-4">
            <ListRow
              title={s.timeZone}
              sub={s.timeZoneHint}
              trailing={zoneEdits ? { kind: 'chevron', text: cityOf(followed) } : { kind: 'value', text: cityOf(followed) }}
              onPress={zoneEdits ? () => setZoneOpen(true) : undefined}
              flush
            />
            <SegmentedSettingRow<TimeFormatSetting>
              label={s.timeFormat}
              hint={s.timeFormatHint}
              value={prefs.time_format}
              segments={(['automatic', '24h', '12h'] as const).map((key) => ({ key, label: s.timeFormats[key] }))}
              onChange={(time_format) => time_format !== prefs.time_format && void change({ time_format })}
              disabled={readOnly}
            />
            <SegmentedSettingRow<WeekStartSetting>
              label={s.weekStart}
              value={prefs.week_start}
              segments={(['automatic', 'sunday', 'monday'] as const).map((key) => ({ key, label: s.weekStarts[key] }))}
              onChange={(week_start) => week_start !== prefs.week_start && void change({ week_start })}
              disabled={readOnly}
              last
            />
          </Card>
        </SettingsGroup>

        <SettingsGroup title={s.calendar}>
          <Card className="gap-0 px-16 py-4">
            <SegmentedSettingRow<CalendarView>
              label={s.opensOn}
              value={prefs.opens_on}
              segments={(['month', 'week', 'day', 'agenda'] as const).map((key) => ({ key, label: s.views[key] }))}
              onChange={(opens_on) => opens_on !== prefs.opens_on && void change({ opens_on })}
              disabled={readOnly}
            />
            <SettingRow label={s.birthdays} hint={s.birthdaysHint} value={prefs.show_birthdays} onValueChange={(on) => void change({ show_birthdays: on })} disabled={readOnly} />
            <SettingRow label={s.fadePast} hint={s.fadePastHint} value={prefs.fade_past} onValueChange={(on) => void change({ fade_past: on })} disabled={readOnly} last />
          </Card>
        </SettingsGroup>

      </SettingsFlow>
      <BottomSheet visible={zoneOpen} onClose={() => setZoneOpen(false)} title={s.timeZone} closeLabel={s.close}>
        <View className="gap-14">
          <Text size={15} weight="600" color="ink-muted">
            {s.timeZoneLead}
          </Text>
          <View role="radiogroup" aria-label={s.timeZone} className="gap-8">
            <RadioCard label={s.phoneZone(cityOf(p.phoneTimeZone))} selected={inUse === 'phone'} onPress={() => void (saving ? undefined : choose('phone'))} />
            {offerFamily && p.familyTimeZone ? (
              <RadioCard label={s.familyZone(cityOf(p.familyTimeZone))} selected={inUse === 'family'} onPress={() => void (saving ? undefined : choose('family'))} />
            ) : null}
          </View>
        </View>
      </BottomSheet>
    </SettingsPage>
  );
}
