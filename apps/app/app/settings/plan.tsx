import { router, type Href } from 'expo-router';
import { PlanRoute } from '../../components/plan/PlanRoute';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/plan (spec 102): the plan and the subscription, pushed from the Menu or a plan banner; beside the Menu pane from 960. */
export default function PlanSettingsRoute() {
  return (
    <SettingsShell page="plan">
      <PlanRoute surface="plan_page" onClose={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))} />
    </SettingsShell>
  );
}
