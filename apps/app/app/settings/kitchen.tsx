import { router, type Href } from 'expo-router';
import { KitchenSettings } from '../../components/settings/KitchenSettings';
import { useFamilySettings } from '../../lib/family-settings';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';

/** /settings/kitchen (spec 100 FR-006, OC-SettingsKitchen): where the family shops and its cooking defaults. */
export default function KitchenSettingsRoute() {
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
