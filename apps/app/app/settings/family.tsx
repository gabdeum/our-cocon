import { router, type Href } from 'expo-router';
import { FamilyPage } from '../../components/settings/FamilySettings';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';

/** /settings/family (spec 100 FR-004, OC-SettingsFamilyV2): the family name and its members, pushed from the Menu. */
export default function FamilyRoute() {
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
