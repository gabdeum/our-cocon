import { router, useLocalSearchParams, type Href } from 'expo-router';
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
  return <ListSettingsPanel id={id} onClose={close} leave={(go) => go()} fromPage={params.from === 'page'} />;
}
