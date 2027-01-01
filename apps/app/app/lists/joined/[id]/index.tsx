import { useCallback, useEffect } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { SplitView, theme, useLayoutTier } from '@cocon/ui';
import { JoinedListScreen } from '../../../../components/lists/JoinedListScreen';
import { ListsColumn } from '../../../../components/lists/ListsColumn';
import { useJoinedLists } from '../../../../components/lists/use-lists';
import { RouteRail } from '../../../../components/RouteRail';
import { takeListOpened } from '../../../../lib/lists';
import { useSession } from '../../../../lib/session';

const toLists = () => router.dismissTo('/lists' as Href);

/** /lists/joined/[id] (spec 120): a list another cocon shares, added to this one. Beside the Lists column from 960. */
export default function JoinedListRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { tracker } = useSession();
  const { tier } = useLayoutTier();
  const split = tier === 'expanded';
  const lists = useJoinedLists();
  const list = lists.data ? (lists.data.find((j) => j.id === id) ?? null) : undefined;
  const type = list?.type;
  useEffect(() => {
    if (type && !takeListOpened(id)) tracker.track('list_opened', { type, from: 'link' });
  }, [id, type, tracker]);
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/lists' as Href)), []);
  return (
    <SplitView
      rail={split ? <RouteRail active="lists" tracker={tracker} onOpenTimers={() => router.push('/timers')} /> : undefined}
      list={split ? <ListsColumn currentKey={id} onPick={(key) => router.replace(`/lists/${key}` as Href)} onGone={() => undefined} /> : undefined}
      listWidth={theme.layout.panelMax}
    >
      <JoinedListScreen key={id} list={list} failed={lists.isError} onRetry={() => void lists.refetch()} onBack={split ? undefined : back} onLeft={toLists} />
    </SplitView>
  );
}
