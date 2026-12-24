import { useState } from 'react';
import { View } from 'react-native';
import { dateLabel } from '@cocon/calendar';
import { CHIP_IN_APPS, ChipInApp, formatPrice, giftListSettings } from '@cocon/schemas';
import type { GiftActivity, StoredList } from '@cocon/data';
import { Button, Card, Dialog, Text } from '@cocon/ui';
import { getLanguage, strings } from '../../strings';

const t = strings.lists.gifts.guests;

export interface GiftGuestsProps {
  list: StoredList;
  /** This gift's claim and chip-ins (already its own). */
  activity: GiftActivity;
  online: boolean;
  onFree: (claimId: string) => Promise<void>;
  onRemove: (chipInId: string) => Promise<void>;
}

/**
 * What guests did with a gift, on Edit gift (spec 108 FR-010): "Taken" with, once the date has passed
 * or the list is closed, who, their contact, tracking and note; the chip-ins with amount, app and name.
 * "Free this gift" and "Remove this part" each ask first. Nothing here decides what's hidden: the
 * database's views do (FR-009, SC-003).
 */
export function GiftGuests({ list, activity, online, onFree, onRemove }: GiftGuestsProps) {
  const [asking, setAsking] = useState<{ kind: 'free' | 'remove'; id: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const claim = activity.claims[0];
  if (!claim && activity.chipIns.length === 0) return null;
  const settings = giftListSettings(list.settings);
  const language = getLanguage();
  const hidden = [claim, ...activity.chipIns].some((x) => x && !x.revealed);
  const appName = (app: string) => {
    const known = ChipInApp.safeParse(app);
    return known.success ? CHIP_IN_APPS[known.data].name : app;
  };
  const line = (label: string, value: string | null) =>
    value ? (
      <View className="gap-2">
        <Text size={13} weight="800" color="ink-muted">
          {label}
        </Text>
        <Text size={15} weight="700" selectable>
          {value}
        </Text>
      </View>
    ) : null;

  const confirm = async () => {
    if (!asking) return;
    setBusy(true);
    try {
      if (asking.kind === 'free') await onFree(asking.id);
      else await onRemove(asking.id);
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  return (
    <View className="gap-8">
      <Text variant="overline" color="ink-muted" uppercase role="heading" aria-level={2}>
        {t.title}
      </Text>
      {hidden && settings.event_date ? <Text color="ink-muted">{t.hidden(dateLabel(settings.event_date))}</Text> : null}
      {claim ? (
        <Card>
          <Text size={16} weight="900">
            {strings.lists.gifts.takenTag}
          </Text>
          <Text color="ink-muted">{claim.status === 'held' ? t.held : t.ordered}</Text>
          {claim.guest_name ? (
            <Text size={15} weight="800">
              {t.by(claim.guest_name)}
            </Text>
          ) : null}
          {line(t.contact, claim.guest_contact)}
          {line(t.tracking, claim.tracking)}
          {line(t.message, claim.message)}
          <Button label={t.free} variant="danger-outline" size="sm" block disabled={!online || busy} onPress={() => setAsking({ kind: 'free', id: claim.id })} />
        </Card>
      ) : null}
      {activity.chipIns.length > 0 ? (
        <Card>
          <Text size={16} weight="900">
            {t.chipIns}
          </Text>
          {activity.chipIns.map((c) => {
            const amount = formatPrice(c.amount_cents, c.currency, language);
            return (
              <View key={c.id} className="gap-6">
                <Text size={15} weight="800">
                  {t.chipIn(amount, appName(c.way_app), c.guest_name)}
                </Text>
                {line(t.contact, c.guest_contact)}
                {line(t.message, c.message)}
                <Button label={t.remove} aria-label={t.removeLabel(amount)} variant="danger-outline" size="sm" disabled={!online || busy} onPress={() => setAsking({ kind: 'remove', id: c.id })} />
              </View>
            );
          })}
        </Card>
      ) : null}
      <Dialog
        visible={asking !== null}
        title={asking?.kind === 'remove' ? t.removeTitle : t.freeTitle}
        body={asking?.kind === 'remove' ? t.removeBody : t.freeBody}
        confirmLabel={asking?.kind === 'remove' ? t.removeConfirm : t.freeConfirm}
        onConfirm={() => void confirm()}
        cancelLabel={t.cancel}
        onCancel={() => setAsking(null)}
      />
    </View>
  );
}
