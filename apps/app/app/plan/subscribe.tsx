import { Redirect, useLocalSearchParams, type Href } from 'expo-router';

/** /plan/subscribe (spec 095's paywall): now the Plan page (spec 102 FR-005). Old links and emails land there. */
export default function SubscribeRedirect() {
  const { source } = useLocalSearchParams<{ source?: string }>();
  return <Redirect href={(source ? `/settings/plan?source=${encodeURIComponent(source)}` : '/settings/plan') as Href} />;
}
