import { View } from 'react-native';
import { Lead, PushedScreen, RadioCard, Text } from '@cocon/ui';
import { AppLanguage, LanguageSetting } from '@cocon/schemas';
import { strings } from '../../strings';

const s = strings.settings.language;

export interface LanguageSettingsProps {
  setting: LanguageSetting;
  /** The device's own language, named in "Automatic (…)". */
  deviceLanguage: AppLanguage;
  onChoose: (setting: LanguageSetting) => void;
  onBack: () => void;
}

/** Automatic (naming the device's language), then each language in its own words; the current one picked. */
export function languageOptions(setting: LanguageSetting, deviceLanguage: AppLanguage): { key: LanguageSetting; label: string; selected: boolean }[] {
  return (['automatic', ...AppLanguage.options] as const).map((key) => ({
    key,
    label: key === 'automatic' ? s.automatic(s.names[deviceLanguage]) : s.names[key],
    selected: setting === key,
  }));
}

/**
 * Spec 076 FR-006: the language choices. Automatic, then each language in its own words, with the
 * two hints. Applies at once. Menu › Language shows it as a page; onboarding's Settings step (spec
 * 085) in a sheet.
 */
export function LanguageChoices({ setting, deviceLanguage, onChoose }: Omit<LanguageSettingsProps, 'onBack'>) {
  return (
    <>
      <View role="radiogroup" aria-label={s.title} className="gap-8">
        {languageOptions(setting, deviceLanguage).map((o) => (
          <RadioCard key={o.key} label={o.label} selected={o.selected} onPress={() => onChoose(o.key)} />
        ))}
      </View>
      <View className="gap-4">
        <Text size={13} weight="600" color="ink-muted">
          {s.automaticHint}
        </Text>
        <Text size={13} weight="600" color="ink-muted">
          {s.typedContent}
        </Text>
      </View>
    </>
  );
}

/** Spec 076 FR-006: Menu › Language (not drawn). */
export function LanguageSettings({ onBack, ...choices }: LanguageSettingsProps) {
  return (
    <PushedScreen className="gap-18" topBar={{ back: { label: s.back, onPress: onBack }, title: s.title }}>
      <Lead>{s.lead}</Lead>
      <LanguageChoices {...choices} />
    </PushedScreen>
  );
}
