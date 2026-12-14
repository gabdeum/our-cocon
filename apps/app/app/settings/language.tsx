import { router } from 'expo-router';
import { LanguageSettings } from '../../components/settings/LanguageSettings';
import { useLanguage } from '../../lib/language';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/language (spec 076): the language the app is in, pushed from the Menu. */
function LanguageSettingsRouteContent() {
  const { setting, deviceLanguage, choose } = useLanguage();
  return (
    <LanguageSettings
      setting={setting}
      deviceLanguage={deviceLanguage}
      onChoose={choose}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu'))}
    />
  );
}

/** Spec 101: pushed from Language & display: in the panel, with its back link to that page. */
export default function LanguageSettingsRoute() {
  return (
    <SettingsShell page="display" sub>
      <LanguageSettingsRouteContent />
    </SettingsShell>
  );
}
