import '../global.css';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DefaultTheme, Stack, ThemeProvider as NavigationTheme, router, useGlobalSearchParams, usePathname, useSegments, type Href } from 'expo-router';
import Constants from 'expo-constants';
import * as SplashScreen from 'expo-splash-screen';
import {
  useFonts,
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
  Nunito_600SemiBold_Italic,
  Nunito_700Bold_Italic,
  Nunito_800ExtraBold_Italic,
  Nunito_900Black_Italic,
} from '@expo-google-fonts/nunito';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { AppFrame, LoadingScreen, ThemeProvider, theme, useLayoutTier } from '@cocon/ui';
import { config, tracker } from '../lib/tracker';
import { trackAppOpened } from '../lib/app-opened';
import { useLayoutAnalytics } from '../lib/layout-analytics';
import { presentation } from '../lib/navigation';
import { forgetStoredSession, storedSession, supabase } from '../lib/supabase';
import { GroceryTicksProvider } from '../lib/grocery-ticks-context';
import { STORAGE_KEY as GROCERY_TICKS_KEY } from '../lib/grocery-ticks';
import { gateCovers, gateRedirect, onboardingStep, openedPath, SessionProvider, useSession } from '../lib/session';
import { createQueryClient, persistMaxAge, queryPersister, shouldPersistQuery } from '../lib/query';
import { watchConnection } from '../lib/online';
import { SyncProvider } from '../lib/sync';
import { clearTimers, TimersProvider, useTimerOwner } from '../lib/timer-store';
import { CalendarPrefsProvider } from '../lib/calendar-prefs';
import { deviceStorage } from '../lib/recipe-choices';
import { clearPendingSave } from '../lib/pending-save';
import { ToastProvider, useToast } from '../lib/toast';
import { NotificationsProvider, useNotifications } from '../lib/notifications-context';
import { TravelHost } from '../components/calendar/TravelHost';
import { FoundersInviteHost } from '../components/founders/FoundersInviteHost';
import { nativeNotifications } from '../lib/notifications-native';
import { clearPrefs, unregisterDevice } from '../lib/notifications';
import { timerAlarmNotifications, timerNotifications } from '../lib/timer-notifications';
import { timerAlarmsNative } from '../lib/timer-alarms-native';
import { useAlarmPermission } from '../lib/timer-alarms';
// Spec 059: a reminder's Lock Screen actions are listened for as soon as the app's code loads.
import '../lib/todo-notifications';
import { clearFollowUps, createTimerAlerts, liveAlert } from '../lib/timer-alerts';
import { createLiveActivity, endLiveActivity } from '../lib/live-activity';
import { liveTimerNative } from '../lib/live-timer-native';
import { linkOn } from '../lib/links';
// Spec 076: the device's language before anything renders, then the person's.
import { LanguageProvider } from '../lib/language';
import { PaywallGate, PlanProvider } from '../lib/plan-context';
import { filterScope } from '../lib/recipe-filters';
import { keepsPickedList, setPickedList } from '../lib/recipe-lists';
import { strings, useLanguageChange } from '../strings';
import { playChime, vibrateDone } from '../lib/chime';
import { trackUsage } from '../lib/usage';
import { TimerAlerts } from '../components/timers/TimerAlerts';

/**
 * Sends people where their sign-in state allows (spec 003): sign in, onboarding (spec 084), or the app.
 * A link opened signed out comes back after signing in (spec 054 FR-002); signing out goes to Welcome.
 */
function SessionGate() {
  const { state } = useSession();
  const segments = useSegments();
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const [wasSignedIn, setWasSignedIn] = useState(false);
  if (!wasSignedIn && (state.status === 'ready' || state.status === 'noFamily')) setWasSignedIn(true);
  const target = gateRedirect(state.status, segments, wasSignedIn ? undefined : openedPath(pathname, segments, params), onboardingStep(state));
  useEffect(() => {
    if (target) router.replace(target as Href);
  }, [target]);
  // The Peapod loading mark, where the splash (iPhone) or the page's own mark (web) left it.
  return gateCovers(state.status, segments, target) ? (
    <View testID="session-gate-cover" className="absolute inset-0 bg-surface-page">
      <LoadingScreen label={strings.sync.loading} />
    </View>
  ) : null;
}

