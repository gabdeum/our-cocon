import { router, type Href } from 'expo-router';
import { useLayoutTier } from '@cocon/ui';
import { DebugFooter } from '../../components/DebugFooter';
import { listMenuPage } from '../../components/lists/list-menu-pages';
import { ListsScreen } from '../../components/lists/ListsScreen';
import { useUnfollow } from '../../components/lists/use-follow';
import { openList, shareHref, useDeleteList, useListsData } from '../../components/lists/use-lists';
import { config } from '../../lib/tracker';

/** /lists (spec 105): every list the family keeps, Groceries pinned first. */
export default function ListsTab() {
  const data = useListsData();
  const { tier } = useLayoutTier();
  const del = useDeleteList();
  const unfollow = useUnfollow();
  return (
    <>
      <ListsScreen
        {...data}
        onOpen={(entry, from) => openList(entry, tier, from, data.tracker)}
        onNew={() => router.push('/lists/new' as Href)}
        onShare={(entry) => router.push(shareHref(entry))}
        onSettings={(entry) => router.push(`/lists/${entry.key}/settings` as Href)}
        menuPage={listMenuPage}
        onDelete={(entry) => {
          if (entry.list?.follows_source) void unfollow(entry.list);
          else if (entry.list) del.ask(entry.list);
        }}
        footer={<DebugFooter config={config} />}
      />
      {del.dialog}
    </>
  );
}
