import { router, type Href } from 'expo-router';
import { useLayoutTier } from '@cocon/ui';
import { DebugFooter } from '../../components/DebugFooter';
import { ListsScreen } from '../../components/lists/ListsScreen';
import { openList, useDeleteList, useListsData } from '../../components/lists/use-lists';
import { config } from '../../lib/tracker';

/** /lists (spec 105): every list the family keeps, Groceries pinned first. */
export default function ListsTab() {
  const data = useListsData();
  const { tier } = useLayoutTier();
  const del = useDeleteList();
  return (
    <>
      <ListsScreen
        {...data}
        onOpen={(entry, from) => openList(entry, tier, from, data.tracker)}
        onNew={() => router.push('/lists/new' as Href)}
        // Spec 106 shares lists; until then only Groceries has Share (build plan NC-5).
        onShare={(entry) => {
          if (entry.kind === 'groceries') router.push('/groceries/share' as Href);
        }}
        onSettings={(entry) => router.push(`/lists/${entry.key}/settings` as Href)}
        onDelete={(entry) => {
          if (entry.list) del.ask(entry.list);
        }}
        footer={<DebugFooter config={config} />}
      />
      {del.dialog}
    </>
  );
}
