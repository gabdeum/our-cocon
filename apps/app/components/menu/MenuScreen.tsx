import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { AvatarColor, IconName } from '@cocon/ui';
import { PRIVACY_URL, TERMS_URL, type Tracker } from '@cocon/schemas';
import { AppGrid, Avatar, Icon, ListGroup, ListRow, TabHeader, TabScreen, Text, theme } from '@cocon/ui';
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

/** The Menu tab (spec 100, design/ui/OC-MenuSettings.md): your account, Apps, then settings by who they change. */
export function MenuScreen(p: MenuScreenProps) {
  const openApp = (app: (typeof APPS)[number]) => {
    p.tracker.track('menu_app_opened', { app: app.key });
    p.onNavigate(app.href);
  };
  const open = (row: SettingsPage) => {
    p.tracker.track('menu_row_opened', { row, scope: SCOPES[row] });
    const target = SETTINGS_PAGES[row];
    if (target.startsWith('https://')) p.onOpenUrl(target);
    else p.onNavigate(target);
  };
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
  const footerLink = (label: string, url: string) => (
    <Text size={13} weight="700" color="ink-muted" role="link" onPress={() => p.onOpenUrl(url)}>
      {label}
    </Text>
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

        <View className="flex-row flex-wrap items-center justify-center gap-6">
          {footerLink(m.privacy, PRIVACY_URL)}
          <Text size={13} weight="700" color="ink-muted" aria-hidden>
            ·
          </Text>
          {footerLink(m.terms, TERMS_URL)}
          {p.version ? (
            <>
              <Text size={13} weight="700" color="ink-muted" aria-hidden>
                ·
              </Text>
              <Text size={13} weight="700" color="ink-muted">
                {m.version(p.version)}
              </Text>
            </>
          ) : null}
        </View>
      </View>
      {p.footer}
    </TabScreen>
  );
}
