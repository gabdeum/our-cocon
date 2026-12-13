import { View } from 'react-native';
import type { OutgoingCalendar, Tracker } from '@cocon/schemas';
import { Button, Card, IconTile, Lead, Link, ListGroup, ListRow, PushedScreen, Text } from '@cocon/ui';
import { whoNames } from '../../lib/calendar-feed';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { useCopyLink } from './AddToCalendarTabs';

const c = strings.connectedCalendars;

export interface ConnectedCalendarsProps {
  /** Null while loading; an error once loading failed. */
  calendars: OutgoingCalendar[] | null | Error;
  members: readonly { id: string; display_name: string }[];
  myMemberId: string;
  onNew: () => void;
  onOpen: (id: string) => void;
  onRetry: () => void;
  onBack: () => void;
  copy: (text: string) => Promise<unknown>;
  feedBase: string;
  tracker: Tracker;
  readOnly?: boolean;
}

/**
 * Menu › Connected calendars (099 FR-002, design/ui/connected-calendars-ui.md): the member's
 * outgoing calendars, each with who it includes and "Copy link", and "New calendar". Self-contained
 * so the Menu redesign can move it (FR-001).
 */
export function ConnectedCalendars(p: ConnectedCalendarsProps) {
  const copyLink = useCopyLink({ copy: p.copy, tracker: p.tracker, screen: 'list', feedBase: p.feedBase });
  const list = Array.isArray(p.calendars) ? p.calendars : null;
  const newButton = <Button label={c.newCalendar} icon="plus" block disabled={p.readOnly} onPress={p.onNew} />;

  let body;
  if (p.calendars instanceof Error) {
    body = (
      <View className="gap-12">
        <Text color="ink-muted">{c.loadFailed}</Text>
        <Button label={c.retry} variant="outline" onPress={p.onRetry} />
      </View>
    );
  } else if (!list) {
    body = <View role="progressbar" aria-label={c.title} className="h-control-md rounded-md bg-surface-soft" />;
  } else if (list.length === 0) {
    body = (
      <Card className="items-center gap-12 px-20 py-24">
        <IconTile icon="calendar" size="lg" round />
        <Text size={18} weight="900" role="heading" aria-level={2} className="text-center">
          {c.emptyTitle}
        </Text>
        <Text color="ink-muted" className="text-center">
          {c.emptyBody}
        </Text>
        {newButton}
      </Card>
    );
  } else {
    body = (
      <>
        <ListGroup>
          {list.map((cal, i) => (
            <ListRow
              key={cal.id}
              title={cal.name}
              sub={c.whoShort(whoNames(cal, p.members, p.myMemberId, c))}
              onPress={() => p.onOpen(cal.id)}
              trailing={{ kind: 'node', node: <Link label={c.copyLink} accessibilityLabel={`${c.copyLink}: ${cal.name}`} onPress={() => void copyLink(cal.token, 'other')} /> }}
              last={i === list.length - 1}
            />
          ))}
        </ListGroup>
        {newButton}
      </>
    );
  }

  return (
    <PushedScreen className="gap-18" topBar={{ back: { label: c.back, onPress: p.onBack }, title: c.title }}>
      <Lead>{c.intro}</Lead>
      <OfflineBanner screen="settings" tracker={p.tracker} />
      {body}
    </PushedScreen>
  );
}
