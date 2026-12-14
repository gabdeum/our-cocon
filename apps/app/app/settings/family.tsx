import { router, type Href } from 'expo-router';
import { FamilyPage } from '../../components/settings/FamilySettings';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/family (spec 100 FR-004, OC-SettingsFamilyV2): the family name and its members, pushed from the Menu. */
function FamilyRouteContent() {
  const { state, api, tracker, refresh } = useSession();
  const online = useOnline();
  if (state.status !== 'ready') return null;
  return (
    <FamilyPage
      me={state.me}
      family={state.family}
      members={state.members}
      api={api}
      tracker={tracker}
      onChanged={refresh}
      readOnly={!online}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function FamilyRoute() {
  return (
    <SettingsShell page="family">
      <FamilyRouteContent />
    </SettingsShell>
  );
}
