import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { FOUNDERS_MAX_FREE_MONTHS, FREE_TRIAL_DAYS, PRIVACY_URL, TERMS_URL, type MemberColor, type MyPlan, type Tracker } from '@cocon/schemas';
import { Button, Dialog, Link, ListGroup, ListRow, PlanStatusCard, PriceCard, PushedScreen, ScopeTag, Text, WaitingOverlay, type IconName, type PlanStatusCardProps } from '@cocon/ui';
import { planDate } from '../../lib/plan-words';
import type { PaywallSource } from '../../lib/plan-state';
import type { BuyResult, RestoreResult } from '../../lib/store';
import { useFailureToast, useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { SettingsGroup, SettingsPage, scopedTitle } from '../settings/SettingsPage';
import { useSettingsFrame } from '../settings/settings-frame';
import { restoreMessage, type Message } from './messages';

const s = strings.plan;
const p = strings.paywall;
const BENEFIT_ICONS: readonly IconName[] = ['people', 'calendar', 'sparkle'];
const BENEFITS = p.benefits.map((text, i) => ({ text, icon: BENEFIT_ICONS[i] ?? 'check' }));
const BUY_MESSAGES: Record<Exclude<BuyResult, 'cancelled'>, Message> = {
  subscribed: { text: p.subscribed },
  failed: { text: p.failed, tone: 'warn' },
  noPurchase: { text: p.noPurchase, tone: 'warn' },
  unverified: { text: p.unverified, tone: 'warn' },
  otherAccount: { text: p.otherAccount, tone: 'warn' },
};
const DAY_MS = 24 * 60 * 60 * 1000;

/** Where the plan shows: the page pushed from the Menu, or the sheet a refused write opens (spec 102 FR-005). */
export type PlanSurface = 'plan_page' | 'plan_sheet';

export interface PlanPageProps {
  plan: MyPlan | null;
  loadFailed: boolean;
  surface: PlanSurface;
  /** What opened it, for `paywall_viewed`. */
  source: PaywallSource;
  /** False on the web: no buying, "Subscribe from the iPhone app" instead (FR-008). */
  canBuy: boolean;
  /** The App Store's price ("$2.99"); null while it loads (Subscribe waits for it). The web gets `PLAN_PRICE_USD`. */
  price: string | null;
  /** Starts Apple's purchase sheet. `onChecking` runs once it closed with a purchase, while our server checks it. */
  onSubscribe: (onChecking: () => void) => Promise<BuyResult>;
  /** `onChecking` as for `onSubscribe`. */
  onRestore: (onChecking: () => void) => Promise<RestoreResult>;
  /** Apple's manage-subscriptions sheet (FR-004). */
  onManage: () => void;
  /** Spec 080: the family is in the Founders' circle (FR-006). */
  founder: boolean;
  /** Leaves the circle: the days spent in it, or null when it failed. */
  onLeaveFounders: () => Promise<number | null>;
  /** Spec 080 FR-010: the way into the circle for a family that isn't in it. */
  joinFounders?: ReactNode;
  /** The family's members, for each subscriber's avatar colour. */
  members: readonly { display_name: string; color: MemberColor }[];
  /** Offline (spec 004): leaving the circle waits. */
  offline?: boolean;
  /** Where the web sends people for the iPhone app; hidden while empty. */
  appStoreUrl?: string;
  openUrl: (url: string) => void;
  /** Back to the Menu (page) or close (sheet). */
  onClose: () => void;
  tracker: Tracker;
  now?: Date;
}

/** The status card for the family's state (FR-001, OC-MenuSettings › Plan). */
function status(plan: MyPlan, now: Date): PlanStatusCardProps {
  switch (plan.state) {
    case 'free': {
      const left = Math.max(0, Math.ceil((new Date(plan.free_until).getTime() - now.getTime()) / DAY_MS));
      // The bar is the free month's share left; a founder's longer free time shows full until its last month.
      return { tone: 'honey', title: s.freeUntil(planDate(plan.free_until, now)), body: s.freeBody, progress: { value: left / FREE_TRIAL_DAYS, label: s.daysLeft(left) } };
    }
    case 'read_only':
      return { tone: 'warn', title: s.readOnly, body: s.readOnlyBody };
    case 'complimentary':
      return { tone: 'sage', title: plan.complimentary_until && plan.complimentary_until !== 'infinity' ? s.complimentaryUntil(planDate(plan.complimentary_until, now)) : s.complimentary };
    case 'subscribed': {
      // 095's notes keep their place in the card: a failed renewal first, then two subscribers.
      if (plan.subscriptions.some((x) => x.status === 'grace')) return { tone: 'warn', title: s.subscribedTitle, body: s.grace };
      if (plan.subscriptions.length > 1) return { tone: 'sage', title: s.subscribedTitle, body: s.both };
      const first = plan.subscriptions[0];
      const renews = first?.expires_at ? planDate(first.expires_at, now) : null;
      const body = renews === null ? undefined : first?.member_name ? s.subscribedBy(first.member_name, renews) : s.subscribedRenews(renews);
      return { tone: 'sage', title: s.subscribedTitle, body };
    }
  }
}

const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '?';

/**
 * Menu › Plan (spec 102, OC-Plan, OC-PlanSubscribed, OC-PlanEnded): the plan and the subscription on
 * one page. The status card, then the price card (free time and ended) whose Subscribe opens Apple's
 * sheet right here, or the subscriptions with Manage subscription for the one who pays; the Founders'
 * circle (or joining it); Apple's terms last. Beside the Menu pane from 960, the price card sits to the
 * right of the rest (OC-MenuSplit-Plan). A refused write opens it as a sheet (`plan_sheet`).
 */
export function PlanPage(props: PlanPageProps) {
  const { plan, loadFailed, surface, source, canBuy, price, onSubscribe, onRestore, onManage, founder, onLeaveFounders, joinFounders = null, members, offline = false, appStoreUrl, openUrl, onClose, tracker, now = new Date() } = props;
  const toast = useToast();
  const frame = useSettingsFrame();
  const sheet = surface === 'plan_sheet';
  const [busy, setBusy] = useState<'subscribe' | 'restore' | null>(null);
  // Only while our server checks: a screen over Apple's purchase sheet keeps it from showing (spec 095, seen on TestFlight).
  const [checking, setChecking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useFailureToast(loadFailed && s.loadFailed);

  const selling = plan !== null && plan.can_buy && (plan.state === 'free' || plan.state === 'read_only');
  // 095's paywall_viewed: once, when the price shows.
  const viewed = useRef(false);
  useEffect(() => {
    if (!selling || viewed.current) return;
    viewed.current = true;
    tracker.track('paywall_viewed', { source, surface });
  }, [selling, source, surface, tracker]);

  // The sheet closes first, then says how it went: on the iPhone it is a full-screen layer, and a
  // message shown under it stayed hidden (spec 095). The page says it where it is.
  const say = (message: Message, close: boolean) => {
    if (close) onClose();
    toast.show(message);
  };

  const subscribe = async () => {
    setBusy('subscribe');
    const result = await onSubscribe(() => setChecking(true)).catch(() => 'failed' as const);
    setChecking(false);
    setBusy(null);
    // Cancelled in Apple's sheet: nothing to say.
    if (result !== 'cancelled') say(BUY_MESSAGES[result], sheet);
  };

  const restore = async () => {
    setBusy('restore');
    const result = await onRestore(() => setChecking(true)).catch(() => 'none' as const);
    setChecking(false);
    setBusy(null);
    tracker.track('restore_purchases_tapped', { found: result === 'found', surface });
    say(restoreMessage(result), sheet);
  };

  const manage = () => {
    tracker.track('plan_manage_opened', {});
    onManage();
  };

  const leave = async () => {
    setLeaving(false);
    const days = await onLeaveFounders();
    if (days === null) return toast.show({ text: strings.settings.family.actionFailed, tone: 'warn' });
    tracker.track('founders_left', { days_in_circle: days });
  };

  const body = plan ? renderBody() : null;
  function renderBody() {
    if (!plan) return null;
    const mine = plan.subscriptions.find((x) => x.mine) ?? null;
    const restoreLink = (
      <View className="items-center">
        <Link label={busy === 'restore' ? p.restoring : s.restore} onPress={() => void restore()} disabled={busy !== null} />
      </View>
    );
    const priceCard = selling ? (
      <PriceCard price={price} perMonth={p.perMonth} loadingLabel={p.priceLoading} benefits={BENEFITS}>
        {canBuy ? (
          <>
            <Button label={busy === 'subscribe' ? p.subscribing : s.subscribe} size="lg" block onPress={() => void subscribe()} disabled={busy !== null || !price} />
            {plan.state === 'free' ? (
              <Text size={14} weight="700" color="ink-muted" align="center">
                {s.early(planDate(plan.free_until, now))}
              </Text>
            ) : null}
            {restoreLink}
          </>
        ) : (
          // FR-008: the web buys nothing; the iPhone app does.
          <View className="gap-8">
            <Text size={18} weight="900" role="heading" aria-level={2}>
              {s.webTitle}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {s.webBody}
            </Text>
            {appStoreUrl ? <Link label={s.appStore} onPress={() => openUrl(appStoreUrl)} /> : null}
          </View>
        )}
      </PriceCard>
    ) : null;

    const subscriptions =
      plan.subscriptions.length > 0 ? (
        <SettingsGroup title={s.subscriptions}>
          <ListGroup>
            {plan.subscriptions.map((sub, i) => {
              const name = sub.member_name ?? s.someone;
              const renews = sub.expires_at ? planDate(sub.expires_at, now) : null;
              const line = sub.status === 'grace' ? s.retrying : renews ? (price ? s.subscriptionLine(price, renews) : s.renews(renews)) : undefined;
              const color = members.find((m) => m.display_name === sub.member_name)?.color ?? 'removed';
              return (
                <ListRow
                  key={`${name}-${i}`}
                  title={s.subscription(name)}
                  sub={line}
                  subTone={sub.status === 'grace' ? 'warn' : undefined}
                  leading={{ kind: 'avatar', initial: initial(name), color }}
                  last={i === plan.subscriptions.length - 1}
                />
              );
            })}
          </ListGroup>
        </SettingsGroup>
      ) : null;

    // FR-004: Manage subscription for the one who pays, on the iPhone; Restore purchases for everyone there.
    const manageActions =
      !selling && canBuy ? (
        <View className="gap-10">
          {mine ? <Button label={s.manage} block onPress={manage} /> : null}
          {restoreLink}
          {mine && mine.member_name ? (
            <Text size={13} weight="700" color="ink-muted" className="px-4">
              {s.manageNote(mine.member_name)}
            </Text>
          ) : null}
        </View>
      ) : null;

    // FR-006, spec 080: founders see theirs (gone once they leave), others the way in while places are left.
    const founders = founder ? (
      <SettingsGroup title={s.foundersHeading} hint={s.foundersHint}>
        <ListGroup>
          <ListRow title={s.foundersTitle} sub={s.foundersSub(FOUNDERS_MAX_FREE_MONTHS)} leading={{ kind: 'icon', icon: 'sparkle' }} />
          <ListRow title={s.foundersLeave} danger disabled={offline} onPress={() => setLeaving(true)} last />
        </ListGroup>
      </SettingsGroup>
    ) : (
      joinFounders
    );

    // FR-007: Apple's terms, always.
    const legal = (
      <View className="gap-4">
        <Text size={13} weight="600" color="ink-muted">
          {p.legal}
        </Text>
        <View className="flex-row flex-wrap items-center gap-8">
          <Link label={p.terms} size={13} onPress={() => openUrl(TERMS_URL)} />
          <Text size={13} weight="800" color="ink-muted" aria-hidden>
            ·
          </Text>
          <Link label={p.privacy} size={13} onPress={() => openUrl(PRIVACY_URL)} />
        </View>
      </View>
    );

    const statusCard = <PlanStatusCard {...status(plan, now)} />;
    // OC-MenuSplit-Plan: beside the Menu pane, the price card on the right of the rest.
    if (frame.split && !frame.sub && !sheet && priceCard) {
      return (
        <View testID="plan-columns" className="flex-row items-start gap-20">
          <View className="min-w-0 flex-1 basis-0 gap-16">
            {statusCard}
            {subscriptions}
            {founders}
            {legal}
          </View>
          <View className="min-w-0 flex-1 basis-0">{priceCard}</View>
        </View>
      );
    }
    return (
      <>
        {statusCard}
        {priceCard}
        {subscriptions}
        {manageActions}
        {founders}
        {legal}
      </>
    );
  }

  const overlays: ReactNode = (
    <>
      {/* Our server's check after Apple's sheet: seconds in which leaving would lose the confirmation. */}
      <WaitingOverlay visible={checking} title={busy === 'restore' ? p.waitingRestore : p.waitingSubscribe} body={p.waitingBody} />
      {leaving ? (
        <Dialog
          visible
          icon="warning"
          title={s.foundersLeaveTitle}
          body={s.foundersLeaveBody}
          confirmLabel={s.foundersLeaveConfirm}
          cancelLabel={s.foundersStay}
          onConfirm={() => void leave()}
          onCancel={() => setLeaving(false)}
        />
      ) : null}
    </>
  );

  if (sheet) {
    // FR-005: from a refused write, over the screen it came from (a card from 600, full screen on a phone).
    return (
      <PushedScreen card topBar={{ back: { label: p.close, onPress: onClose, icon: 'close' }, title: s.title, titleLabel: scopedTitle(s.title, 'family') }}>
        <ScopeTag scope="family" label={strings.settings.scope.family} />
        {body}
        {overlays}
      </PushedScreen>
    );
  }
  return (
    <SettingsPage title={s.title} scope="family" backLabel={s.back} onBack={onClose}>
      {body}
      {overlays}
    </SettingsPage>
  );
}
