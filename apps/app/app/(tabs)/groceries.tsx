import { router, type Href } from 'expo-router';
import { useLayoutTier } from '@cocon/ui';
import { GroceriesScreen } from '../../components/groceries/GroceriesScreen';

/**
 * /groceries (spec 020): the family's shared list. Below 600 it isn't in the tab bar: it opens from
 * Lists, which stays the selected tab, with "Back to Lists" (spec 105 FR-003, build plan NC-1).
 */
export default function GroceriesTab() {
  const compact = useLayoutTier().tier === 'compact';
  return <GroceriesScreen onBack={compact ? () => router.navigate('/lists' as Href) : undefined} />;
}
