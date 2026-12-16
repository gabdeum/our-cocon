import { useEffect, useMemo } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { loadList } from '@cocon/data';
import { ShareListSheet } from '../../../components/lists/ShareListSheet';
import type { ShareLinkApi } from '../../../components/shared/ShareLinkSheet';
import { useCalendarDisplay } from '../../../lib/calendar-prefs';
import { classicListText, createListShare, loadListShare, setListShareOptions, shareListLink, stopListShare } from '../../../lib/list-share';
import { listKey } from '../../../lib/lists';
import { useSession } from '../../../lib/session';

/**
 * /lists/[id]/share (spec 106 FR-002): share a family list by link, a sheet over the list or over
 * Lists (the row's ⋮). An Only me list has no Share (FR-004): this closes.
 */
export default function ShareListRoute() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = z.uuid().safeParse(params.id).data ?? null;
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
  const close = () => (router.canGoBack() ? router.back() : router.replace((id ? `/lists/${id}` : '/lists') as Href));
  const notShareable = list.data?.visibility === 'private' || list.data === null;
  useEffect(() => {
    if (notShareable) router.replace((id ? `/lists/${id}` : '/lists') as Href);
  }, [notShareable, id]);
  if (state.status !== 'ready' || !list.data || !api || notShareable) return null;
  return (
    <ShareListSheet
      name={list.data.name}
      type={list.data.type}
      api={api}
      listText={list.data.type === 'classic' ? classicListText(list.data.name, list.data.body) : null}
      tracker={tracker}
      use24h={use24h}
      onClose={close}
    />
  );
}
