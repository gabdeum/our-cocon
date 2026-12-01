import { useState } from 'react';
import { View } from 'react-native';
import { BottomSheet, Card, ListGroup, ListRow, Overline, RadioCard, SegmentedSettingRow, Tag, Text, useLayoutTier } from '@cocon/ui';
import type { StoreProfile, UnitSystem } from '@cocon/schemas';
import type { TimeFormat, WeekStart } from '../../lib/device-defaults';
import type { OnboardingKind } from '../../lib/onboarding';
import { strings } from '../../strings';
import { LanguageChoices, type LanguageSettingsProps } from '../settings/LanguageSettings';
import { OnboardingFrame } from './OnboardingFrame';

const t = strings.onboarding.settings;

/** What the Settings step saves (spec 085 FR-004): the person's own, and where the family shops. */
export interface SettingsChoice {
  timeFormat: TimeFormat;
  units: UnitSystem;
  weekStart: WeekStart;
  storeProfile: StoreProfile;
}

export interface DeviceSettingsProps {
  kind: OnboardingKind;
  position: { n: number; of: number } | null;
  /** Where the screen opens: the device's defaults, or what was picked before a trip to Language. */
  initial: SettingsChoice;
  /** At least one value came from the device: the "From your phone" tag (FR-006). */
  fromPhone: boolean;
  /** The language the app is in, in its own words ("Français"). */
  languageName: string;
  /** Menu › Language's choices, in a sheet below 600 and a centred card from 600. */
  language: Omit<LanguageSettingsProps, 'onBack'>;
  /** Join: the family's own values, read-only (FR-005), and who set them up. */
  shared?: { familyName: string; storeProfile: StoreProfile; ownerName: string };
  onChange: (choice: SettingsChoice) => void;
  onBack?: () => void;
  /** Saves and moves on; false keeps the screen with its message. */
  onSubmit: (choice: SettingsChoice) => Promise<boolean>;
}

type Sheet = 'language' | 'weekStart' | 'shop' | null;

/**
 * OC-Onboarding-Settings and OC-Onboarding-JoinSettings (spec 085): what the phone already knows,
 * one tap to change any of it. Units and week start are each person's (decision 25, build plan Q5),
 * so "For the whole family" holds where the family shops; a joiner sees it read-only.
 */
export function DeviceSettings({ kind, position, initial, fromPhone, languageName, language, shared, onChange, onBack, onSubmit }: DeviceSettingsProps) {
  const [choice, setChoice] = useState(initial);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const set = (change: Partial<SettingsChoice>) => {
    const next = { ...choice, ...change };
    setChoice(next);
    onChange(next);
  };

  async function submit() {
    setBusy(true);
    setFailed(false);
    const ok = await onSubmit(choice);
    setBusy(false);
    if (!ok) setFailed(true);
  }

  const wide = useLayoutTier().tier === 'expanded';
  const weekDay = (w: WeekStart) => (w === 'monday' ? t.monday : t.sunday);
  const shop = (p: StoreProfile) => (p === 'eu' ? t.eu : t.us);

  return (
    <OnboardingFrame position={position} wide="wide" onBack={onBack} title={kind === 'join' ? t.joinTitle : t.title} main={{ label: t.looksGood, onPress: () => void submit(), busy }}>
      {fromPhone ? (
        <View className="gap-6">
          <Tag label={`✓ ${t.fromPhone}`} className="self-start" />
          <Text size={15} weight="600" color="ink-muted">
            {t.tapToChange}
          </Text>
        </View>
      ) : null}

      {/* From 960 the two groups sit side by side (spec 089 FR-004). */}
      <View className={wide ? 'flex-row items-start gap-16' : 'gap-16'}>
      <View className={wide ? 'min-w-0 flex-1' : undefined}>
      <ListGroup title={t.justForYou} inset>
        <ListRow flush title={t.language} trailing={{ kind: 'chevron', text: languageName }} onPress={() => setSheet('language')} />
        <SegmentedSettingRow<TimeFormat>
          label={t.timeFormat}
          aside={choice.timeFormat === '24h' ? t.timeSample24 : t.timeSample12}
          value={choice.timeFormat}
          segments={[
            { key: '24h', label: t.h24 },
            { key: '12h', label: t.h12 },
          ]}
          onChange={(timeFormat) => set({ timeFormat })}
        />
        <SegmentedSettingRow<UnitSystem>
          label={t.units}
          aside={choice.units === 'metric' ? t.unitsSampleMetric : t.unitsSampleImperial}
          value={choice.units}
          segments={[
            { key: 'metric', label: t.metric },
            { key: 'imperial', label: t.imperial },
          ]}
          onChange={(units) => set({ units })}
        />
        <ListRow flush last title={t.weekStart} trailing={{ kind: 'chevron', text: weekDay(choice.weekStart) }} onPress={() => setSheet('weekStart')} />
      </ListGroup>
      </View>

      <View className={wide ? 'min-w-0 flex-1' : undefined}>
      {shared ? (
        <View className="gap-6">
          <Overline>{t.sharedBy(shared.familyName)}</Overline>
          <Card tone="soft" className="gap-0 px-16 py-4">
            <View role="list">
              <ListRow flush last title={t.shop} trailing={{ kind: 'value', text: shop(shared.storeProfile) }} />
            </View>
          </Card>
          <Text size={13} weight="600" color="ink-muted">
            {t.chose(shared.ownerName)}
          </Text>
        </View>
      ) : (
        <ListGroup title={t.forFamily} inset>
          <ListRow flush last title={t.shop} sub={t.shopHint} trailing={{ kind: 'chevron', text: shop(choice.storeProfile) }} onPress={() => setSheet('shop')} />
        </ListGroup>
      )}
      </View>
      </View>

      {failed ? (
        <Text role="alert" size={14} weight="700" color="warn">
          {strings.onboarding.saveFailed}
        </Text>
      ) : null}

      <BottomSheet
        visible={sheet !== null}
        onClose={() => setSheet(null)}
        title={sheet === 'shop' ? t.shop : sheet === 'language' ? t.language : t.weekStart}
        lead={sheet === 'shop' ? t.shopHint : undefined}
        closeLabel={t.close}
      >
        {sheet === 'language' ? (
          <LanguageChoices
            {...language}
            onChoose={(setting) => {
              language.onChoose(setting);
              setSheet(null);
            }}
          />
        ) : (
          <View role="radiogroup" aria-label={sheet === 'shop' ? t.shop : t.weekStart} className="gap-8">
            {sheet === 'shop'
              ? (['eu', 'us'] as const).map((p) => (
                  <RadioCard
                    key={p}
                    label={shop(p)}
                    selected={choice.storeProfile === p}
                    onPress={() => {
                      set({ storeProfile: p });
                      setSheet(null);
                    }}
                  />
                ))
              : (['monday', 'sunday'] as const).map((w) => (
                  <RadioCard
                    key={w}
                    label={weekDay(w)}
                    selected={choice.weekStart === w}
                    onPress={() => {
                      set({ weekStart: w });
                      setSheet(null);
                    }}
                  />
                ))}
          </View>
        )}
      </BottomSheet>
    </OnboardingFrame>
  );
}
