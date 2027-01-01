import { useMemo } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { PublicListFrameProvider } from '@cocon/ui';
import { WebHead } from '../../../components/WebHead';
import { JoinList } from '../../../components/shared/JoinList';
import { SharedListView } from '../../../components/shared/SharedListView';
import { guestId } from '../../../lib/shared-list';

/** /l/[token] (spec 106): a family list, live, for anyone with the link, who can add it to their cocon (spec 120). Never opens the iPhone app (FR-009). */
export default function SharedListRoute() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  // FR-003: this browser's random id, so the family sees how many people opened the link. Spec 108:
  // it's also how a guest finds their own claims again; without storage, one for this visit.
  const guest = useMemo(() => guestId() ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null), []);
  const frame = useMemo(() => ({ under: <JoinList token={token} guest={guest} /> }), [token, guest]);
  return (
    <>
      <WebHead>
        <meta name="robots" content="noindex" />
      </WebHead>
      <PublicListFrameProvider value={frame}>
        <SharedListView token={token} guest={guest} onOpenRecipe={(recipe) => router.push(`/l/${token}/recipes/${recipe}` as Href)} />
      </PublicListFrameProvider>
    </>
  );
}
