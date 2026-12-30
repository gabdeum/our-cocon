import { useEffect, useMemo } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { loadGiftNames, loadList, loadTitleNames, recipesOfList, setListPublic } from '@cocon/data';
import { giftListSettings, PUBLIC_NAME_MAX } from '@cocon/schemas';
import type { ShareLinkApi } from '../shared/use-share-link';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { giftNamesKey } from '../../lib/gifts';
import { classicListText, createListShare, loadListShare, setListShareOptions, shareListLink, stopListShare } from '../../lib/list-share';
import { askSources } from '../../lib/list-sources';
import { isShareable, listKey, listsKey } from '../../lib/lists';
import { titleLanguage, titleNamesKey } from '../../lib/movies';
import { useOnline } from '../../lib/online';
import { recipeListText } from '../../lib/recipe-lists';
import { useSession } from '../../lib/session';
import { ShareListSheet, type SharePublic } from './ShareListSheet';
import { usePublicFollowers } from './use-public';
import { useFamilyRecipes, useListRecipes } from './use-recipe-lists';

/**
 * Specs 106 and 115: share a family list, by link or with every family. The sheet of
 * /lists/[id]/share, and the page that takes the list menu's place (sheet to sheet). A list without
 * Share (Only me, followed) closes it.
 */
export function ListSharePanel({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const enabled = familyId !== null && id !== null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', id ?? ''), queryFn: () => (id ? loadList(client, id) : null), enabled });
  const { use24h } = useCalendarDisplay().prefs;
  const name = list.data?.name ?? '';
  const type = list.data?.type;

  const api = useMemo<ShareLinkApi | null>(
    () =>
      id
        ? {
            load: () => loadListShare(client, id),
            create: (duration, canEdit) => createListShare(client, id, duration, canEdit),
            setOptions: (token, options) => setListShareOptions(client, token, options),
            stop: (token) => stopListShare(client, token),
            copy: (value) => Clipboard.setStringAsync(value),
            share: (token) => shareListLink(name, token),
          }
        : null,
    [client, id, name],
  );
  const followers = usePublicFollowers(list.data?.public === true);
  // Copy as text: a list's items by name (specs 106, 114).
  const rows = useListRecipes(type === 'recipe');
  const { recipes } = useFamilyRecipes(type === 'recipe');
  const titles = useQuery({ queryKey: titleNamesKey(familyId ?? ''), queryFn: () => loadTitleNames(client), enabled: enabled && type === 'movie' });
  const gifts = useQuery({ queryKey: giftNamesKey(familyId ?? ''), queryFn: () => loadGiftNames(client), enabled: enabled && type === 'gift' });
  const notShareable = list.data === null || (list.data !== undefined && !isShareable(list.data));
  useEffect(() => {
    if (notShareable) onClose();
  }, [notShareable, onClose]);
  if (state.status !== 'ready' || !list.data || !api || notShareable) return null;

  const own = list.data;
  const giftMode = own.type === 'gift' && giftListSettings(own.settings).gift_mode;
  const items = own.type === 'recipe' ? recipesOfList(own.id, rows.data ?? [], recipes ?? []) : own.type === 'movie' ? (titles.data ?? []).filter((t) => t.list_id === own.id).map((t) => ({ name: t.title })) : (gifts.data ?? []).filter((x) => x.list_id === own.id);
  const refresh = () => queryClient.invalidateQueries({ queryKey: listsKey(state.family.id) });
  const publicList: SharePublic | null =
    own.type === 'classic' || giftMode
      ? null
      : {
          type: own.type,
          on: own.public,
          name: own.public_name ?? state.family.name.slice(0, PUBLIC_NAME_MAX),
          about: own.public_about ?? '',
          followers: followers?.[own.id],
          autoAdd: own.auto_add,
          onChange: async (change) => {
            const was = own.public;
            if (own.type === 'classic') return;
            try {
              await setListPublic(client, own.id, change.public ? { ...change, language: titleLanguage() } : change);
            } finally {
              await refresh();
            }
            if (change.public === was) return;
            tracker.track(change.public ? 'list_made_public' : 'list_made_private', { type: own.type });
            // Its titles are checked with the film database before other families see their words.
            if (change.public && own.type === 'movie') void askSources(client, { op: 'publish', list_id: own.id }, z.unknown());
          },
          onStopped: () => {
            if (own.type !== 'classic') tracker.track('list_made_private', { type: own.type });
            void refresh();
          },
        };
  return (
    <ShareListSheet
      name={own.name}
      type={own.type}
      giftMode={giftMode}
      publicList={publicList}
      api={api}
      listText={own.type === 'classic' ? classicListText(own.name, own.body) : recipeListText(own.name, items)}
      tracker={tracker}
      use24h={use24h}
      online={online}
      onClose={onClose}
    />
  );
}
