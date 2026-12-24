import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ListSource, ListType, TitleKind, TMDB_ID } from '@cocon/schemas';
import { addTitle, createList } from '@cocon/data';
import { NewListSheet } from '../../components/lists/NewListSheet';
import { listsKey, markListOpened } from '../../lib/lists';
import { fetchTitleDetails } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

/** `movie:123`, the title to put in the new list. */
function titleToAdd(add: string | undefined) {
  const [kind, id] = (add ?? '').split(':');
  const parsed = { kind: TitleKind.safeParse(kind).data, tmdb_id: TMDB_ID.safeParse(Number(id)).data };
  return parsed.kind && parsed.tmdb_id ? { kind: parsed.kind, tmdb_id: parsed.tmdb_id } : null;
}

/** /lists/new (spec 105 FR-007): New list, a sheet over Lists. Creating opens the new list.
 * Spec 112 FR-008: `?type=movie&add=movie:123&source=` from Add to a list, which puts that title in it. */
export default function NewListRoute() {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const toast = useToast();
  const params = useLocalSearchParams<{ type?: string; add?: string; source?: string }>();
  const add = titleToAdd(params.add);
  if (state.status !== 'ready') return null;
  return (
    <NewListSheet
      online={online}
      initialType={ListType.safeParse(params.type).data}
      onFollow={add ? undefined : () => router.replace('/lists/follow?from=new_list' as Href)}
      onClose={() => router.back()}
      onCreate={async (input, giftMode) => {
        const list = await createList(client, state.family.id, input, '', giftMode);
        tracker.track('list_created', { type: list.type, visibility: list.visibility });
        if (add && list.type === 'movie') {
          // The list is made either way: a title that couldn't be added says so.
          try {
            const found = await fetchTitleDetails(client, add);
            if (!found.ok) throw new Error(found.reason);
            await addTitle(client, list.id, found.details);
            const source = ListSource.safeParse(params.source).data;
            if (source) tracker.track('follow_title_added', { source });
          } catch {
            toast.show({ text: strings.lists.movies.search.addFailed, tone: 'warn' });
          }
          void queryClient.invalidateQueries({ queryKey: ['list_titles', state.family.id] });
        }
        void queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
        markListOpened(list.id);
        router.replace(`/lists/${list.id}` as Href);
      }}
    />
  );
}
