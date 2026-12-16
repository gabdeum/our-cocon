import Constants from 'expo-constants';
import { Linking } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { todayIn } from '@cocon/calendar';
import { memberInitials } from '@cocon/schemas';
import { isAppAdmin, loadAssistants, loadCalendarSettings, loadEvents, loadLists, loadRemindersHome } from '@cocon/data';
import type { MenuScreenProps } from './MenuScreen';
import { aiConnectionsKey } from '../../lib/assistants';
import { isBirthday } from '../../lib/calendar-day';
import { calendarSettingsKey, eventsKey } from '../../lib/calendar-header';
import { monthOccurrences } from '../../lib/calendar-month';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { useFamilySettings, useMyRecipeSettings } from '../../lib/family-settings';
import { useOutgoingCalendars } from '../../lib/outgoing-calendars';
import { useLanguage } from '../../lib/language';
import { useNotifications } from '../../lib/notifications-context';
import { usePlan } from '../../lib/plan';
import { planDetail } from '../../lib/plan-words';
import { combineRows, groceryListKey, loadGroceryList, toBuyCount } from '../../lib/groceries';
import { cardWindow } from '../../lib/home';
import { listsKey } from '../../lib/lists';
import { loadRecipeList, recipeListKey } from '../../lib/recipes';
import { remindersHomeKey } from '../../lib/reminders';
import { useDeletedItems } from '../../lib/recently-deleted';
import { useSession } from '../../lib/session';
import { useTimers } from '../../lib/timer-store';
import { strings } from '../../strings';
import { cityOf, familyTimeZone, useTimeZone } from '../../lib/travel';

const m = strings.menu;

/**
 * What the Menu shows (specs 029, 100), for the tab and for the pane beside a settings page from
 * 960 (spec 101). Each tile reads the same query as the screen it opens (and as Home), so its detail
 * matches it and updates live. `adminKnown`: the admin check has answered, so `/menu` can wait for it
 * before reopening an admin page.
 */
export function useMenuProps(): { props: Omit<MenuScreenProps, 'onNavigate' | 'footer'> | null; adminKnown: boolean } {
  const { state, client, tracker } = useSession();
  const { prefs } = useCalendarDisplay();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const enabled = familyId !== null;
  const userId = state.status === 'ready' ? state.userId : '';
  const myMemberId = state.status === 'ready' ? (state.members.find((x) => x.user_id === state.userId)?.id ?? state.me.id) : null;
  const settings = useQuery({ queryKey: calendarSettingsKey(familyId ?? ''), queryFn: () => loadCalendarSettings(client), enabled });
  const tz = useTimeZone(settings.data);
  const today = todayIn(tz);
  const { from, to } = cardWindow(today);
  const events = useQuery({ queryKey: eventsKey(familyId ?? '', from, to), queryFn: () => loadEvents(client, from, to), enabled });
  const recipes = useQuery({ queryKey: recipeListKey(familyId ?? ''), queryFn: () => loadRecipeList(client), enabled });
  const groceries = useQuery({ queryKey: groceryListKey(familyId ?? ''), queryFn: () => loadGroceryList(client), enabled });
  const lists = useQuery({ queryKey: listsKey(familyId ?? ''), queryFn: () => loadLists(client), enabled });
  const reminders = useQuery({ queryKey: remindersHomeKey(familyId ?? '', tz), queryFn: () => loadRemindersHome(client, familyTimeZone(settings.data)), enabled: enabled && (settings.data !== undefined || settings.isError) });
  const assistants = useQuery({ queryKey: aiConnectionsKey(userId), queryFn: () => loadAssistants(client), enabled: userId !== '' });
  // The same queries as Recently deleted, so the count and the list agree.
  const deleted = useDeletedItems(client, familyId, myMemberId);
  // Spec 083: the admin row (the database refuses everyone else anyway).
  const admin = useQuery({ queryKey: ['app_admins', userId], queryFn: () => isAppAdmin(client), enabled: userId !== '', staleTime: Infinity });
  const { timers } = useTimers();
  const notifications = useNotifications();
  const { language } = useLanguage();
  const plan = usePlan();
  const calendars = useOutgoingCalendars();
  const { settings: kitchen } = useFamilySettings();
  const { settings: mine } = useMyRecipeSettings();

  if (state.status !== 'ready') return { props: null, adminKnown: admin.isFetched };
  const todays = events.data
    ? monthOccurrences(events.data, today, today, myMemberId ?? '', new Set()).filter((o) => o.starts_on <= today && o.ends_on >= today && (prefs.show_birthdays || !isBirthday(o)))
    : undefined;
  const running = timers.filter((t) => t.state === 'running').length;
  const paused = timers.filter((t) => t.state === 'paused').length;
  const me = state.members.find((x) => x.user_id === state.userId) ?? state.me;
  const initials = memberInitials(state.members);
  const kitchenDetail = [m.kitchenStores[kitchen.store_profile], kitchen.has_scale && m.kitchenScale, kitchen.keep_awake && m.kitchenScreenOn].filter(Boolean).join(' · ');
  const props: Omit<MenuScreenProps, 'onNavigate' | 'footer'> = {
    details: {
      calendar: todays && m.today(todays.length),
      recipes: recipes.data && m.recipeCount(recipes.data.length),
      groceries: groceries.data && m.toBuy(toBuyCount(combineRows(groceries.data))),
      // Spec 105: the rows of the Lists tab, Groceries included.
      lists: lists.data && m.listCount(lists.data.length + 1),
      timers: m.timersDetail(running, paused),
      reminders: reminders.data && m.toDo(reminders.data.rows.length + reminders.data.moreToday),
    },
    me: { name: me.display_name, initial: initials.get(me.id) ?? '?', color: me.color },
    othersWithApp: state.members.filter((x) => x.user_id !== null && x.user_id !== state.userId).map((x) => x.display_name),
    familyName: state.family.name,
    memberNames: state.members.map((x) => x.display_name),
    connected: assistants.data ? Object.keys(assistants.data.known).length + assistants.data.others.length : undefined,
    calendars: calendars.data?.length,
    deleted: deleted.items?.length,
    notificationsOff: notifications.status === 'denied',
    quietAtNight: prefs.quiet_enabled,
    displayDetail: m.displayDetail(strings.settings.language.names[language], m.unitWords[mine.units ?? kitchen.units], cityOf(tz)),
    kitchenDetail,
    planDetail: plan.data && planDetail(plan.data),
    admin: admin.data === true,
    version: Constants.expoConfig?.version,
    tracker,
    onOpenUrl: (url) => void Linking.openURL(url),
  };
  return { props, adminKnown: admin.isFetched };
}
