import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { loadList, setGiftListSettings } from '@cocon/data';
import { ChipInWays } from '../../../components/lists/ChipInWays';
import { listKey, listsKey } from '../../../lib/lists';
import { useOnline } from '../../../lib/online';
import { useSession } from '../../../lib/session';

/** /lists/[id]/chip-in (spec 107 FR-008): Ways to chip in, pushed from List settings. */
export default function ChipInRoute() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = z.uuid().safeParse(params.id).data ?? null;
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', id ?? ''), queryFn: () => (id ? loadList(client, id) : null), enabled: familyId !== null && id !== null });
  const data = id === null ? null : list.data;
  return (
    <ChipInWays
      list={data && data.type === 'gift' ? data : data === undefined ? undefined : null}
      online={online}
      tracker={tracker}
      onBack={() => (router.canGoBack() ? router.back() : router.replace(`/lists/${id}/settings` as Href))}
      save={async (ways) => {
        if (!id || !familyId) return;
        try {
          await setGiftListSettings(client, id, { ways });
        } finally {
          void queryClient.invalidateQueries({ queryKey: listsKey(familyId) });
        }
      }}
    />
  );
}
