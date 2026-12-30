import { Linking } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { todayIn } from '@cocon/calendar';
import { loadList, loadPublicFollowers, makeListOurs, setGiftListSettings, setListPublic, updateList } from '@cocon/data';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { askSources, followersKey, traktUrl } from '../../lib/list-sources';
import { listKey, listsKey } from '../../lib/lists';
import { titleLanguage } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { useSession } from '../../lib/session';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { FollowedListSettings } from './FollowedListSettings';
import { ListSettingsSheet } from './ListSettingsSheet';
import { refreshFollowed, useUnfollow } from './use-follow';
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
  const unfollow = useUnfollow();
  const toast = useToast();
  const ownMovies = list.data?.type === 'movie' && !list.data.follows_source;
  const followers = useQuery({ queryKey: followersKey(familyId ?? ''), queryFn: () => loadPublicFollowers(client), enabled: familyId !== null && ownMovies && list.data?.public === true });
  if (state.status !== 'ready' || !list.data) return null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
  const { id: listId, type, follows_source: source, follows_ref: ref } = list.data;
  if (source && type !== 'classic') {
    const followed = list.data;
    return (
      <FollowedListSettings
        list={followed}
        me={state.userId}
        online={online}
        visible={visible}
        onDismissed={onDismissed}
        onClose={onClose}
        onVisibility={async (visibility) => {
          try {
            await updateList(client, listId, { visibility });
          } finally {
            void refresh();
          }
        }}
        onMakeOurs={() => {
          void makeListOurs(client, listId)
            .then(() => {
              tracker.track('list_copied', { source, type, from: 'settings' });
              toast.show({ text: strings.lists.follow.copied });
              onClose();
            })
            .catch(() => toast.show({ text: strings.lists.follow.copyFailed, tone: 'warn' }))
            .finally(() => void refreshFollowed(queryClient, state.family.id));
        }}
        onSeeSource={source === 'trakt' && ref ? () => void Linking.openURL(traktUrl(ref)) : undefined}
        onUnfollow={() => {
          void unfollow(followed).then((ok) => {
            if (ok) leave(() => router.dismissTo('/lists' as Href));
          });
        }}
      />
    );
  }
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
            if (change.auto_add !== undefined) tracker.track('recipe_list_auto_changed', { on: change.auto_add });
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
        publicList={
          ownMovies
            ? {
                familyName: state.family.name,
                follows: list.data.public ? followers.data?.[listId] : undefined,
                onChange: async (change) => {
                  const was = list.data?.public;
                  try {
                    await setListPublic(client, listId, change.public ? { ...change, language: titleLanguage() } : change);
                  } finally {
                    void refresh();
                  }
                  if (change.public === was) return;
                  tracker.track(change.public ? 'list_made_public' : 'list_made_private', {});
                  // Its titles are checked with the film database before other families see their words.
                  if (change.public) void askSources(client, { op: 'publish', list_id: listId }, z.unknown());
                },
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
