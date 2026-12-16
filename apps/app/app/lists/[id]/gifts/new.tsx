import { useLocalSearchParams } from 'expo-router';
import { z } from 'zod';
import { GiftFormScreen } from '../../../../components/lists/GiftFormScreen';

/** /lists/[id]/gifts/new (spec 107 FR-004): Add a gift. */
export default function NewGiftRoute() {
  const params = useLocalSearchParams<{ id: string }>();
  return <GiftFormScreen listId={z.uuid().safeParse(params.id).data ?? null} />;
}
