import { useEffect, useMemo } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { loadList, recipesOfList } from '@cocon/data';
import { giftListSettings } from '@cocon/schemas';
import type { ShareLinkApi } from '../shared/ShareLinkSheet';
import { useCalendarDisplay } from '../../lib/calendar-prefs';
import { classicListText, createListShare, loadListShare, setListShareOptions, shareListLink, stopListShare } from '../../lib/list-share';
import { listKey } from '../../lib/lists';
import { recipeListText } from '../../lib/recipe-lists';
import { useSession } from '../../lib/session';
import { ShareListSheet } from './ShareListSheet';
import { useFamilyRecipes, useListRecipes } from './use-recipe-lists';

/**
 * Spec 106 FR-002: share a family list by link. The sheet of /lists/[id]/share, and the page that
 * takes the list menu's place (sheet to sheet). An Only me list has no Share (FR-004): it closes.
 */
export function ListSharePanel({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { state, client, tracker } = useSession();
  const familyId = state.status === 'ready' ? state.family.id : null;
  const list = useQuery({ queryKey: listKey(familyId ?? '', id ?? ''), queryFn: () => (id ? loadList(client, id) : null), enabled: familyId !== null && id !== null });
  const { use24h } = useCalendarDisplay().prefs;

  const api = useMemo<ShareLinkApi | null>(
    () =>
      id
        ? {
            load: () => loadListShare(client, id),
            create: (duration, canEdit) => createListShare(client, id, duration, canEdit),
            setOptions: (token, options) => setListShareOptions(client, token, options),
            stop: (token) => stopListShare(client, token),
            copy: (value) => Clipboard.setStringAsync(value),
            share: (token) => shareListLink(list.data?.name ?? '', token),
          }
        : null,
    [client, id, list.data?.name],
  );
  // Spec 114 FR-012: a recipe list copies as its recipes' names.
  const recipeList = list.data?.type === 'recipe';
  const rows = useListRecipes(recipeList);
  const { recipes } = useFamilyRecipes(recipeList);
  const notShareable = list.data?.visibility === 'private' || list.data?.follows_source != null || list.data === null;
  useEffect(() => {
    if (notShareable) onClose();
  }, [notShareable, onClose]);
  if (state.status !== 'ready' || !list.data || !api || notShareable) return null;
  return (
    <ShareListSheet
      name={list.data.name}
      type={list.data.type}
      giftMode={giftListSettings(list.data.settings).gift_mode}
      api={api}
      listText={
        list.data.type === 'classic'
          ? classicListText(list.data.name, list.data.body)
          : recipeList
            ? recipeListText(list.data.name, recipesOfList(list.data.id, rows.data ?? [], recipes ?? []))
            : null
      }
      tracker={tracker}
      use24h={use24h}
      onClose={onClose}
    />
  );
}