/** Spec 114 NC-37: the list picked on the Recipes tab is forgotten once the person leaves Recipes. */
function PickedListKeeper() {
  const { state } = useSession();
  const pathname = usePathname();
  const scope = filterScope(state);
  const keeps = keepsPickedList(pathname);
  useEffect(() => {
    if (!keeps) setPickedList(scope, null);
  }, [keeps, scope]);
  return null;
}

/** Live changes for the signed-in family (spec 004), once they have one. */
function FamilySync({ children }: { children: ReactNode }) {
  const { state } = useSession();
  return (
    <SyncProvider client={supabase} familyId={state.status === 'ready' ? state.family.id : null}>
      {children}
    </SyncProvider>
  );
}

/**
 * The sheets that open by themselves on an app open, one at a time: the travel sheet (spec 071),
 * then the Founders' circle invite (spec 080).
 */
function OpeningSheets() {
  const [travelling, setTravelling] = useState(false);
  return (
    <>
      <TravelHost onAsking={setTravelling} />
      <FoundersInviteHost waiting={travelling} />
    </>
  );
}

/** Spec 046: asking for notifications, this phone's registration, and opening a tapped notification. */
function Notifications({ children }: { children: ReactNode }) {
  const { state } = useSession();
  const toast = useToast();
  const navigate = useCallback((route: string) => router.push(route as Href), []);
  const showBanner = useCallback((text: string, onOpen: () => void) => toast.show({ text, action: { label: strings.notifications.open, onPress: onOpen } }), [toast]);
  return (
    <NotificationsProvider
      native={nativeNotifications}
      storage={AsyncStorage}
      client={supabase}
      tracker={tracker}
      userId={state.status === 'ready' ? state.userId : ''}
      navigate={navigate}
      showBanner={showBanner}
    >
      {children}
    </NotificationsProvider>
  );
}

/** Each signed-in person's timers, on every screen (spec 010), with the done chime and banner ("Open timers", 011). */
function Timers({ children }: { children: ReactNode }) {
  const { state, client } = useSession();
  const { maybeAsk, status, prefs } = useNotifications();
  // Spec 061 (iOS 26): alarms take the place of the done notification once allowed. iOS asks on the
  // first timer started; the notifications question (spec 046) then comes only if alarms are refused.
  const { permission: alarmPermission, request: askAlarms } = useAlarmPermission(timerAlarmsNative, tracker);
  const onStart = useCallback(() => {
    trackUsage(client, 'cooking_mode');
    if (alarmPermission === 'notDetermined') void askAlarms().then((answer) => answer !== 'authorized' && maybeAsk('timer'));
    else if (alarmPermission !== 'authorized') maybeAsk('timer');
  }, [client, alarmPermission, askAlarms, maybeAsk]);
  const userId = state.status === 'ready' ? state.userId : '';
  const alarms = timerAlarmNotifications !== null && alarmPermission === 'authorized';
  // Spec 047: Lock Screen alerts, while notifications (or alarms) are allowed and "Alert when a timer
  // ends" is on. None until the iPhone has said: "off" for that moment would cancel the alerts already waiting.
  const enabled = (alarms || status === 'granted') && prefs.timers_alert;
  const known = status !== null;
  const alerts = useMemo(() => {
    const local = alarms ? timerAlarmNotifications : timerNotifications;
    return local && userId && known ? createTimerAlerts({ local, userId, storage: deviceStorage, tracker, enabled, alarms }) : undefined;
  }, [userId, known, enabled, alarms]);
  // Spec 048: the Lock Screen card while "Timer on Lock Screen" is on (it needs no notification
  // permission). Its "+1 min" moves the alerts too, so it carries them while they're on.
  const live = useMemo(
    () =>
      liveTimerNative && userId && known
        ? createLiveActivity({
            native: liveTimerNative,
            userId,
            tracker,
            enabled: prefs.timers_live,
            alertsFor: enabled ? (t) => liveAlert(t, userId) : undefined,
            // The app's own scheme: the card hands the link straight to the app.
            url: (path) => linkOn(undefined, path.slice(1)),
            isForeground: () => AppState.currentState === 'active',
          })
        : undefined,
    [userId, known, enabled, prefs.timers_live],
  );
  useTimerOwner(deviceStorage, state.status, userId, removeAllTimerAlerts);
  return (
    <TimersProvider userId={userId} storage={deviceStorage} tracker={tracker} onStart={onStart} alerts={alerts} live={live}>
      {children}
      {/* With alarms (spec 061) the phone rings, on screen too: the app only shows "Blind bake is done". */}
      <TimerAlerts chime={alerts?.rings ? quiet : playChime} vibrate={alerts?.rings ? quiet : vibrateDone} onOpenTimers={() => router.push('/timers')} />
    </TimersProvider>
  );
}

