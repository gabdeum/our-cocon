import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Button, Icon, Link, ListGroup, ListRow, Text, type IconName } from '@cocon/ui';
import type { HelpTopic, Tracker } from '@cocon/schemas';
import { HELP_LINKS, reviewUrl } from '../../lib/help';
import { strings } from '../../strings';
import { SettingsFlow, SettingsGroup, SettingsPage } from '../settings/SettingsPage';

const h = strings.help;

/** FR-005: a founder household's row. `days` null while check-ins are paused (no date to give). */
export interface HelpFounders {
  days: number | null;
  /** The open check-in the member hasn't sent: "Answer now" opens it. */
  openInstanceId: string | null;
}

export interface HelpPageProps {
  /** Null: not a founder (or not known yet), the group is hidden (SC-004). */
  founders: HelpFounders | null;
  /** The app's App Store page: "Rate Our Cocon" is hidden without it (FR-006). */
  appStoreUrl?: string;
  /** "Our Cocon 1.4" in the footer. */
  version?: string;
  onWrite: (topic: HelpTopic) => void;
  onOpenUrl: (url: string) => void;
  onAnswer: (instanceId: string) => void;
  /** FR-007: copies the app details; the page then toasts "Copied". */
  onCopyDetails: () => void;
  onBack: () => void;
  tracker: Tracker;
}

const external = { kind: 'node', node: <Icon name="link" size={16} color="inkMuted" /> } as const;

/**
 * Menu › Help & feedback (`/settings/help`, spec 103; OC-MenuSettings › Help & feedback, OC-Help):
 * write to us, the founders' next check-in, the support pages, rating the app, then the version and
 * "Copy app details". No scope tag: it changes nothing.
 */
export function HelpPage({ founders, appStoreUrl, version, onWrite, onOpenUrl, onAnswer, onCopyDetails, onBack, tracker }: HelpPageProps) {
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    tracker.track('help_opened', {});
  }, [tracker]);

  const link = (key: keyof typeof HELP_LINKS | 'rate', url: string) => {
    tracker.track('help_link_opened', { link: key });
    onOpenUrl(url);
  };
  const writeRow = (topic: HelpTopic, icon: IconName, last = false) => (
    <ListRow
      title={h[topic]}
      sub={h[`${topic}Sub`]}
      leading={{ kind: 'icon', icon }}
      trailing={{ kind: 'chevron' }}
      onPress={() => onWrite(topic)}
      last={last}
    />
  );
  const quickRow = (key: keyof typeof HELP_LINKS, icon: IconName, last = false) => (
    <ListRow title={h[key]} sub={h[`${key}Sub`]} leading={{ kind: 'icon', icon }} trailing={external} onPress={() => link(key, HELP_LINKS[key])} last={last} />
  );

  return (
    <SettingsPage title={h.title} backLabel={h.back} onBack={onBack} lead={h.lead}>
      <SettingsFlow>
        <SettingsGroup title={h.write} hint={h.writeHint}>
          <ListGroup>
            {writeRow('problem', 'warning')}
            {writeRow('idea', 'sparkle')}
            {writeRow('question', 'chat', true)}
          </ListGroup>
        </SettingsGroup>

        {founders ? (
          <SettingsGroup title={h.founders} hint={h.foundersHint}>
            <ListGroup>
              <ListRow
                title={founders.days === null ? strings.plan.foundersTitle : h.nextCheckin(founders.days)}
                sub={h.checkinSub}
                leading={{ kind: 'icon', icon: 'sparkle' }}
                trailing={
                  founders.openInstanceId
                    ? { kind: 'node', node: <Button label={h.answerNow} variant="soft" size="sm" onPress={() => onAnswer(founders.openInstanceId as string)} /> }
                    : undefined
                }
                last
              />
            </ListGroup>
          </SettingsGroup>
        ) : null}

        <SettingsGroup title={h.quickHelp} hint={h.quickHint}>
          <ListGroup>
            {quickRow('connect', 'sparkle')}
            {quickRow('faq', 'list-bullet')}
            {quickRow('data', 'lock', true)}
          </ListGroup>
        </SettingsGroup>

        {appStoreUrl ? (
          <SettingsGroup hint={h.rateHint}>
            <ListGroup>
              <ListRow title={h.rate} sub={h.rateSub} leading={{ kind: 'icon', icon: 'gift' }} trailing={external} onPress={() => link('rate', reviewUrl(appStoreUrl))} last />
            </ListGroup>
          </SettingsGroup>
        ) : null}
      </SettingsFlow>

      <View className="flex-row flex-wrap items-center justify-center gap-6">
        {version ? (
          <>
            <Text size={13} weight="700" color="ink-muted">
              {strings.menu.version(version)}
            </Text>
            <Text size={13} weight="700" color="ink-muted" aria-hidden>
              ·
            </Text>
          </>
        ) : null}
        <Link label={h.copyDetails} size={13} onPress={onCopyDetails} />
      </View>
      {/* Spec 109 FR-011: the film database's credit, quieter than our own mark. */}
      <View className="items-center gap-4" role="group" aria-label={h.about}>
        <Text size={13} weight="900" color="ink-muted" uppercase role="heading" aria-level={2}>
          {h.about}
        </Text>
        <Text size={12} weight="900" color="ink-muted">
          {h.tmdbLogo}
        </Text>
        <Text size={12} weight="600" color="ink-muted" align="center">
          {h.tmdbCredit}
        </Text>
        <Text size={12} weight="900" color="ink-muted">
          {h.traktLogo}
        </Text>
        <Text size={12} weight="600" color="ink-muted" align="center">
          {h.traktCredit}
        </Text>
      </View>
    </SettingsPage>
  );
}
