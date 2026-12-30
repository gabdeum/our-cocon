import type { ReactNode } from 'react';
import type { ListEntry } from '../../lib/lists';
import { GroceriesSharePanel } from '../groceries/GroceriesSharePanel';
import { ListSettingsPanel } from './ListSettingsPanel';
import { ListSharePanel } from './ListSharePanel';
import type { MenuPage } from './use-list-menu';

/** A list's ⋮ › Share or List settings, in the menu's place (ListsScreen `menuPage`). */
export function listMenuPage(page: MenuPage, entry: ListEntry, ways: { close: () => void; leave: (go: () => void) => void }): ReactNode {
  if (page === 'share') return entry.kind === 'groceries' ? <GroceriesSharePanel onClose={ways.close} /> : <ListSharePanel id={entry.key} onClose={ways.close} />;
  return <ListSettingsPanel id={entry.key} onClose={ways.close} leave={ways.leave} />;
}
