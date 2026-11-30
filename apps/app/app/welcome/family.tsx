import { Redirect } from 'expo-router';

/** /welcome/family: setting up a family is onboarding now (spec 084); old links land there. */
export default function FamilyRoute() {
  return <Redirect href="/onboarding" />;
}
