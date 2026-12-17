import { useState } from 'react';
import { router, useIsFocused, useLocalSearchParams, type Href } from 'expo-router';
import { z } from 'zod';
import { ListSettingsPanel } from '../../../components/lists/ListSettingsPanel';

/**
 * /lists/[id]/settings (spec 105 FR-008): List settings, a sheet over the list. `?from=page`: opened
 * from the list's own top bar.
 */
export default function ListSettingsRoute() {
  const params = useLocalSearchParams<{ id: string; from?: string }>();
  const id = z.uuid().safeParse(params.id).data ?? null;
  const close = () => (router.canGoBack() ? router.back() : router.replace((id ? `/lists/${id}` : '/lists') as Href));
  // Leaving for another screen (Ways to chip in, Edit): the sheet goes first, then the screen opens
  // (on the iPhone one can't open while the other is going). It stays hidden while Ways to chip in
  // is on top, else it covers that screen and takes its taps, and shows again once back.
  const focused = useIsFocused();
  const [away, setAway] = useState(false);
  const [after, setAfter] = useState<(() => void) | null>(null);
  const [wasFocused, setWasFocused] = useState(focused);
  if (wasFocused !== focused) {
    setWasFocused(focused);
    if (focused) setAway(false);
  }
  const leave = (go: () => void) => {
    setAfter(() => go);
    setAway(true);
  };
  return (
    <ListSettingsPanel
      id={id}
      onClose={close}
      leave={leave}
      fromPage={params.from === 'page'}
      visible={focused && !away}
      onDismissed={() => {
        after?.();
        setAfter(null);
      }}
    />
  );
}
