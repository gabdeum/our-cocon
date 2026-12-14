import { useEffect } from 'react';
import { StatusBanner } from '@cocon/ui';
import type { EventProps, Tracker } from '@cocon/schemas';
import { onlineManager } from '@tanstack/react-query';
import { useOnline } from '../../lib/online';
import { strings } from '../../strings';
import { PlanBanner, type PlanBannerScreen } from '../plan/PlanBanner';

export type OfflineScreen = EventProps<'offline_banner_shown'>['screen'];

// Screens that already showed the banner in this offline spell, so a remount doesn't count twice.
const shownThisSpell = new Set<OfflineScreen>();
onlineManager.subscribe((online) => {
  if (online) shownThisSpell.clear();
});

// Cached data stays readable offline; screens disable their editing controls with useOnline().
const PLAN_SCREENS: readonly OfflineScreen[] = ['home', 'calendar', 'recipes', 'groceries'];

/**
 * "You're offline…" at the top of a screen's content (spec 004, Patterns.md › Offline); online, on
 * the four main tabs, the family's plan banner in its place (spec 095 FR-013: never two banners).
 * `message`: a screen that can do more offline says so (groceries: ticks save later).
 */
export function OfflineBanner({ screen, tracker, message }: { screen: OfflineScreen; tracker: Tracker; message?: string }) {
  const online = useOnline();
  // Once per screen per offline spell.
  useEffect(() => {
    if (online || shownThisSpell.has(screen)) return;
    shownThisSpell.add(screen);
    tracker.track('offline_banner_shown', { screen });
  }, [online, screen, tracker]);
  if (online) return PLAN_SCREENS.includes(screen) ? <PlanBanner screen={screen as PlanBannerScreen} /> : null;
  return <StatusBanner tone="warn" message={message ?? strings.sync.offline} />;
}
