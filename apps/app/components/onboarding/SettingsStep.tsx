import { useEffect } from 'react';
import { Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { detectDefaults, trackChanges } from '../../lib/device-defaults';
import { useFamilySettings } from '../../lib/family-settings';
import { useLanguage } from '../../lib/language';
import { firstName, nextStep } from '../../lib/onboarding';
import { strings } from '../../strings';
import { DeviceSettings, type SettingsChoice } from './DeviceSettings';
import { useOnboardingFlow } from './useOnboardingFlow';
import { settingsDraft, useOnboardingStep } from './useOnboardingStep';


/** /onboarding/settings and /onboarding/join-settings (spec 085). */
export function SettingsStep({ step }: { step: 'settings' | 'join-settings' }) {
  const { session, kind, position, back } = useOnboardingFlow();
  const { state, api, tracker, refresh } = session;
  const queryClient = useQueryClient();
  const complete = useOnboardingStep(tracker, kind, step);
  const { setting, language, deviceLanguage, choose } = useLanguage();
  const { settings: family } = useFamilySettings();

  const found = (settingsDraft.found ??= detectDefaults());
  useEffect(() => {
    if (settingsDraft.sent) return;
    settingsDraft.sent = true;
    tracker.track('onboarding_defaults_detected', {
      language: found.language,
      time_format: found.timeFormat,
      units: found.units,
      week_start: found.weekStart,
      store_profile: found.storeProfile,
      platform: Platform.OS === 'ios' ? 'ios' : 'web',
    });
  }, [tracker, found]);

  if (state.status !== 'ready') return null;
  const owner = state.members.find((m) => m.role === 'owner');
  const join = kind === 'join';

  async function submit(choice: SettingsChoice): Promise<boolean> {
    const saved = await api.saveOnboardingSettings({
      timeFormat: choice.timeFormat,
      weekStart: choice.weekStart,
      units: choice.units,
      ...(join ? {} : { storeProfile: choice.storeProfile }),
    });
    if (!saved.ok) return false;
    complete(false);
    trackChanges(tracker, found, join ? { ...choice, storeProfile: found.storeProfile } : choice, setting === 'automatic' ? found.language : setting);
    // The keys start with the table's name (lib/sync.tsx), so these reload every screen that reads them.
    for (const table of ['member_calendar_settings', 'member_recipe_settings', 'family_settings']) await queryClient.invalidateQueries({ queryKey: [table] });
    settingsDraft.choice = null;
    await refresh();
    router.push(`/onboarding/${nextStep(kind, step)}` as Href);
    return true;
  }

  return (
    <DeviceSettings
      kind={kind}
      position={position(step)}
      initial={settingsDraft.choice ?? { timeFormat: found.timeFormat, units: found.units, weekStart: found.weekStart, storeProfile: found.storeProfile }}
      fromPhone={Object.values(found.detected).some(Boolean)}
      languageName={strings.settings.language.names[language]}
      language={{ setting, deviceLanguage, onChoose: choose }}
      shared={join ? { familyName: state.family.name, storeProfile: family.store_profile, ownerName: firstName(owner?.display_name ?? '') } : undefined}
      onChange={(choice) => {
        settingsDraft.choice = choice;
      }}
      onBack={() => back(join ? '/onboarding/about-you' : '/onboarding/name-cocon')}
      onSubmit={submit}
    />
  );
}
