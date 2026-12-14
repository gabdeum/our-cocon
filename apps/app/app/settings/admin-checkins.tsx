import { Redirect, router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { isAppAdmin, loadOverride, NotAFounderError, resetCheckins, saveOverride, sendCheckinNow } from '@cocon/data';
import { AdminCheckins } from '../../components/settings/AdminCheckins';
import { useLanguage } from '../../lib/language';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/**
 * /settings/admin-checkins (spec 083 FR-008, OC-AdminCheckins): app admins only. Anyone else goes
 * back to the Menu (the database refuses them anyway: SC-005).
 */
function AdminCheckinsRouteContent() {
  const { state, client, tracker } = useSession();
  const { language } = useLanguage();
  const queryClient = useQueryClient();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const userId = state.status === 'ready' ? state.userId : '';
  const admin = useQuery({ queryKey: ['app_admins', userId], queryFn: () => isAppAdmin(client), enabled: userId !== '', staleTime: Infinity });
  const override = useQuery({ queryKey: ['survey_overrides', familyId], queryFn: () => loadOverride(client, familyId), enabled: admin.data === true, staleTime: 0, gcTime: 0 });
  const back = () => (router.canGoBack() ? router.back() : router.replace('/menu' as Href));

  if (state.status !== 'ready') return null;
  if (admin.data === false || admin.isError) return <Redirect href={'/menu' as Href} />;
  if (!override.data) return null;
  const refreshReminders = () => void queryClient.invalidateQueries({ queryKey: ['reminders', familyId] });
  return (
    <AdminCheckins
      override={override.data}
      onChange={async (next) => {
        try {
          await saveOverride(client, familyId, next);
          return true;
        } catch {
          return false;
        }
      }}
      onSendNow={async () => {
        try {
          await sendCheckinNow(client);
          // The notifier makes it within a minute; Home's reminders pick it up live.
          refreshReminders();
          return 'sent';
        } catch (e) {
          return e instanceof NotAFounderError ? 'not_founder' : 'failed';
        }
      }}
      onReset={async () => {
        try {
          await resetCheckins(client);
          refreshReminders();
          return true;
        } catch {
          return false;
        }
      }}
      onPreview={(key) => router.push(`/checkin/preview?preview=${encodeURIComponent(key)}` as Href)}
      language={language}
      tracker={tracker}
      onBack={back}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function AdminCheckinsRoute() {
  return (
    <SettingsShell page="admin">
      <AdminCheckinsRouteContent />
    </SettingsShell>
  );
}
