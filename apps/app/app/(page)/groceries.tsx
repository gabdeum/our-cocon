import { useEffect } from 'react';
import { router } from 'expo-router';
import { useLayoutTier } from '@cocon/ui';
import { GroceriesScreen } from '../../components/groceries/GroceriesScreen';
import { GROCERIES_TAB, LISTS_TAB } from '../../lib/open-groceries';

/**
 * /groceries below 600 (spec 105 FR-003): a page over Lists, as every other list, so it slides in and
 * swipes back. The `(page)` group isn't in the address: the tab of the same name has it from 600, and
 * takes over when the window grows.
 */
export default function GroceriesPage() {
  const compact = useLayoutTier().tier === 'compact';
  useEffect(() => {
    if (!compact) router.dismissTo(GROCERIES_TAB);
  }, [compact]);
  return compact ? <GroceriesScreen asPage onBack={() => router.dismissTo(LISTS_TAB)} /> : null;
}
