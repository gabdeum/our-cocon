import { HelpRoute } from '../../../components/help/HelpRoute';
import { SettingsShell } from '../../../components/settings/SettingsShell';

/** /settings/help (spec 103): Help & feedback, pushed from the Menu; beside the Menu pane from 960. */
export default function HelpSettingsRoute() {
  return (
    <SettingsShell page="help">
      <HelpRoute />
    </SettingsShell>
  );
}