const quiet = () => undefined;

// Every timer notification on this phone, whoever's, and the Lock Screen card (specs 047 and 048:
// signed out, however the session ended, or another person signed in).
const phoneAlerts = timerNotifications;
const removeAllTimerAlerts =
  phoneAlerts || liveTimerNative
    ? async () => {
        if (liveTimerNative) await endLiveActivity(liveTimerNative).catch(() => undefined);
        await timerAlarmsNative?.clear().catch(() => undefined);
        if (phoneAlerts) await createTimerAlerts({ local: phoneAlerts, userId: '', storage: deviceStorage, tracker, enabled: false }).cancelAll();
      }
    : undefined;

// On sign-out: this person's timers, their Lock Screen alerts (spec 047) and card (spec 048),
// notification switches (spec 046), and a shared recipe still waiting to be saved (spec 019).
const clearDevice = async (userId: string) => {
  if (liveTimerNative) await endLiveActivity(liveTimerNative).catch(() => undefined);
  await timerAlarmsNative?.clear().catch(() => undefined);
  if (timerNotifications) await createTimerAlerts({ local: timerNotifications, userId, storage: AsyncStorage, tracker, enabled: false }).cancelAll();
  await clearFollowUps(AsyncStorage, userId);
  await clearTimers(AsyncStorage, userId);
  await clearPrefs(AsyncStorage, userId);
  await clearPendingSave();
  // Grocery ticks still waiting to be saved (lib/grocery-ticks.ts).
  await AsyncStorage.removeItem(GROCERY_TICKS_KEY).catch(() => undefined);
};
// Spec 046: while still signed in, so reminders stop reaching this phone. The phone's own token goes
// too, so Expo refuses it even if the server never heard (offline); the next sign-in gets a new one.
const beforeSignOut = async () => {
  await unregisterDevice(supabase, AsyncStorage);
  await nativeNotifications?.unregister().catch(() => undefined);
};

const queryClient = createQueryClient();
// Resolves once the saved cache is back, so the session can check whose it is first.
let cacheRestored: () => void = () => undefined;
const restored = new Promise<void>((resolve) => (cacheRestored = resolve));

// Nothing is drawn until Nunito is loaded, so the first paint is already in Nunito (FR-003).
void SplashScreen.preventAutoHideAsync();

/**
 * Behind every screen, the navigation library paints its own background (light grey by default).
 * It shows wherever a screen leaves room, like the 104 slot behind the side rail from 960 (spec
 * 064): the page's colour there too.
 */
