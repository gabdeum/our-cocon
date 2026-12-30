import { useQuery, useQueryClient } from '@tanstack/react-query';
import { loadGuestEdit, undoGuestEdit, type StoredList } from '@cocon/data';
import { listsKey } from '../../lib/lists';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import type { GuestEdit } from './GuestEditLine';

const g = strings.lists.guestEdit;

/** Spec 117 FR-005: the last changes a guest made to a Notes list or a wish list, with their Undo. */
export function useGuestEdit(list: StoredList | null | undefined): GuestEdit | null {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const type = list?.type === 'classic' || list?.type === 'gift' ? list.type : null;
  // Under the table a guest's change writes to, so the family's live messages reload it.
  const root = type === 'gift' ? 'gifts' : 'lists';
  const key = [root, familyId, 'guest-edit', list?.id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => loadGuestEdit(client, list?.id ?? ''),
    enabled: familyId !== null && type !== null && list?.visibility === 'family' && !list.follows_source,
  });
  const edit = query.data;
  if (!edit || !type || !familyId) return null;
  return {
    id: edit.id,
    editedAt: edit.edited_at,
    undo: async (force) => {
      let result: Awaited<ReturnType<typeof undoGuestEdit>>;
      try {
        result = await undoGuestEdit(client, edit.id, force);
      } catch {
        toast.show({ text: g.failed, tone: 'warn' });
        return 'done';
      }
      if (result === 'changed') return 'changed';
      if (result === 'ok') tracker.track('shared_list_edit_undone', { type });
      toast.show({ text: result === 'ok' ? g.undone : g.gone });
      await Promise.all([queryClient.invalidateQueries({ queryKey: listsKey(familyId) }), queryClient.invalidateQueries({ queryKey: ['gifts', familyId] })]);
      return 'done';
    },
  };
}
