import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { createList } from '@cocon/data';
import { NewListSheet } from '../../components/lists/NewListSheet';
import { listsKey, markListOpened } from '../../lib/lists';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';

/** /lists/new (spec 105 FR-007): New list, a sheet over Lists. Creating opens the new list. */
export default function NewListRoute() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  if (state.status !== 'ready') return null;
  return (
    <NewListSheet
      online={online}
      onClose={() => router.back()}
      onCreate={async (input) => {
        const list = await createList(client, state.family.id, input);
        tracker.track('list_created', { type: list.type, visibility: list.visibility });
        void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
        markListOpened(list.id);
        router.replace(`/lists/${list.id}` as Href);
      }}
    />
  );
}
