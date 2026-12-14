import { View } from 'react-native';
import { RadioCard, Text } from '@cocon/ui';
import { AppLanguage, LanguageSetting } from '@cocon/schemas';
import { strings } from '../../strings';
import { SettingsPage } from './SettingsPage';

const s = strings.settings.language;

export interface LanguageSettingsProps {
  setting: LanguageSetting;
  /** The device's own language, named in "Automatic (…)". */
  deviceLanguage: AppLanguage;
  onChoose: (setting: LanguageSetting) => void;
  onBack: () => void;
}

/**
 * Spec 076 FR-006: the language choices. Automatic, then each language in its own words, with the
 * two hints. Applies at once. Menu › Language shows it as a page; onboarding's Settings step (spec
 * 085) and Welcome (spec 084) in a sheet.
 */
export function LanguageChoices({ setting, deviceLanguage, onChoose }: Omit<LanguageSettingsProps, 'onBack'>) {
  return (
    <>
      <View role="radiogroup" aria-label={s.title} className="gap-8">
        <RadioCard label={s.automatic(s.names[deviceLanguage])} selected={setting === 'automatic'} onPress={() => onChoose('automatic')} />
        {AppLanguage.options.map((language) => (
          <RadioCard key={language} label={s.names[language]} selected={setting === language} onPress={() => onChoose(language)} />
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
    // Spec 100: just for you, in the settings column.
    <SettingsPage title={s.title} scope="you" backLabel={s.back} onBack={onBack} lead={s.lead}>
      <LanguageChoices {...choices} />
    </SettingsPage>
  );
}
