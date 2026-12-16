import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { deleteEventNow, deleteList, deleteListNow, deleteReminder, deleteReminderNow, restoreEvent } from '@cocon/data';
import { RecentlyDeleted } from '../../components/settings/RecentlyDeleted';
import { deleteNow, restoreRecipe } from '../../lib/recipe-delete';
import { useDeletedItems, type DeletedItem } from '../../lib/recently-deleted';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { SettingsShell } from '../../components/settings/SettingsShell';

/** /settings/deleted (spec 018; events since 042, reminders since 057, lists since 105): Recently deleted, pushed from the Menu. */
function RecentlyDeletedRouteContent() {
  const { state, client, tracker } = useSession();
  const online = useOnline();
  const queryClient = useQueryClient();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const myMemberId = state.status === 'ready' ? (state.members.find((m) => m.user_id === state.userId)?.id ?? state.me.id) : null;
  const list = useDeletedItems(client, familyId, myMemberId);
  // Every recipe, event, reminder and list query starts with [table, family], so the lists, the calendar and Settings' count refetch.
  const tables = { recipe: 'recipes', event: 'events', reminder: 'reminders', list: 'lists' } as const;
  const refresh = (kind: keyof typeof tables) => queryClient.invalidateQueries({ queryKey: [tables[kind], familyId] });
  const restore = (item: DeletedItem) => {
    if (item.kind === 'recipe') return restoreRecipe(client, item.id);
    if (item.kind === 'event') return restoreEvent(client, item.id);
    if (item.kind === 'list') return deleteList(client, item.id, false);
    return deleteReminder(client, item.id, false);
  };
  const forever = (item: DeletedItem) => {
    if (item.kind === 'recipe') return deleteNow(client, familyId ?? '', item.id);
    if (item.kind === 'event') return deleteEventNow(client, item.id);
    if (item.kind === 'list') return deleteListNow(client, item.id);
    return deleteReminderNow(client, item.id);
  };
  if (state.status !== 'ready') return null;
  return (
    <RecentlyDeleted
      items={list.items}
      members={state.members}
      tracker={tracker}
      failed={list.failed}
      onRetry={() => void list.refetch()}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/menu'))}
      onRestore={async (item) => {
        await restore(item);
        await refresh(item.kind);
      }}
      onDeleteNow={async (item) => {
        await forever(item);
        await refresh(item.kind);
      }}
      readOnly={!online}
    />
  );
}

/** Spec 101: beside the Menu pane from 960. */
export default function RecentlyDeletedRoute() {
  return (
    <SettingsShell page="deleted">
      <RecentlyDeletedRouteContent />
    </SettingsShell>
  );
}
