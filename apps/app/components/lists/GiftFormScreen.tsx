import * as Clipboard from 'expo-clipboard';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { giftListSettings, listTags } from '@cocon/schemas';
import { createGift, deleteGift, freeGiftClaim, loadGiftActivity, loadGifts, loadList, removeGiftChipIn, updateGift } from '@cocon/data';
import { View } from 'react-native';
import { Text } from '@cocon/ui';
import { fetchGiftPreview, giftActivityKey, giftNamesKey, giftsKey, newGiftPhotoPath, prepareShopPhoto, removeGiftPhotos, uploadGiftPhoto, useGiftPhotoUrls } from '../../lib/gifts';
import { listKey, listsKey } from '../../lib/lists';
import { useOnline } from '../../lib/online';
import { onPhotoPasted, pastePhoto } from '../../lib/pasted-photo';
import { pickPhoto, preparePhoto } from '../../lib/recipe-photo';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { GiftForm } from './GiftForm';
import { GiftGuests } from './GiftGuests';

const f = strings.lists.gifts.form;

/**
 * /lists/[id]/gifts/new and /lists/[id]/gifts/[giftId] (spec 107 FR-004–FR-006): Add a gift and
 * Edit gift, full screen on a phone and a centred card from 600. Delete is soft, with Undo; the
 * nightly job removes it (and its photo) 30 days later.
 */
export function GiftFormScreen({ listId, giftId }: { listId: string | null; giftId?: string | null }) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const enabled = familyId !== null && listId !== null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', listId ?? ''), queryFn: () => (listId ? loadList(client, listId) : null), enabled });
  const gifts = useQuery({ queryKey: giftsKey(familyId ?? '', listId ?? ''), queryFn: () => loadGifts(client, listId ?? ''), enabled });
  const gift = giftId === undefined ? undefined : gifts.data?.find((g) => g.id === giftId);
  // Spec 108 FR-010: what guests did, through the views that keep the surprise.
  const activity = useQuery({ queryKey: giftActivityKey(familyId ?? '', listId ?? ''), queryFn: () => loadGiftActivity(client, listId ?? ''), enabled: enabled && giftId !== undefined });
  const photoUrls = useGiftPhotoUrls(client, familyId, [gift?.photo_path]);
  if (!familyId || !listId) return null;
  const close = () => (router.canGoBack() ? router.back() : router.replace(`/lists/${listId}` as Href));
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: giftsKey(familyId, listId) });
    void queryClient.invalidateQueries({ queryKey: giftNamesKey(familyId) });
    void queryClient.invalidateQueries({ queryKey: listsKey(familyId) });
  };
  if (!list.data || (giftId !== undefined && !gifts.data)) return null;
  if (list.data.type !== 'gift' || (giftId !== undefined && !gift)) {
    return (
      <View className="flex-1 items-center justify-center bg-surface-page p-24">
        <Text size={17} weight="900" align="center">
          {f.notFound}
        </Text>
      </View>
    );
  }
  return (
    <GiftForm
      // A new key once the gift loads, so the fields start from it.
      key={gift?.id ?? 'new'}
      list={list.data}
      gift={gift}
      tags={listTags(gifts.data ?? [])}
      photoUri={gift?.photo_path ? photoUrls[gift.photo_path] : undefined}
      tracker={tracker}
      online={online}
      io={{
        preview: (url) => fetchGiftPreview(client, url),
        shopPhoto: (url) => prepareShopPhoto(client, url),
        pickPhoto,
        pastePhoto: () => pastePhoto(client),
        onPhotoPasted,
        preparePhoto,
        newPath: () => newGiftPhotoPath(familyId, listId),
        upload: (path, bytes) => uploadGiftPhoto(client, path, bytes),
        remove: (paths) => removeGiftPhotos(client, paths),
        paste: () => Clipboard.getStringAsync(),
      }}
      save={async (input) => {
        if (gift) await updateGift(client, gift.id, input);
        else await createGift(client, familyId, listId, input);
        refresh();
      }}
      onDelete={
        gift
          ? () => {
              void deleteGift(client, gift.id)
                .then(() => {
                  refresh();
                  close();
                  toast.show({
                    text: f.deleted,
                    undoFailed: f.undoFailed,
                    onUndo: async () => {
                      await deleteGift(client, gift.id, false);
                      refresh();
                    },
                  });
                })
                .catch(() => toast.show({ text: f.deleteFailed, tone: 'warn' }));
            }
          : undefined
      }
      onClose={close}
      guests={
        gift && activity.data && giftListSettings(list.data.settings).gift_mode ? (
          <GiftGuests
            list={list.data}
            activity={{ claims: activity.data.claims.filter((c) => c.gift_id === gift.id), chipIns: activity.data.chipIns.filter((c) => c.gift_id === gift.id) }}
            online={online}
            onFree={async (claimId) => {
              try {
                if (await freeGiftClaim(client, claimId)) tracker.track('gift_claim_released', { reason: 'family' });
              } catch {
                toast.show({ text: strings.lists.gifts.guests.freeFailed, tone: 'warn' });
              }
              await queryClient.invalidateQueries({ queryKey: giftActivityKey(familyId, listId) });
            }}
            onRemove={async (chipInId) => {
              try {
                await removeGiftChipIn(client, chipInId);
              } catch {
                toast.show({ text: strings.lists.gifts.guests.removeFailed, tone: 'warn' });
              }
              await queryClient.invalidateQueries({ queryKey: giftActivityKey(familyId, listId) });
            }}
          />
        ) : undefined
      }
    />
  );
}
