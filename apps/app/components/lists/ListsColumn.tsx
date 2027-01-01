import { router, type Href } from 'expo-router';
import { markListOpened } from '../../lib/lists';
import { useSession } from '../../lib/session';
import { listMenuPage } from './list-menu-pages';
import { ListsScreen } from './ListsScreen';
import { useUnfollow } from './use-follow';
import { shareHref, useDeleteList, useListsData } from './use-lists';

export interface ListsColumnProps {
  /** The list open beside it. */
  currentKey?: string;
  /** One of the family's lists, or Groceries, to open in its place. */
  onPick: (key: string) => void;
  /** Deleted from here: the page beside it leaves when it was that one. */
  onGone: (key: string) => void;
}

/** From 960: the family's lists beside the one that's open (spec 105 FR-015). */
export function ListsColumn({ currentKey, onPick, onGone }: ListsColumnProps) {
  const { tracker } = useSession();
  const data = useListsData();
  const del = useDeleteList((list) => onGone(list.id));
  const unfollow = useUnfollow();
  return (
    <>
      <ListsScreen
        {...data}
        variant="column"
        currentKey={currentKey}
        onOpen={(entry, from) => {
          tracker.track('list_opened', { type: entry.kind, from });
          markListOpened(entry.key);
          onPick(entry.key);
        }}
        onNew={() => router.push('/lists/new' as Href)}
        onShare={(entry) => router.push(shareHref(entry))}
        onSettings={(entry) => router.push(`/lists/${entry.key}/settings` as Href)}
        menuPage={listMenuPage}
        onDelete={(entry) => {
          if (entry.list?.follows_source) {
            void unfollow(entry.list).then((ok) => {
              if (ok) onGone(entry.key);
            });
          } else if (entry.list) del.ask(entry.list);
        }}
      />
      {del.dialog}
    </>
  );
}
