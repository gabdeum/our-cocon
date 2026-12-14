import type { ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import type { AvatarColor, IconName } from '@cocon/ui';
import { PRIVACY_URL, TERMS_URL, type Tracker } from '@cocon/schemas';
import { AppGrid, Avatar, Icon, ListGroup, ListRow, Overline, TabHeader, TabScreen, Text, theme } from '@cocon/ui';
import { APPS, SETTINGS_PAGES, type AppKey, type SettingsPage } from '../../lib/apps';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { SettingsGroup } from '../settings/SettingsPage';

const m = strings.menu;

/** Who a row's change affects (spec 100 FR-001), for `menu_row_opened`. */
const SCOPES: Record<SettingsPage, 'you' | 'family' | 'other'> = {
  account: 'you',
  notifications: 'you',
  display: 'you',
  ai: 'you',
  calendars: 'you',
  family: 'family',
  times: 'family',
  kitchen: 'family',
  plan: 'family',
  help: 'other',
  deleted: 'other',
  admin: 'other',
  admin_free_plans: 'other',
};

export interface MenuScreenProps {
  /** Each tile's live detail ("3 today"); none while it loads. */
  details: Partial<Record<AppKey, string>>;
  /** The profile card: the member's name, initial and color. */
  me: { name: string; initial: string; color: AvatarColor };
  /** "Only changes the app for you. Eva and James keep their own.": the other members with the app. */
  othersWithApp: readonly string[];
  familyName: string;
  memberNames: readonly string[];
  /** Row details, undefined while loading. */
  connected?: number;
  calendars?: number;
  deleted?: number;
  /** Notifications are off for the app in iPhone Settings: the row's detail reads "Off" (spec 046). */
  notificationsOff?: boolean;
  /** Spec 100 FR-010: "· quiet at night" while "Pause at night" is on. */
  quietAtNight?: boolean;
  /** "English · metric · Paris time". */
  displayDetail?: string;
  /** "Europe stores · scale · screen on". */
  kitchenDetail?: string;
  /** Spec 095 FR-011: the Plan row's detail ("Free until January 3"), warn once the free period ended. */
  planDetail?: { text: string; tone?: 'warn' };
  /** Spec 083 FR-008: the app admin gets the Admin group; nobody else sees it. */
  admin?: boolean;
  /** "Our Cocon 1.4" in the footer. */
  version?: string;
  tracker: Tracker;
  /** A tile switches tabs (or opens Timers or To-dos); a row pushes its settings page. */
  onNavigate: (href: string) => void;
  /** Help & feedback, Privacy and Terms open in the browser. */
  onOpenUrl: (url: string) => void;
  footer?: ReactNode;
}

export interface MenuPaneProps extends MenuScreenProps {
  /** The page open beside the pane (spec 101): its row is marked. */
  current: SettingsPage;
  /** The route shown: tapping the row of the page already open does nothing (and isn't tracked). */
  pathname?: string;
}

/** Spec 101 FR-002: the pane's two tiles; the other apps are on the rail. */
const PANE_APPS = APPS.filter((a) => a.key === 'reminders' || a.key === 'timers');

/** What a Menu row does, from the tab (`stack`) or the pane beside a page (`split`). */
function useOpen(p: Pick<MenuScreenProps, 'tracker' | 'onNavigate' | 'onOpenUrl'> & { pathname?: string }, layout: 'split' | 'stack') {
  const openApp = (app: (typeof APPS)[number]) => {
    p.tracker.track('menu_app_opened', { app: app.key });
    p.onNavigate(app.href);
  };
  const open = (row: SettingsPage) => {
    if (SETTINGS_PAGES[row] === p.pathname) return;
    p.tracker.track('menu_row_opened', { row, scope: SCOPES[row], layout });
    const target = SETTINGS_PAGES[row];
    if (target.startsWith('https://')) p.onOpenUrl(target);
    else p.onNavigate(target);
  };
  return { openApp, open };
}

function FooterLinks({ version, onOpenUrl }: { version?: string; onOpenUrl: (url: string) => void }) {
  const link = (label: string, url: string) => (
    <Text size={13} weight="700" color="ink-muted" role="link" onPress={() => onOpenUrl(url)}>
      {label}
    </Text>
  );
  const dot = (
    <Text size={13} weight="700" color="ink-muted" aria-hidden>
      ·
    </Text>
  );
  return (
    <View className="flex-row flex-wrap items-center justify-center gap-6">
      {link(m.privacy, PRIVACY_URL)}
      {dot}
      {link(m.terms, TERMS_URL)}
      {version ? (
        <>
          {dot}
          <Text size={13} weight="700" color="ink-muted">
            {m.version(version)}
          </Text>
        </>
      ) : null}
    </View>
  );
}

/** The Menu tab (spec 100, design/ui/OC-MenuSettings.md): your account, Apps, then settings by who they change. */
export function MenuScreen(p: MenuScreenProps) {
  const { openApp, open } = useOpen(p, 'stack');
  const row = (key: SettingsPage, icon: IconName, title: string, sub: string | undefined, opts: { last?: boolean; tone?: 'olive' | 'warn' } = {}) => (
    <ListRow
      key={key}
      title={title}
      sub={sub}
      subTone={opts.tone}
      leading={{ kind: 'icon', icon }}
      trailing={{ kind: 'chevron' }}
      onPress={() => open(key)}
      last={opts.last}
    />
  );
  return (
    <TabScreen pinned={<TabHeader title={m.title} />}>
      <OfflineBanner screen="menu" tracker={p.tracker} />
      {/* Medium (600–959): the same single column, 600 wide, centred. */}
      <View className="w-full gap-20 self-center" style={{ maxWidth: theme.layout.settings }}>
        <Pressable
          role="link"
          aria-label={`${p.me.name}, ${m.yourAccount}`}
          onPress={() => open('account')}
          className="flex-row items-center gap-14 rounded-xl bg-surface-card px-16 py-14"
        >
          <Avatar initial={p.me.initial} color={p.me.color} size="profile" />
          <View className="min-w-0 flex-1 gap-2">
            <Text size={18} weight="900" numberOfLines={1}>
              {p.me.name}
            </Text>
            <Text size={13} weight="700" color="ink-muted">
              {m.yourAccount}
            </Text>
          </View>
          <Icon name="chevron-right" size={20} color="inkMuted" />
        </Pressable>

        <SettingsGroup title={m.apps}>
          <AppGrid
            label={m.apps}
            columns={3}
            apps={APPS.map((app) => ({ key: app.key, icon: app.icon, name: app.name, detail: p.details[app.key], onPress: () => openApp(app) }))}
          />
        </SettingsGroup>

        <SettingsGroup title={m.justForYou} hint={m.youHint(p.othersWithApp)}>
          <ListGroup>
            {p.notificationsOff
              ? row('notifications', 'bell', m.notifications, m.notificationsOff, { tone: 'warn' })
              : row('notifications', 'bell', m.notifications, m.notificationsDetail(p.quietAtNight ?? true))}
            {row('display', 'message', m.display, p.displayDetail)}
            {p.connected === undefined
              ? row('ai', 'sparkle', m.aiAssistants, undefined)
              : p.connected > 0
                ? row('ai', 'sparkle', m.aiAssistants, m.connected(p.connected), { tone: 'olive' })
                : row('ai', 'sparkle', m.aiAssistants, m.notConnected)}
            {row('calendars', 'calendar', m.connectedCalendars, p.calendars === undefined ? undefined : m.calendarCount(p.calendars), { last: true })}
          </ListGroup>
        </SettingsGroup>

        <SettingsGroup title={m.wholeFamily} hint={m.familyHint}>
          <ListGroup>
            {row('family', 'people', m.family, m.familyDetail(p.familyName, p.memberNames))}
            {row('times', 'clock', m.times, m.timesDetail)}
            {row('kitchen', 'pot', m.kitchen, p.kitchenDetail, { last: true })}
          </ListGroup>
        </SettingsGroup>

        <SettingsGroup title={m.ourCocon}>
          <ListGroup>
            {row('plan', 'gift', m.plan, p.planDetail?.text, { tone: p.planDetail?.tone })}
            {row('help', 'chat', m.help, m.helpDetail)}
            {row('deleted', 'trash', m.recentlyDeleted, p.deleted === undefined ? undefined : m.items(p.deleted), { last: true })}
          </ListGroup>
        </SettingsGroup>

        {p.admin ? (
          <SettingsGroup title={m.admin} hint={m.adminHint}>
            <ListGroup>
              {row('admin', 'chat', m.adminCheckins, m.adminDetail)}
              {row('admin_free_plans', 'gift', m.adminFreePlans, m.adminDetail, { last: true })}
            </ListGroup>
          </SettingsGroup>
        ) : null}

        <FooterLinks version={p.version} onOpenUrl={p.onOpenUrl} />
      </View>
      {p.footer}
    </TabScreen>
  );
}

/**
 * The Menu beside a settings page from 960 (spec 101 FR-002, OC-MenuSettings › Split view): 360
 * wide, scrolling on its own. The same groups and rows as the tab without their details; counts end
 * AI assistants, Family and Recently deleted; the tiles shrink to To-dos and Timers. The open page's
 * row is marked.
 */
export function MenuPane(p: MenuPaneProps) {
  const { openApp, open } = useOpen(p, 'split');
  const count = (n: number | undefined) => (n === undefined ? undefined : ({ kind: 'count', text: String(n) }) as const);
  const row = (key: SettingsPage, icon: IconName, title: string, trailing?: { kind: 'count'; text: string }) => (
    <ListRow key={key} compact selected={p.current === key} title={title} leading={{ kind: 'icon', icon }} trailing={trailing} onPress={() => open(key)} />
  );
  const group = (title: string, rows: ReactNode) => (
    <View role="region" aria-label={title} className="gap-6">
      <Overline className="px-10">{title}</Overline>
      <ListGroup compact>{rows}</ListGroup>
    </View>
  );
  const accountOpen = p.current === 'account';
  return (
    <ScrollView role="navigation" aria-label={m.title} showsVerticalScrollIndicator={false} className="flex-1" contentContainerClassName="gap-16 pb-28 pl-24 pr-20 pt-28">
      <Text size={28} weight="900" role="heading" aria-level={1}>
        {m.title}
      </Text>
      <Pressable
        role="link"
        aria-label={`${p.me.name}, ${m.yourAccount}`}
        aria-current={accountOpen ? 'page' : undefined}
        onPress={() => open('account')}
        className={accountOpen ? 'flex-row items-center gap-12 rounded-xl bg-surface-soft px-14 py-12' : 'flex-row items-center gap-12 rounded-xl bg-surface-card px-14 py-12'}
      >
        <Avatar initial={p.me.initial} color={p.me.color} size="pane" />
        <View className="min-w-0 flex-1">
          <Text size={17} weight="900" numberOfLines={1}>
            {p.me.name}
          </Text>
          <Text size={13} weight="700" color="ink-muted">
            {m.yourAccount}
          </Text>
        </View>
      </Pressable>
      <AppGrid
        label={m.apps}
        size="sm"
        columns={2}
        apps={PANE_APPS.map((app) => ({ key: app.key, icon: app.icon, name: app.name, detail: p.details[app.key], onPress: () => openApp(app) }))}
      />
      {group(
        m.justForYou,
        <>
          {row('notifications', 'bell', m.notifications)}
          {row('display', 'message', m.display)}
          {row('ai', 'sparkle', m.aiAssistants, count(p.connected))}
          {row('calendars', 'calendar', m.connectedCalendars)}
        </>,
      )}
      {group(
        m.wholeFamily,
        <>
          {row('family', 'people', m.family, count(p.memberNames.length))}
          {row('times', 'clock', m.times)}
          {row('kitchen', 'pot', m.kitchen)}
        </>,
      )}
      {group(
        m.ourCocon,
        <>
          {row('plan', 'gift', m.plan)}
          {row('help', 'chat', m.help)}
          {row('deleted', 'trash', m.recentlyDeleted, count(p.deleted))}
        </>,
      )}
      {p.admin
        ? group(
            m.admin,
            <>
              {row('admin', 'chat', m.adminCheckins)}
              {row('admin_free_plans', 'gift', m.adminFreePlans)}
            </>,
          )
        : null}
      <FooterLinks version={p.version} onOpenUrl={p.onOpenUrl} />
      {p.footer}
    </ScrollView>
  );
}
