import { useState } from 'react';
import { View } from 'react-native';
import type { MyPlan } from '@cocon/schemas';
import { Button, Callout, Card, Link, ListGroup, ListRow, Overline, PushedScreen, Text } from '@cocon/ui';
import { mySubscription, planDate } from '../../lib/plan-words';
import type { RestoreResult } from '../../lib/store';
import { useFailureToast, useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { restoreMessage } from '../plan/messages';
import { useSettingsBack } from './settings-frame';

const s = strings.plan;

export interface PlanSettingsProps {
  plan: MyPlan | null;
  loadFailed: boolean;
  /** False on the web: no buying here, "Subscribe from the iPhone app" instead. */
  canBuy: boolean;
  onSubscribe: () => void;
  /** True when a live subscription was found. */
  onRestore: () => Promise<RestoreResult>;
  onManage: () => void;
  appStoreUrl?: string;
  openUrl: (url: string) => void;
  onBack: () => void;
  now?: Date;
}

/** The plan's state and its date (FR-011): "Free until January 3", "Subscribed by Alex · renews January 3"… */
function headline(plan: MyPlan, now: Date): { title: string; body?: string } {
  switch (plan.state) {
    case 'free':
      return { title: s.freeUntil(planDate(plan.free_until, now)), body: s.freeBody };
    case 'subscribed': {
      const first = plan.subscriptions[0];
      const renews = first?.expires_at ? planDate(first.expires_at, now) : '';
      return { title: first?.member_name ? s.subscribedBy(first.member_name, renews) : s.subscribed(renews) };
    }
    case 'complimentary':
      return { title: plan.complimentary_until && plan.complimentary_until !== 'infinity' ? s.complimentaryUntil(planDate(plan.complimentary_until, now)) : s.complimentary };
    case 'read_only':
      return { title: s.readOnly, body: s.readOnlyBody };
  }
}

/** Spec 095 FR-011: Menu › Plan (not drawn). */
export function PlanSettings({ plan, loadFailed, canBuy, onSubscribe, onRestore, onManage, appStoreUrl, openUrl, onBack, now = new Date() }: PlanSettingsProps) {
  const toast = useToast();
  const [restoring, setRestoring] = useState(false);
  useFailureToast(loadFailed && s.loadFailed);
  const mine = mySubscription(plan ?? undefined);
  const head = plan ? headline(plan, now) : null;

  const restore = async () => {
    setRestoring(true);
    const result = await onRestore().catch(() => 'none' as const);
    setRestoring(false);
    toast.show(restoreMessage(result));
  };

  const back = useSettingsBack({ label: s.back, onPress: onBack });
  return (
    <PushedScreen className="gap-18" topBar={{ back, title: s.title }}>
      {plan && head ? (
        <>
          <Card tone={plan.state === 'read_only' ? 'warn' : 'soft'}>
            <View className="gap-6">
              <Text size={20} weight="900" role="heading" aria-level={2}>
                {head.title}
              </Text>
              {head.body ? (
                <Text size={15} weight="600" color="ink-muted">
                  {head.body}
                </Text>
              ) : null}
            </View>
          </Card>

          {plan.subscriptions.some((x) => x.status === 'grace') ? <Callout variant="warn" text={s.grace} /> : null}
          {plan.subscriptions.length > 1 ? <Callout variant="info" text={s.both} /> : null}
          {plan.state === 'free' && plan.can_buy && canBuy ? <Callout variant="info" text={s.early(planDate(plan.free_until, now))} /> : null}

          {plan.subscriptions.length > 0 ? (
            <View className="gap-6">
              <Overline>{s.subscriptions}</Overline>
              <ListGroup>
                {plan.subscriptions.map((sub, i) => (
                  <ListRow
                    key={`${sub.member_name ?? ''}-${i}`}
                    title={s.subscription(sub.member_name ?? s.someone)}
                    sub={sub.status === 'grace' ? s.retrying : sub.expires_at ? s.renews(planDate(sub.expires_at, now)) : undefined}
                    subTone={sub.status === 'grace' ? 'warn' : undefined}
                    last={i === plan.subscriptions.length - 1}
                  />
                ))}
              </ListGroup>
            </View>
          ) : null}

          {canBuy ? (
            <View className="gap-12">
              {plan.can_buy ? <Button label={s.subscribe} block onPress={onSubscribe} /> : null}
              {mine ? <Button variant="outline" label={s.manage} block onPress={onManage} /> : null}
              <View className="items-center">
                <Link label={restoring ? strings.paywall.restoring : s.restore} onPress={() => void restore()} disabled={restoring} />
              </View>
            </View>
          ) : plan.can_buy && plan.state !== 'subscribed' ? (
            <Card tone="soft">
              <View className="gap-8">
                <Text size={18} weight="900" role="heading" aria-level={2}>
                  {s.webTitle}
                </Text>
                <Text size={15} weight="600" color="ink-muted">
                  {s.webBody}
                </Text>
                {appStoreUrl ? <Link label={s.appStore} onPress={() => openUrl(appStoreUrl)} /> : null}
              </View>
            </Card>
          ) : null}
        </>
      ) : null}
    </PushedScreen>
  );
}
