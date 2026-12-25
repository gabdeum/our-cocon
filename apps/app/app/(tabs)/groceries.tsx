import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useLayoutTier } from '@cocon/ui';
import { GroceriesScreen } from '../../components/groceries/GroceriesScreen';
import { openGroceries } from '../../lib/open-groceries';

/**
 * /groceries (spec 020): the family's shared list, a tab from 600. Below 600 it isn't in the tab bar
 * but a page over Lists (`(page)/groceries`, spec 105 FR-003): anything that still lands here (a link,
 * a window made narrower) goes there.
 */
export default function GroceriesTab() {
  const { tier } = useLayoutTier();
  const compact = tier === 'compact';
  useFocusEffect(
    useCallback(() => {
      if (compact) openGroceries('compact');
    }, [compact]),
  );
  return compact ? null : <GroceriesScreen />;
}
