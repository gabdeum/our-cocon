import { useMemo } from 'react';
import { Stack, router, type Href } from 'expo-router';
import { OnboardingNav } from '../../components/onboarding/OnboardingFrame';
import { CREATE_STEPS, JOIN_STEPS } from '../../lib/onboarding';
import { useSession } from '../../lib/session';

/**
 * /onboarding/* (spec 084): first run, one pushed screen per step, no header or tab bar. The step
 * bar opens a step already reached: back down the stack when it's there, else in place of this one.
 * A joiner can't go back to the code step: they're in the family already.
 */
export default function OnboardingLayout() {
  const { state } = useSession();
  const join = state.status === 'ready' && state.me.role !== 'owner';
  const nav = useMemo(() => {
    const steps = join ? JOIN_STEPS : CREATE_STEPS;
    return { first: join ? 1 : 0, go: (i: number) => router.dismissTo(`/onboarding/${steps[i]}` as Href) };
  }, [join]);
  return (
    <OnboardingNav.Provider value={nav}>
      <Stack screenOptions={{ headerShown: false, animation: 'default', contentStyle: { backgroundColor: 'transparent' } }} />
    </OnboardingNav.Provider>
  );
}
