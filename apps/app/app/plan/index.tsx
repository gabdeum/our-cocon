import { router, type Href } from 'expo-router';
import { PlanRoute } from '../../components/plan/PlanRoute';

/** /plan (spec 102 FR-005): the Plan page as a sheet, opened by a write refused because the family is read-only. */
export default function PlanSheetRoute() {
  return <PlanRoute surface="plan_sheet" onClose={() => (router.canGoBack() ? router.back() : router.replace('/' as Href))} />;
}