const navigationTheme = { ...DefaultTheme, colors: { ...DefaultTheme.colors, background: theme.color.surfacePage } };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Nunito_400Regular,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
    // Italic in notes (spec 073): the weights notes use.
    Nunito_600SemiBold_Italic,
    Nunito_700Bold_Italic,
    Nunito_800ExtraBold_Italic,
    Nunito_900Black_Italic,
  });
  const ready = fontsLoaded || fontError !== null;
  // Spec 067: from 960 the recipe opens beside the list that's already on screen, without a slide.
  const { tier } = useLayoutTier();
  // From 600 these are centred cards over the screen below (FormScreen and PushedScreen `card`).
  // From 960 Reminders and Timers are rail destinations: they appear in place, like a tab.
  const railPage = tier === 'expanded' ? { ...presentation.stack, animation: 'none' as const } : presentation.stack;
  // Spec 101: from 960 a settings page opens beside the Menu pane, which stays put: no slide.
  const settingsPage = railPage;
  const card = (phone: (typeof presentation)[keyof typeof presentation]) => (tier === 'compact' ? phone : { ...presentation.sheet, animation: 'fade' as const });

  // Spec 076: providers above the screens (toasts, timer banners) read their words again.
  useLanguageChange();
  useEffect(() => watchConnection(), []);
  // Web, staging and prod: the app is kept on the device, so it opens offline (public/sw.js). Not
  // in local dev, where the bundler serves files that change on every save.
  useEffect(() => {
    if (Platform.OS === 'web' && config.env !== 'local' && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);
  // Before app_opened, so it carries them too (spec 063).
  useLayoutAnalytics(tracker);

  // Opened straight onto a shared recipe, event or list, nothing identified is sent (constitution VI, specs 019, 042, 072 and 106).
  const [firstSegment] = useSegments();
  const openedOnShared = useRef(['r', 'e', 'g', 'l'].includes(firstSegment ?? ''));
  useEffect(() => {
    if (!openedOnShared.current) trackAppOpened(tracker, Platform.OS, Constants.expoConfig?.version ?? '0.0.0');
  }, []);

  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync();
    // On web, the first loading screen is in public/index.html; the session gate's (the same mark)
    // takes over until the app knows who is signed in.
    if (Platform.OS === 'web') document.getElementById('loading')?.remove();
  }, [ready]);

  if (!ready) return null;

  return (
    <ThemeProvider>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister: queryPersister, maxAge: persistMaxAge, dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery } }}
        onSuccess={() => cacheRestored()}
        onError={() => cacheRestored()}
      >
        <SessionProvider client={supabase} tracker={tracker} persister={queryPersister} restored={restored} clearDevice={clearDevice} beforeSignOut={beforeSignOut} storedSession={storedSession} forgetStoredSession={forgetStoredSession}>
          <GroceryTicksProvider client={supabase} storage={AsyncStorage}>
          <FamilySync>
            <AppFrame>
              <ToastProvider tracker={tracker}>
              <Notifications>
              <Timers>
              <CalendarPrefsProvider>
              <LanguageProvider>
              <PlanProvider>
                <OpeningSheets />
                <PickedListKeeper />
                <PaywallGate />
                <NavigationTheme value={navigationTheme}>
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
                  {/* From 960, back from Reminders or Timers opened on their own (a notification): the tabs appear in place too. */}
                  <Stack.Screen name="(tabs)" options={tier === 'expanded' ? { animation: 'none' } : undefined} />
                  <Stack.Screen name="welcome/index" />
                  <Stack.Screen name="welcome/family" options={presentation.stack} />
                  <Stack.Screen name="onboarding" />
                  <Stack.Screen name="auth/callback" />
                  <Stack.Screen name="auth/confirm" />
                  <Stack.Screen name="join/[token]" />
                  <Stack.Screen name="r/[token]" />
                  <Stack.Screen name="e/[token]" />
                  <Stack.Screen name="g/[token]" />
                  <Stack.Screen name="l/[token]/index" />
                  <Stack.Screen name="l/[token]/recipes/[id]" />
                  <Stack.Screen name="oauth/consent" />
                  <Stack.Screen name="recipes/filters" options={presentation.sheet} />
                  <Stack.Screen name="recipes/new" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="recipes/more/index" options={presentation.stack} />
                  <Stack.Screen name="recipes/more/[ref]" options={presentation.stack} />
                  <Stack.Screen name="recipes/[id]/index" options={tier === 'expanded' ? { ...presentation.stack, animation: 'none' } : presentation.stack} />
                  <Stack.Screen name="recipes/[id]/cook" options={presentation.fullScreen} />
                  <Stack.Screen name="recipes/[id]/scale" options={presentation.sheet} />
                  <Stack.Screen name="recipes/[id]/convert" options={presentation.sheet} />
                  <Stack.Screen name="recipes/[id]/share" options={presentation.sheet} />
                  <Stack.Screen name="recipes/[id]/add-to-groceries" options={presentation.sheet} />
                  <Stack.Screen name="(page)/groceries" options={presentation.stack} />
                  <Stack.Screen name="groceries/share" options={presentation.sheet} />
                  {/* Spec 105: a list beside the Lists column from 960, as a recipe beside Recipes. */}
                  <Stack.Screen name="lists/new" options={presentation.sheet} />
                  {/* Spec 112: from 960, Lists to follow with the open list beside it. */}
                  <Stack.Screen name="lists/follow/index" options={tier === 'expanded' ? { ...presentation.stack, animation: 'none' } : presentation.stack} />
                  <Stack.Screen name="lists/follow/[source]/[ref]" options={tier === 'expanded' ? { ...presentation.stack, animation: 'none' } : presentation.stack} />
                  <Stack.Screen name="lists/joined/[id]/index" options={tier === 'expanded' ? { ...presentation.stack, animation: 'none' } : presentation.stack} />
                  <Stack.Screen name="lists/joined/[id]/recipes/[recipe]" options={presentation.stack} />
                  <Stack.Screen name="lists/[id]/index" options={tier === 'expanded' ? { ...presentation.stack, animation: 'none' } : presentation.stack} />
                  <Stack.Screen name="lists/[id]/settings" options={presentation.sheet} />
                  <Stack.Screen name="lists/[id]/share" options={presentation.sheet} />
                  <Stack.Screen name="lists/[id]/gifts/new" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="lists/[id]/gifts/[giftId]" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="lists/[id]/chip-in" options={presentation.fullScreen} />
                  <Stack.Screen name="lists/[id]/titles/[titleId]" options={presentation.stack} />
                  <Stack.Screen name="recipes/[id]/edit" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="recipes/[id]/settings" options={presentation.stack} />
                  <Stack.Screen name="calendar/new" options={presentation.sheet} />
                  <Stack.Screen name="calendar/[id]/index" options={card(presentation.stack)} />
                  <Stack.Screen name="calendar/[id]/edit" options={presentation.sheet} />
                  <Stack.Screen name="calendar/[id]/share" options={presentation.sheet} />
                  <Stack.Screen name="checkin/[instanceId]" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="reminders/index" options={railPage} />
                  <Stack.Screen name="reminders/new" options={presentation.sheet} />
                  <Stack.Screen name="reminders/[id]/edit" options={presentation.sheet} />
                  <Stack.Screen name="timers" options={railPage} />
                  <Stack.Screen name="activity" options={presentation.stack} />
                  <Stack.Screen name="settings/index" />
                  <Stack.Screen name="settings/family" options={settingsPage} />
                  <Stack.Screen name="settings/account" options={settingsPage} />
                  <Stack.Screen name="settings/display" options={settingsPage} />
                  <Stack.Screen name="settings/times" options={settingsPage} />
                  <Stack.Screen name="settings/kitchen" options={settingsPage} />
                  <Stack.Screen name="settings/connected-calendars/index" options={settingsPage} />
                  <Stack.Screen name="settings/connected-calendars/new" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="settings/connected-calendars/[id]" options={settingsPage} />
                  <Stack.Screen name="settings/deleted" options={settingsPage} />
                  <Stack.Screen name="settings/ai" options={settingsPage} />
                  <Stack.Screen name="settings/notifications" options={settingsPage} />
                  <Stack.Screen name="settings/language" options={settingsPage} />
                  <Stack.Screen name="settings/admin-checkins" options={settingsPage} />
                  <Stack.Screen name="settings/plan" options={settingsPage} />
                  <Stack.Screen name="settings/help/index" options={settingsPage} />
                  <Stack.Screen name="settings/help/write" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="settings/admin-free-plans" options={settingsPage} />
                  <Stack.Screen name="plan/index" options={card(presentation.fullScreen)} />
                  <Stack.Screen name="plan/subscribe" options={presentation.stack} />
                  <Stack.Screen name="dev/gallery" options={presentation.stack} />
                  <Stack.Screen name="dev/sheet" options={presentation.sheet} />
                  <Stack.Screen name="dev/modal" options={presentation.fullScreen} />
                </Stack>
                </NavigationTheme>
                {/* After the screens, so its cover sits on top of them. */}
                <SessionGate />
              </PlanProvider>
              </LanguageProvider>
              </CalendarPrefsProvider>
              </Timers>
              </Notifications>
              </ToastProvider>
            </AppFrame>
          </FamilySync>
          </GroceryTicksProvider>
        </SessionProvider>
      </PersistQueryClientProvider>
    </ThemeProvider>
  );
}
