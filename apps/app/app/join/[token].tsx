import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { PushedScreen } from '@cocon/ui';
import { Join, type JoinViewer } from '../../components/account/Join';
import { useSession } from '../../lib/session';

/** /join/[token]: an invite link (spec 003 User Story 2). */
export default function JoinRoute() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { state, client, api, tracker, refresh } = useSession();
  if (state.status === 'loading') return null;
  // Spec 084 US3: signed in without a family, onboarding opens on Join with the invite showing.
  if (state.status === 'noFamily') return <Redirect href={`/onboarding/join?token=${encodeURIComponent(token)}`} />;
  const viewer: JoinViewer =
    state.status === 'signedOut'
      ? { kind: 'signedOut' }
      : { kind: 'signedIn', name: state.me.display_name, ownFamily: { name: state.family.name, memberCount: state.members.length } };
  return (
    <PushedScreen>
      <Join
        token={token}
        viewer={viewer}
        api={api}
        auth={client.auth}
        tracker={tracker}
        onJoined={async () => {
          await refresh();
          router.replace('/');
        }}
        onOpenApp={() => router.replace('/')}
        native={{ client, tracker, onSignedIn: (to) => router.replace(to as never) }}
      />
    </PushedScreen>
  );
}
