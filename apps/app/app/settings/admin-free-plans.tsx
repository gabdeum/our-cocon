import { Redirect, router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, todayIn } from '@cocon/calendar';
import { adminFindFamily, adminFreePlans, adminSetFreePlan, isAppAdmin } from '@cocon/data';
import { AdminFreePlans } from '../../components/settings/AdminFreePlans';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { firstOfMonth, weekdayLetters } from '../../lib/calendar-month';
import { dateGridMonth, shiftMonth } from '../../lib/event-form';
import { PLAN_KEY } from '../../lib/plan';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/**
 * /settings/admin-free-plans (spec 095 FR-019): app admins only. Anyone else goes back to the Menu
 * (the database refuses them anyway: SC-006).
 */
function AdminFreePlansRouteContent() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const { weekStartsOn } = useCalendarDisplay().prefs;
  // The admin's own day: the plan's last day is a date, its end that day's evening on this device.
  const today = todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const userId = state.status === 'ready' ? state.userId : '';
  const admin = useQuery({ queryKey: ['app_admins', userId], queryFn: () => isAppAdmin(client), enabled: userId !== '', staleTime: Infinity });
  const plans = useQuery({ queryKey: ['free_plans'], queryFn: () => adminFreePlans(client), enabled: admin.data === true, staleTime: 0 });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/menu' as Href));

  if (state.status !== 'ready') return null;
  if (admin.data === false || admin.isError) return <Redirect href={'/menu' as Href} />;
  return (
    <AdminFreePlans
      plans={plans.data ?? null}
      loadFailed={plans.isError}
      onFind={(email) => adminFindFamily(client, email)}
      onSet={async (familyId, until) => {
        try {
          await adminSetFreePlan(client, familyId, until);
          await queryClient.invalidateQueries({ queryKey: ['free_plans'] });
          // The admin's own family may be the one.
          await queryClient.invalidateQueries({ queryKey: PLAN_KEY });
          return true;
        } catch {
          return false;
        }
      }}
      month={(first) => dateGridMonth(first, today, weekStartsOn, addDays(today, 1))}
      weekdays={weekdayLetters(weekStartsOn)}
      thisMonth={firstOfMonth(today)}
      shiftMonth={shiftMonth}
      tracker={tracker}
      onBack={back}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function AdminFreePlansRoute() {
  return (
    <SettingsShell page="admin_free_plans">
      <AdminFreePlansRouteContent />
    </SettingsShell>
  );
}
