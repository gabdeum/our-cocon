import { useCallback } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { z } from 'zod';
import { ListSharePanel } from '../../../components/lists/ListSharePanel';

/** /lists/[id]/share (spec 106 FR-002): share a family list by link, a sheet over the list. */
export default function ShareListRoute() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = z.uuid().safeParse(params.id).data ?? null;
  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace((id ? `/lists/${id}` : '/lists') as Href)), [id]);
  return <ListSharePanel id={id} onClose={close} />;
}
