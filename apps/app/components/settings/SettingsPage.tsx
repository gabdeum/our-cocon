import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react';
import { View } from 'react-native';
import type { Tracker } from '@cocon/schemas';
import { Lead, Overline, PushedScreen, ScopeTag, splitColumns, Text, theme, type Scope } from '@cocon/ui';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { useSettingsFrame } from './settings-frame';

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
  /** Plan (spec 102): beside the Menu pane, a 760 column for its cards side by side. */
  wide?: boolean;
  children: ReactNode;
}

/**
 * A settings page (spec 100): the top bar, the scope tag under it, then the page. From 600 the
 * content is one column, at most 600 wide, centred (FR-014).
 *
 * Beside the Menu pane from 960 (spec 101, OC-MenuSplit): no bar and no back link (the pane is the
 * way out), the title 28/900 over the scope tag and lead, 36 from the panel's top and 32 from its
 * sides. A page pushed from another keeps its bar and back link. In a panel 880+ wide the content
 * column drops its 600 cap, for the page's `SettingsFlow` (FR-006). Plan's (`wide`) is 760 there,
 * for its cards side by side (spec 102).
 */
export function SettingsPage({ title, scope, backLabel = strings.settings.back, onBack, lead, tracker, wide = false, children }: SettingsPageProps) {
  const frame = useSettingsFrame();
  const inline = frame.split && !frame.sub;
  const titleLabel = scope ? scopedTitle(title, scope) : undefined;
  const header = (
    <>
      {scope ? <ScopeTag scope={scope} label={scope === 'you' ? sc.you : sc.family} /> : null}
      {lead ? <Lead>{lead}</Lead> : null}
    </>
  );
  if (inline) {
    return (
      <PushedScreen>
        <View className="w-full gap-20 self-center px-8 pt-24" style={{ maxWidth: wide ? theme.layout.plan : frame.columns === 2 ? undefined : theme.layout.settings }}>
          <View className="gap-8">
            <Text size={28} weight="900" role="heading" aria-level={1} aria-label={titleLabel}>
              {title}
            </Text>
            {header}
          </View>
          {tracker ? <OfflineBanner screen="settings" tracker={tracker} /> : null}
          {children}
        </View>
      </PushedScreen>
    );
  }
  return (
    <PushedScreen className="gap-18" topBar={{ back: { label: backLabel, onPress: onBack }, title, titleLabel }}>
      <View className="w-full gap-18 self-center" style={{ maxWidth: frame.columns === 2 ? undefined : theme.layout.settings }}>
        {header}
        {tracker ? <OfflineBanner screen="settings" tracker={tracker} /> : null}
        {children}
      </View>
    </PushedScreen>
  );
}

/** Fragments opened up, so `<>…</>` and a group behind a condition each count as their groups. */
function flatten(children: ReactNode): ReactNode[] {
  return Children.toArray(children).flatMap((child) =>
    isValidElement(child) && child.type === Fragment ? flatten((child as ReactElement<{ children?: ReactNode }>).props.children) : [child],
  );
}

/**
 * A page's groups (spec 101 FR-006): one column, 18 apart; in a panel 880+ wide beside the Menu
 * pane, 2 columns, filled top to bottom then the next one, 20 apart. Sheets and dialogs stay
 * outside it.
 */
export function SettingsFlow({ children }: { children: ReactNode }) {
  const { columns } = useSettingsFrame();
  if (columns === 1) return <>{children}</>;
  return (
    <View testID="settings-columns" className="flex-row items-start gap-20">
      {splitColumns(flatten(children), 2).map((column, i) => (
        <View key={i} className="min-w-0 flex-1 basis-0 gap-18">
          {column}
        </View>
      ))}
    </View>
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
