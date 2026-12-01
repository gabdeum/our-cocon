import { useMemo } from 'react';
import { Stack, router, usePathname, type Href } from 'expo-router';
import { OnboardingNav, OnboardingPanel } from '../../components/onboarding/OnboardingFrame';
import { useLanguage } from '../../lib/language';
import { CREATE_STEPS, JOIN_STEPS } from '../../lib/onboarding';
import { useSession } from '../../lib/session';
import { strings } from '../../strings';

/**
 * /onboarding/* (spec 084): first run, one pushed screen per step, no header or tab bar. The step
 * bar opens a step already reached: back down the stack when it's there, else in place of this one.
 * A joiner can't go back to the code step: they're in the family already. From 960 wide, the step
 * panel names the family being joined and has the language button (spec 089).
 */
export default function OnboardingLayout() {
  const { state } = useSession();
  const pathname = usePathname();
  const { setting, language, deviceLanguage, choose } = useLanguage();
  const join = state.status === 'ready' && state.me.role !== 'owner';
  const familyName = state.status === 'ready' ? state.family.name : null;
  // The code step comes before the joiner is in the family: its route says the path.
  const joinPath = join || pathname === '/onboarding/join';
  const nav = useMemo(() => {
    const steps = join ? JOIN_STEPS : CREATE_STEPS;
    return { first: join ? 1 : 0, go: (i: number) => router.dismissTo(`/onboarding/${steps[i]}` as Href) };
  }, [join]);
  const panel = useMemo(
    () => ({ join: joinPath, familyName, languageName: strings.settings.language.names[language], language: { setting, deviceLanguage, onChoose: choose } }),
    [joinPath, familyName, language, setting, deviceLanguage, choose],
  );
  return (
    <OnboardingNav.Provider value={nav}>
      <OnboardingPanel.Provider value={panel}>
        <Stack screenOptions={{ headerShown: false, animation: 'default', contentStyle: { backgroundColor: 'transparent' } }} />
      </OnboardingPanel.Provider>
    </OnboardingNav.Provider>
  );
}
