import { useState } from 'react';
import { View } from 'react-native';
import { PRIVACY_URL, TERMS_URL } from '@cocon/schemas';
import { Button, Card, Link, ListGroup, ListRow, PushedScreen, Text, WaitingOverlay, type IconName } from '@cocon/ui';
import type { BuyResult, RestoreResult } from '../../lib/store';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { restoreMessage, type Message } from './messages';

const p = strings.paywall;
const ICONS: readonly IconName[] = ['people', 'calendar', 'sparkle'];
const BUY_MESSAGES: Record<Exclude<BuyResult, 'cancelled'>, Message> = {
  subscribed: { text: p.subscribed },
  failed: { text: p.failed, tone: 'warn' },
  noPurchase: { text: p.noPurchase, tone: 'warn' },
  unverified: { text: p.unverified, tone: 'warn' },
  otherAccount: { text: p.otherAccount, tone: 'warn' },
};

export interface PaywallProps {
  /** False on the web: the benefits, then "Subscribe from the iPhone app". */
  canBuy: boolean;
  /** StoreKit's localized price; null while it loads. */
  price: string | null;
  /** Calls `onChecking` once Apple's sheet has closed with a purchase: the waiting screen shows from then. */
  onSubscribe: (onChecking: () => void) => Promise<BuyResult>;
  /** `onChecking` as for `onSubscribe`. */
  onRestore: (onChecking: () => void) => Promise<RestoreResult>;
  /** Where the web sends people for the iPhone app; hidden while empty (FR-011). */
  appStoreUrl?: string;
  openUrl: (url: string) => void;
  onClose: () => void;
}

/**
 * Spec 095 FR-012: "Keep your Cocon going" (not drawn). Three benefits, the App Store's price for the
 * whole family, Subscribe and Restore purchases, and the terms Apple asks for under them. Opened when a
 * write is refused, from the banners and from Menu › Plan.
 */
export function Paywall({ canBuy, price, onSubscribe, onRestore, appStoreUrl, openUrl, onClose }: PaywallProps) {
  const toast = useToast();
  const [busy, setBusy] = useState<'subscribe' | 'restore' | null>(null);
  // Only while our server checks: a screen over Apple's purchase sheet keeps it from showing (seen on TestFlight).
  const [checking, setChecking] = useState(false);
  // Every outcome but a cancel closes the paywall, then says how it went: on the iPhone the paywall
  // is a full-screen layer, and a message shown under it stayed hidden (seen on TestFlight).
  const closeAndSay = (message: Message) => {
    onClose();
    toast.show(message);
  };

  const subscribe = async () => {
    setBusy('subscribe');
    const result = await onSubscribe(() => setChecking(true)).catch(() => 'failed' as const);
    setChecking(false);
    setBusy(null);
    // Cancelled in Apple's sheet: nothing to say, and the paywall stays.
    if (result !== 'cancelled') closeAndSay(BUY_MESSAGES[result]);
  };

  const restore = async () => {
    setBusy('restore');
    const result = await onRestore(() => setChecking(true)).catch(() => 'none' as const);
    setChecking(false);
    setBusy(null);
    closeAndSay(restoreMessage(result));
  };

  return (
    <PushedScreen className="gap-18" topBar={{ back: { label: p.close, onPress: onClose, icon: 'close' } }}>
      <Text variant="displayLg" role="heading" aria-level={1}>
        {p.title}
      </Text>
      <ListGroup>
        {p.benefits.map((benefit, i) => (
          <ListRow key={benefit} title={benefit} leading={{ kind: 'icon', icon: ICONS[i] ?? 'check' }} last={i === p.benefits.length - 1} />
        ))}
      </ListGroup>

      {canBuy ? (
        <>
          <Card tone="soft">
            <View className="gap-4" aria-live="polite">
              {price ? (
                <>
                  <Text size={28} weight="900">
                    {price}
                  </Text>
                  <Text size={15} weight="700" color="ink-muted">
                    {p.perMonth}
                  </Text>
                </>
              ) : (
                <Text size={15} weight="700" color="ink-muted">
                  {p.priceLoading}
                </Text>
              )}
            </View>
          </Card>
          <Button label={busy === 'subscribe' ? p.subscribing : p.subscribe} block onPress={() => void subscribe()} disabled={busy !== null || !price} />
          <View className="items-center">
            <Link label={busy === 'restore' ? p.restoring : p.restore} onPress={() => void restore()} disabled={busy !== null} />
          </View>
          <Text size={13} weight="600" color="ink-muted">
            {p.legal}
          </Text>
          <View className="flex-row flex-wrap justify-center gap-16">
            <Link label={p.terms} size={13} onPress={() => openUrl(TERMS_URL)} />
            <Link label={p.privacy} size={13} onPress={() => openUrl(PRIVACY_URL)} />
          </View>
        </>
      ) : (
        <Card tone="soft">
          <View className="gap-8">
            <Text size={18} weight="900" role="heading" aria-level={2}>
              {p.webTitle}
            </Text>
            <Text size={15} weight="600" color="ink-muted">
              {p.webBody}
            </Text>
            {appStoreUrl ? <Link label={p.appStore} onPress={() => openUrl(appStoreUrl)} /> : null}
          </View>
        </Card>
      )}
      {/* Our server's check after Apple's sheet: seconds in which leaving would lose the confirmation. */}
      <WaitingOverlay visible={checking} title={busy === 'restore' ? p.waitingRestore : p.waitingSubscribe} body={p.waitingBody} />
    </PushedScreen>
  );
}
