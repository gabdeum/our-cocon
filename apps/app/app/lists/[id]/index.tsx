import { useEffect } from 'react';
import { Redirect, router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { GROCERIES_LIST_KEY } from '@cocon/schemas';
import { todayIn } from '@cocon/calendar';
import { loadGiftActivity, loadGifts, loadList, loadListEditHintDone, markListEditHintDone, saveList, setListBody } from '@cocon/data';
import { SplitView, theme, useLayoutTier } from '@cocon/ui';
import { RouteRail } from '../../../components/RouteRail';
import { GroceriesScreen } from '../../../components/groceries/GroceriesScreen';
import { ClassicList } from '../../../components/lists/ClassicList';
import { GiftList } from '../../../components/lists/GiftList';
import { MovieListScreen } from '../../../components/lists/MovieListScreen';
import { RecipeListScreen } from '../../../components/lists/RecipeListScreen';
import { listMenuPage } from '../../../components/lists/list-menu-pages';
import { ListsScreen } from '../../../components/lists/ListsScreen';
import { useFollowedList, useUnfollow } from '../../../components/lists/use-follow';
import { useGuestEdit } from '../../../components/lists/use-guest-edit';
import { useDeleteGift } from '../../../components/lists/use-delete-gift';
import { shareHref, useDeleteList, useListsData, useMyMemberId } from '../../../components/lists/use-lists';
import { giftActivityKey, giftsKey, useGiftPhotoUrls } from '../../../lib/gifts';
import { isShareable, listHintKey, listKey, listsKey, markListOpened, takeListOpened } from '../../../lib/lists';
import { useOnline } from '../../../lib/online';
import { GROCERIES_PAGE, GROCERIES_TAB } from '../../../lib/open-groceries';
import { useSession } from '../../../lib/session';

/**
 * /lists/[id] (spec 105 FR-010–FR-015): a list. From 960 the rail and the Lists column sit beside
 * it, and picking another list swaps it on this same route; Groceries opens here too
 * (`/lists/groceries`), and below 960 that goes to the Groceries screen. `?edit=settings`: List
 * settings › Edit the list opens the editor. Spec 109: a movie list; `?q=` opens it searched for a
 * name tapped on a title page. Spec 114: a recipe list.
 */
export default function ListRoute() {
  const params = useLocalSearchParams<{ id: string; edit?: string; q?: string }>();
  const groceries = params.id === GROCERIES_LIST_KEY;
  const id = z.uuid().safeParse(params.id).data ?? null;
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const { tier } = useLayoutTier();
  const split = tier === 'expanded';
  const familyId = state.status === 'ready' ? state.family.id : null;
  const memberId = useMyMemberId();
  const enabled = familyId !== null && id !== null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', id ?? ''), queryFn: () => (id ? loadList(client, id) : null), enabled });
  useFollowedList(list.data);
  const hint = useQuery({ queryKey: listHintKey(familyId ?? ''), queryFn: () => loadListEditHintDone(client), enabled: familyId !== null });
  const gift = list.data?.type === 'gift';
  const gifts = useQuery({ queryKey: giftsKey(familyId ?? '', id ?? ''), queryFn: () => loadGifts(client, id ?? ''), enabled: enabled && gift });
  const photoUrls = useGiftPhotoUrls(client, familyId, gifts.data?.map((g) => g.photo_path) ?? []);
  // Spec 108: what guests took and chipped in.
  const activity = useQuery({ queryKey: giftActivityKey(familyId ?? '', id ?? ''), queryFn: () => loadGiftActivity(client, id ?? ''), enabled: enabled && gift });
  const lists = useListsData();
  const del = useDeleteList(() => router.dismissTo('/lists' as Href));
  const unfollow = useUnfollow();
  const removeGift = useDeleteGift(familyId, id);
  const guestEdit = useGuestEdit(list.data);
  const refresh = () => queryClient.invalidateQueries({ queryKey: listsKey(familyId ?? '') });
  // A list opened from outside the app (a notification, a link): `list_opened` from 'link', once.
  const type = groceries ? 'groceries' : list.data?.type;
  const key = groceries ? GROCERIES_LIST_KEY : id;
  useEffect(() => {
    if (key && type && !takeListOpened(key)) tracker.track('list_opened', { type, from: 'link' });
  }, [key, type, tracker]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/lists' as Href));

  if (groceries && !split) return <Redirect href={tier === 'compact' ? GROCERIES_PAGE : GROCERIES_TAB} />;

  const column = split ? (
    <ListsScreen
      {...lists}
      variant="column"
      currentKey={groceries ? GROCERIES_LIST_KEY : (id ?? undefined)}
      onOpen={(entry, from) => {
        tracker.track('list_opened', { type: entry.kind, from });
        markListOpened(entry.key);
        router.setParams({ id: entry.key, edit: undefined });
      }}
      onNew={() => router.push('/lists/new' as Href)}
      onShare={(entry) => router.push(shareHref(entry))}
      onSettings={(entry) => router.push(`/lists/${entry.key}/settings` as Href)}
      menuPage={listMenuPage}
      onDelete={(entry) => {
        if (entry.list?.follows_source) {
          void unfollow(entry.list).then((ok) => {
            if (ok && entry.key === id) router.dismissTo('/lists' as Href);
          });
        } else if (entry.list) del.ask(entry.list);
      }}
    />
  ) : undefined;

  return (
    <SplitView rail={split ? <RouteRail active="lists" tracker={tracker} onOpenTimers={() => router.push('/timers')} /> : undefined} list={column} listWidth={theme.layout.panelMax}>
      {groceries ? (
        <GroceriesScreen asPage />
      ) : list.data?.type === 'movie' && id ? (
        <MovieListScreen
          id={id}
          list={list.data}
          followers={lists.followers?.[id]}
          query={params.q}
          onBack={split ? undefined : back}
          onSettings={() => router.push(`/lists/${id}/settings?from=page` as Href)}
          onShare={isShareable(list.data) ? () => router.push(`/lists/${id}/share` as Href) : undefined}
        />
      ) : list.data?.type === 'recipe' && id ? (
        <RecipeListScreen
          key={id}
          list={list.data}
          followers={lists.followers?.[id]}
          onBack={split ? undefined : back}
          onSettings={() => router.push(`/lists/${id}/settings?from=page` as Href)}
          onShare={isShareable(list.data) ? () => router.push(`/lists/${id}/share` as Href) : undefined}
        />
      ) : gift && id ? (
        <GiftList
          key={id}
          list={list.data}
          followers={lists.followers?.[id]}
          gifts={gifts.data}
          activity={activity.data}
          failed={gifts.isError && gifts.data === undefined}
          onRetry={() => void gifts.refetch()}
          photoUrls={photoUrls}
          tracker={tracker}
          today={todayIn(Intl.DateTimeFormat().resolvedOptions().timeZone)}
          online={online}
          onBack={split ? undefined : back}
          onSettings={() => router.push(`/lists/${id}/settings?from=page` as Href)}
          onShare={list.data && isShareable(list.data) ? () => router.push(`/lists/${id}/share` as Href) : undefined}
          guestEdit={guestEdit}
          onAdd={() => router.push(`/lists/${id}/gifts/new` as Href)}
          onEdit={(g) => router.push(`/lists/${id}/gifts/${g.id}` as Href)}
          onDelete={(g) => void removeGift(g.id)}
        />
      ) : (
        <ClassicList
          // Another list starts fresh: its own editor and field.
          key={id}
          list={id ? list.data : null}
          failed={list.isError && list.data === undefined}
          onRetry={() => void list.refetch()}
          members={lists.members}
          me={lists.me}
          tracker={tracker}
          online={online}
          hintDone={hint.data}
          onBack={split ? undefined : back}
          onSettings={() => {
            if (id) router.push(`/lists/${id}/settings?from=page` as Href);
          }}
          // Spec 106 FR-004: Share on family lists only.
          onShare={id && list.data?.visibility === 'family' ? () => router.push(`/lists/${id}/share` as Href) : undefined}
          checklist={{
            save: async (from, to) => ((await setListBody(client, id ?? '', from, to)) ? 'saved' : 'changed'),
            reload: async () => (id ? ((await loadList(client, id))?.body ?? null) : null),
            onSaved: () => void refresh(),
          }}
          onAppend={async (from, to) => {
            const saved = await setListBody(client, id ?? '', from, to);
            void refresh();
            return saved;
          }}
          onSave={async (name, body, seen) => {
            const other = await saveList(client, id ?? '', name, body, seen);
            void refresh();
            return other;
          }}
          guestEdit={guestEdit}
          onEdited={() => {
            if (hint.data !== false || !familyId || !memberId) return;
            void markListEditHintDone(client, familyId, memberId)
              .then(() => queryClient.invalidateQueries({ queryKey: listHintKey(familyId) }))
              .catch(() => undefined);
          }}
          editFrom={params.edit === 'settings' ? 'settings' : null}
          onEditOpened={() => router.setParams({ edit: undefined })}
        />
      )}
      {del.dialog}
    </SplitView>
  );
}
