import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { todayIn } from '@cocon/calendar';
import { loadList, setGiftListSettings, updateList } from '@cocon/data';
import { ListSettingsSheet } from '../../../components/lists/ListSettingsSheet';
import { useDeleteList } from '../../../components/lists/use-lists';
import { useCalendarDisplay } from '../../../lib/calendar-prefs';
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
  const { state, client, tracker } = useSession();
  const { prefs } = useCalendarDisplay();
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
            if (list.data?.type === 'gift') tracker.track('gift_list_settings_changed', { field: change.name !== undefined ? 'name' : 'visibility' });
          } finally {
            void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
          }
        }}
        gift={
          list.data.type === 'gift'
            ? {
                today: todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone),
                weekStartsOn: prefs.weekStartsOn,
                onChange: async (patch, field) => {
                  try {
                    await setGiftListSettings(client, list.data?.id ?? '', patch);
                    tracker.track('gift_list_settings_changed', { field });
                  } finally {
                    void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
                  }
                },
                onWays: () => router.push(`/lists/${list.data?.id}/chip-in` as Href),
              }
            : undefined
        }
        onDelete={() => {
          if (list.data) del.ask(list.data);
        }}
      />
      {del.dialog}
    </>
  );
}
