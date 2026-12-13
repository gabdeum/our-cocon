import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import type { Tracker } from '@cocon/schemas';
import { Button, LinkField, SegmentedControl, Text } from '@cocon/ui';
import { defaultProvider, feedUrl, GOOGLE_ADD_BY_URL, OUTLOOK_ADD_CALENDAR, webcalUrl, type CalendarProvider } from '../../lib/calendar-feed';
import { useToast } from '../../lib/toast';
import { COPIED_MS } from '../recipes/ShareSheet';
import { strings } from '../../strings';

const c = strings.connectedCalendars;
const PROVIDERS: CalendarProvider[] = ['google', 'outlook', 'apple', 'other'];

export interface LinkActions {
  /** The feed's host (lib/calendar-feed.ts `feedBaseUrl`), from the route. */
  feedBase: string;
  copy: (text: string) => Promise<unknown>;
  openUrl: (url: string) => Promise<unknown>;
  tracker: Tracker;
  /** Where the link was copied from (`outgoing_calendar_link_copied`). */
  screen: 'list' | 'create' | 'manage';
}

/** Copies a calendar's link with "Link copied", or says to press and hold it (099 Warnings). */
export function useCopyLink({ copy, tracker, screen, feedBase }: Pick<LinkActions, 'copy' | 'tracker' | 'screen' | 'feedBase'>) {
  const toast = useToast();
  return async (token: string, provider: CalendarProvider): Promise<boolean> => {
    try {
      await copy(feedUrl(token, feedBase));
      tracker.track('outgoing_calendar_link_copied', { provider, screen });
      toast.show({ text: c.linkCopied });
      return true;
    } catch {
      toast.show({ text: c.copyFailed, tone: 'warn' });
      return false;
    }
  };
}

/**
 * "Add it to your calendar" (099 FR-006, FR-009): a tab per calendar app, Apple first on an iPhone
 * and Google elsewhere, each with its steps, and the refresh note under every tab.
 */
export function AddToCalendarTabs({ token, ...actions }: { token: string } & LinkActions) {
  const [provider, setProvider] = useState<CalendarProvider>(() => defaultProvider());
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const toast = useToast();
  const copyLink = useCopyLink(actions);

  const copy = async () => {
    if (!(await copyLink(token, provider))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), COPIED_MS);
  };
  const open = (url: string) => actions.openUrl(url).catch(() => toast.show({ text: c.openFailed, tone: 'warn' }));
  const link = <LinkField value={feedUrl(token, actions.feedBase)} label={c.linkLabel} actionLabel={copied ? c.copied : c.copyLink} onAction={() => void copy()} />;

  return (
    <View className="gap-14">
      <SegmentedControl<CalendarProvider> label={c.providersLabel} segments={PROVIDERS.map((key) => ({ key, label: c.providers[key] }))} value={provider} onChange={setProvider} />
      {provider === 'google' ? (
        <Steps
          steps={[
            { text: c.copyStep, action: link },
            { text: c.googleOpenStep, action: <Button label={c.googleOpen} variant="outline" block onPress={() => void open(GOOGLE_ADD_BY_URL)} /> },
            { text: c.googlePaste },
          ]}
        />
      ) : provider === 'outlook' ? (
        <Steps
          steps={[
            { text: c.copyStep, action: link },
            { text: c.outlookOpenStep, action: <Button label={c.outlookOpen} variant="outline" block onPress={() => void open(OUTLOOK_ADD_CALENDAR)} /> },
            { text: c.outlookPaste },
          ]}
        />
      ) : provider === 'apple' ? (
        <View className="gap-8">
          <Button
            label={c.appleAdd}
            icon="calendar"
            block
            onPress={() => {
              actions.tracker.track('outgoing_calendar_link_copied', { provider: 'apple', screen: actions.screen });
              void open(webcalUrl(token, actions.feedBase));
            }}
          />
          <Text size={15} weight="600" color="ink-muted">
            {c.appleHint}
          </Text>
        </View>
      ) : (
        <View className="gap-8">
          {link}
          <Text size={15} weight="600" color="ink-muted">
            {c.otherTabHint}
          </Text>
        </View>
      )}
      <Text size={14} weight="600" color="ink-muted">
        {c.refreshNote}
      </Text>
    </View>
  );
}

function Steps({ steps }: { steps: { text: string; action?: ReactNode }[] }) {
  return (
    <View role="list" className="gap-14">
      {steps.map((s, i) => (
        <View key={s.text} role="listitem" className="gap-8">
          <Text size={16} weight="800">
            {`${i + 1}. ${s.text}`}
          </Text>
          {s.action}
        </View>
      ))}
    </View>
  );
}
