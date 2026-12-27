import { useQueryClient } from '@tanstack/react-query';
import { deleteGift } from '@cocon/data';
import { giftNamesKey, giftsKey } from '../../lib/gifts';
import { listsKey } from '../../lib/lists';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const f = strings.lists.gifts.form;

/** What to refetch once a list's gifts changed: the list, the Lists tab's counts and its search. */
export function useRefreshGifts(familyId: string | null, listId: string | null): () => void {
  const queryClient = useQueryClient();
  return () => {
    if (!familyId || !listId) return;
    void queryClient.invalidateQueries({ queryKey: giftsKey(familyId, listId) });
    void queryClient.invalidateQueries({ queryKey: giftNamesKey(familyId) });
    void queryClient.invalidateQueries({ queryKey: listsKey(familyId) });
  };
}

/** Deletes a gift, with Undo in the toast (spec 107): soft, the nightly job removes it 30 days later. */
export function useDeleteGift(familyId: string | null, listId: string | null): (giftId: string, onDeleted?: () => void) => Promise<void> {
  const { client } = useSession();
  const toast = useToast();
  const refresh = useRefreshGifts(familyId, listId);
  return async (giftId, onDeleted) => {
    try {
      await deleteGift(client, giftId);
    } catch {
      toast.show({ text: f.deleteFailed, tone: 'warn' });
      return;
    }
    refresh();
    onDeleted?.();
    toast.show({
      text: f.deleted,
      undoFailed: f.undoFailed,
      onUndo: async () => {
        await deleteGift(client, giftId, false);
        refresh();
      },
    });
  };
}
