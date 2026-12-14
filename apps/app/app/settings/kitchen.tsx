import { router, type Href } from 'expo-router';
import { KitchenSettings } from '../../components/settings/KitchenSettings';
import { useFamilySettings } from '../../lib/family-settings';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/kitchen (spec 100 FR-006, OC-SettingsKitchen): where the family shops and its cooking defaults. */
function KitchenSettingsRouteContent() {
  const { tracker } = useSession();
  const online = useOnline();
  const { settings, change } = useFamilySettings();
  return (
    <KitchenSettings
      settings={settings}
      onChange={change}
      tracker={tracker}
      readOnly={!online}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu' as Href))}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function KitchenSettingsRoute() {
  return (
    <SettingsShell page="kitchen">
      <KitchenSettingsRouteContent />
    </SettingsShell>
  );
}
