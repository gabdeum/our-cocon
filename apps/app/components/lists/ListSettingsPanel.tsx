import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { todayIn } from '@cocon/calendar';
import { loadList, setGiftListSettings, updateList } from '@cocon/data';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { listKey, listsKey } from '../../lib/lists';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { ListSettingsSheet } from './ListSettingsSheet';
import { useDeleteList } from './use-lists';

export interface ListSettingsPanelProps {
  id: string | null;
  onClose: () => void;
  /**
   * Leaves the sheet for another screen (Edit, Ways to chip in, after Delete): the route's sheet goes
   * at once; the page in the list menu's place closes the menu first, then goes.
   */
  leave: (go: () => void) => void;
  /** Opened from the list's own top bar (`?from=page`): Edit goes back to it. */
  fromPage?: boolean;
  /** False while a screen pushed from it is on top (the route's sheet; see ListSettingsSheet). */
  visible?: boolean;
  /** Once the route's sheet has gone from the screen: what `leave` waits for. */
  onDismissed?: () => void;
}

/**
 * Spec 105 FR-008: List settings. The sheet of /lists/[id]/settings, and the page that takes the
 * list menu's place (sheet to sheet).
 */
export function ListSettingsPanel({ id, onClose, leave, fromPage = false, visible = true, onDismissed }: ListSettingsPanelProps) {
  const { state, client, tracker } = useSession();
  const { prefs } = useCalendarDisplay();
  const queryClient = useQueryClient();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', id ?? ''), queryFn: () => (id ? loadList(client, id) : null), enabled: familyId !== null && id !== null });
  const del = useDeleteList(() => leave(() => router.dismissTo('/lists' as Href)));
  if (state.status !== 'ready' || !list.data) return null;
  return (
    <>
      <ListSettingsSheet
        list={list.data}
        me={state.userId}
        online={online}
        visible={visible}
        onDismissed={onDismissed}
        onClose={onClose}
        onEdit={() => {
          const page = `/lists/${list.data?.id}?edit=settings` as Href;
          leave(() => (fromPage ? router.dismissTo(page) : router.replace(page)));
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
                onWays: () => leave(() => router.push(`/lists/${list.data?.id}/chip-in` as Href)),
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
