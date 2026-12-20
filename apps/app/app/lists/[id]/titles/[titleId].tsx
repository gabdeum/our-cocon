import { useLocalSearchParams } from 'expo-router';
import { z } from 'zod';
import { TitleScreen } from '../../../../components/lists/TitleScreen';

/** /lists/[id]/titles/[titleId] (spec 109 FR-006): a movie or series' page. */
export default function TitleRoute() {
  const params = useLocalSearchParams<{ id: string; titleId: string }>();
  return <TitleScreen listId={z.uuid().safeParse(params.id).data ?? null} titleId={z.uuid().safeParse(params.titleId).data ?? null} />;
}
