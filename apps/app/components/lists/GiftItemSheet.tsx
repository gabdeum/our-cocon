import { Linking, View } from 'react-native';
import type { StoredGift } from '@cocon/data';
import { BottomSheet, Button, GiftThumb, Tag, Text } from '@cocon/ui';
import { giftPrice } from '../../lib/gifts';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { shopLabel } from '../shared/GiftGiveSheet';

const g = strings.lists.gifts;

export interface GiftItemSheetProps {
  gift: StoredGift;
  visible: boolean;
  photoUri?: string;
  /** The note is for guests (gift list mode), or the family's own. */
  giftMode: boolean;
  /** "Taken" or "Taken by Eva", as on the card. */
  taken?: string;
  /** "$45 of $180", as on the card. */
  progress?: string;
  online: boolean;
  /** Left out for a followed list's item (spec 115). */
  onEdit?: () => void;
  onDelete?: () => void;
  onClose: () => void;
  onDismissed: () => void;
}

/**
 * The family's sheet for an item, opened by tapping it (spec 113 FR-010; OC-GiftItem): the look of
 * the guest's (GiftGiveSheet), with "See it on {shop}" when it has a link, Edit item and Delete item.
 */
export function GiftItemSheet({ gift, visible, photoUri, giftMode, taken, progress, online, onEdit, onDelete, onClose, onDismissed }: GiftItemSheetProps) {
  const toast = useToast();
  const { shop_url: url } = gift;
  const shop = url ? shopLabel(gift) : gift.shop_name;
  return (
    <BottomSheet
      visible={visible}
      title={gift.name}
      lead={[giftPrice(gift), shop].filter(Boolean).join(' · ') || undefined}
      leading={<GiftThumb photoUri={photoUri} />}
      closeLabel={strings.giftGuest.close}
      onClose={onClose}
      onDismissed={onDismissed}
      closeButton
    >
      {taken || progress ? (
        <View className="flex-row flex-wrap items-center gap-10">
          {taken ? <Tag label={taken} tone="ink" /> : null}
          {progress ? (
            <Text size={14} weight="800" color="olive-deep">
              {progress}
            </Text>
          ) : null}
        </View>
      ) : null}
      {gift.note.trim() ? (
        <View className="gap-2 rounded-md bg-surface-soft px-14 py-10">
          <Text variant="overline" color="ink-muted" uppercase>
            {giftMode ? g.form.note : g.form.notePlain}
          </Text>
          <Text size={15} weight="600">
            {gift.note}
          </Text>
        </View>
      ) : null}
      <View className="gap-8">
        {url ? (
          <Button
            label={strings.giftGuest.seeOn(shopLabel(gift))}
            variant="olive"
            icon="external"
            block
            onPress={() => void Linking.openURL(url).catch(() => toast.show({ text: strings.notes.linkFailed, tone: 'warn' }))}
          />
        ) : null}
        {onEdit ? <Button label={g.form.editTitle} variant="soft" icon="edit" block onPress={onEdit} /> : null}
        {onDelete ? <Button label={g.form.delete} variant="danger-outline" icon="trash" block onPress={onDelete} disabled={!online} /> : null}
      </View>
    </BottomSheet>
  );
}
