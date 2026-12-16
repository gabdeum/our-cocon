import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { loadList, updateList } from '@cocon/data';
import { ListSettingsSheet } from '../../../components/lists/ListSettingsSheet';
import { useDeleteList } from '../../../components/lists/use-lists';
import { listKey, listsKey } from '../../../lib/lists';
import { useOnline } from '../../../lib/online';
import { useSession } from '../../../lib/session';

/**
 * /lists/[id]/settings (spec 105 FR-008): List settings, a sheet over the list or over Lists (the
 * row's ⋮). `?from=page`: opened from the list's own top bar.
 */
export default function ListSettingsRoute() {
  const params = useLocalSearchParams<{ id: string; from?: string }>();
  const id = z.uuid().safeParse(params.id).data ?? null;
  const { state, client } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', id ?? ''), queryFn: () => (id ? loadList(client, id) : null), enabled: familyId !== null && id !== null });
  const del = useDeleteList(() => router.dismissTo('/lists' as Href));
  if (state.status !== 'ready' || !list.data) return null;
  const close = () => (router.canGoBack() ? router.back() : router.replace(`/lists/${list.data?.id}` as Href));
  return (
    <>
      <ListSettingsSheet
        list={list.data}
        me={state.userId}
        online={online}
        onClose={close}
        onEdit={() => {
          const page = `/lists/${list.data?.id}?edit=settings` as Href;
          if (params.from === 'page') router.dismissTo(page);
          else router.replace(page);
        }}
        onChange={async (change) => {
          try {
            await updateList(client, list.data?.id ?? '', change);
          } finally {
            void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
          }
        }}
        onDelete={() => {
          if (list.data) del.ask(list.data);
        }}
      />
      {del.dialog}
    </>
  );
}
