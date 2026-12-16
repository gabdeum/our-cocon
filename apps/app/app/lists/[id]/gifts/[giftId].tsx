import { useLocalSearchParams } from 'expo-router';
import { z } from 'zod';
import { GiftFormScreen } from '../../../../components/lists/GiftFormScreen';

/** /lists/[id]/gifts/[giftId] (spec 107 FR-004–FR-006): Edit gift. */
export default function EditGiftRoute() {
  const params = useLocalSearchParams<{ id: string; giftId: string }>();
  return <GiftFormScreen listId={z.uuid().safeParse(params.id).data ?? null} giftId={z.uuid().safeParse(params.giftId).data ?? null} />;
}
