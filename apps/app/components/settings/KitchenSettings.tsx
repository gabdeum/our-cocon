import { View } from 'react-native';
import { Card, SegmentedSettingRow, SettingRow } from '@cocon/ui';
import type { FamilySettings, FamilySettingsUpdate, StoreProfile, Tracker } from '@cocon/schemas';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { ShopExample } from './GrocerySettings';
import { SettingsFlow, SettingsGroup, SettingsPage } from './SettingsPage';

const s = strings.settings.kitchen;

export interface KitchenSettingsProps {
  settings: FamilySettings;
  onChange: (change: FamilySettingsUpdate) => Promise<'saved' | 'failed'>;
  onBack: () => void;
  tracker: Tracker;
  /** Offline: the settings show, but can't change (decision 11). */
  readOnly?: boolean;
}

/**
 * Menu › Kitchen & shopping (`/settings/kitchen`, spec 100 FR-006; OC-SettingsKitchen): where the
 * family shops (the Groceries tab's sheet has the same two, spec 021) and the family's cooking
 * defaults (spec 027). Saved at once for everyone; a failed save reverts and says so.
 */
export function KitchenSettings({ settings, onChange, onBack, tracker, readOnly }: KitchenSettingsProps) {
  const toast = useToast();
  const change = async (update: FamilySettingsUpdate) => {
    // A failed save reverts and is a warn toast (spec 053 FR-015).
    if ((await onChange(update)) === 'failed') toast.show({ text: s.saveFailed, tone: 'warn' });
  };
  return (
    <SettingsPage title={s.title} scope="family" onBack={onBack} tracker={tracker}>
      <SettingsFlow>
        <SettingsGroup title={s.shopping}>
          <Card className="gap-0 px-16 py-4">
            <SegmentedSettingRow<StoreProfile>
              label={s.whereYouShop}
              value={settings.store_profile}
              segments={[
                { key: 'us', label: s.us },
                { key: 'eu', label: s.europe },
              ]}
              onChange={(store_profile) => store_profile !== settings.store_profile && void change({ store_profile })}
              disabled={readOnly}
              last
            />
            <View className="-mt-4 pb-10">
              <ShopExample profile={settings.store_profile} />
            </View>
            <SettingRow label={s.roundLabel} hint={s.roundHint} value={settings.round_to_packs} onValueChange={(round_to_packs) => void change({ round_to_packs })} disabled={readOnly} last />
          </Card>
        </SettingsGroup>
        <SettingsGroup title={s.cookingDefaults} hint={s.defaultsHint}>
          <Card className="gap-0 px-16 py-4">
            <SettingRow label={s.kitchenScale} hint={s.kitchenScaleHint} value={settings.has_scale} onValueChange={(on) => void change({ has_scale: on })} disabled={readOnly} />
            <SettingRow label={s.thermometer} hint={s.thermometerHint} value={settings.has_thermometer} onValueChange={(on) => void change({ has_thermometer: on })} disabled={readOnly} />
            <SettingRow label={s.keepAwake} hint={s.keepAwakeHint} value={settings.keep_awake} onValueChange={(on) => void change({ keep_awake: on })} disabled={readOnly} last />
          </Card>
        </SettingsGroup>
      </SettingsFlow>
    </SettingsPage>
  );
}
