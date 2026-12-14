import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { Tracker } from '@cocon/schemas';
import { Lead, Overline, PushedScreen, ScopeTag, Text, theme, type Scope } from '@cocon/ui';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';

const sc = strings.settings.scope;

/** What screen readers hear for a settings page's title: "Notifications, just for you" (spec 100 FR-002). */
export const scopedTitle = (title: string, scope: Scope) => (scope === 'you' ? sc.youTitle(title) : sc.familyTitle(title));

export interface SettingsPageProps {
  title: string;
  /** Who the page changes; none on Help & feedback (design/ui/OC-MenuSettings.md). */
  scope?: Scope;
  /** "Back to Menu" unless the page is pushed from another one. */
  backLabel?: string;
  onBack: () => void;
  lead?: string;
  /** The offline banner (spec 004): pages that change something. */
  tracker?: Tracker;
  children: ReactNode;
}

/**
 * A settings page (spec 100): the top bar, the scope tag under it, then the page. From 600 the
 * content is one column, at most 600 wide, centred (FR-014).
 */
export function SettingsPage({ title, scope, backLabel = strings.settings.back, onBack, lead, tracker, children }: SettingsPageProps) {
  return (
    <PushedScreen className="gap-18" topBar={{ back: { label: backLabel, onPress: onBack }, title, titleLabel: scope ? scopedTitle(title, scope) : undefined }}>
      <View className="w-full gap-18 self-center" style={{ maxWidth: theme.layout.settings }}>
        {scope ? <ScopeTag scope={scope} label={scope === 'you' ? sc.you : sc.family} /> : null}
        {lead ? <Lead>{lead}</Lead> : null}
        {tracker ? <OfflineBanner screen="settings" tracker={tracker} /> : null}
        {children}
      </View>
    </PushedScreen>
  );
}

/**
 * One group of a settings page (OC-MenuSettings: heading 13/900 uppercase, the card, a hint under
 * it). A region named by its heading, so screen readers can jump between groups.
 */
export function SettingsGroup({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  return (
    <View role={title ? 'region' : undefined} aria-label={title} className="gap-8">
      {title ? <Overline className="px-4">{title}</Overline> : null}
      {children}
      {hint ? (
        <Text size={13} weight="600" color="ink-muted" className="px-4">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
