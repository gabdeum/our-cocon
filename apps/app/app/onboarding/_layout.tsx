import { Stack } from 'expo-router';

/** /onboarding/* (spec 084): first run, one pushed screen per step, no header or tab bar. */
export default function OnboardingLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: 'default', contentStyle: { backgroundColor: 'transparent' } }} />;
}
