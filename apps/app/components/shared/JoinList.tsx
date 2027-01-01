import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { joinedRefusal, joinSharedList, loadJoinedLists } from '@cocon/data';
import { Button, Link, Text } from '@cocon/ui';
import { joinedListsKey } from '../../lib/joined-lists';
import { markListOpened } from '../../lib/lists';
import { clearPendingSave, pendingSave, pendingSavePath, rememberPendingSave, type PendingSave } from '../../lib/pending-save';
import { readOnlyRecently } from '../../lib/read-only';
import { useSession } from '../../lib/session';
import { sharedListKey, type SharedListLoad } from '../../lib/shared-list';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';

const v = strings.sharedList;

/**
 * "Add to your cocon" under a shared list's name (spec 120 FR-001), whatever the list and its access: the
 * list then shows in the family's Lists tab. Signed out or without a family yet, it waits through that,
 * as "Save to my Our Cocon" does on a recipe. `guest`: this browser's id, kept so what it did here stays its own.
 */
export function JoinList({ token, guest }: { token: string; guest: string | null }) {
  const { state, client, refresh, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [joining, setJoining] = useState(false);
  const busy = useRef(false);
  const familyId = state.status === 'ready' ? state.family.id : null;
  const lists = useQuery({ queryKey: joinedListsKey(familyId ?? ''), queryFn: () => loadJoinedLists(client), enabled: familyId !== null });
  const joined = lists.data?.find((j) => j.token === token);
  // Only shown under a loaded list (`PublicListFrame`), so it's there.
  const load = queryClient.getQueryData<SharedListLoad>(sharedListKey(token));
  const type = load?.kind === 'shared' ? 'classic' : load?.kind === 'not_shared' ? undefined : load?.kind;
  const invites = load?.kind === 'recipe' && load.list.access === 'edit';

  const join = useCallback(async () => {
    const link: PendingSave = { token, list: true };
    if (state.status === 'signedOut') {
      await rememberPendingSave(link);
      router.push(`/welcome?next=${encodeURIComponent(pendingSavePath(link))}` as Href);
      return;
    }
    if (state.status === 'noFamily') {
      await rememberPendingSave(link);
      router.push('/welcome/family' as Href);
      return;
    }
    if (!familyId || busy.current) return;
    busy.current = true;
    setJoining(true);
    await clearPendingSave();
    try {
      const { status, id } = await joinSharedList(client, token, guest);
      if (status === 'joined') {
        if (type) tracker.track('shared_list_joined', { type });
        await queryClient.invalidateQueries({ queryKey: joinedListsKey(familyId) });
        toast.show({ text: v.joined });
      }
      // The family is already loaded: refreshing it must not hold up opening the list.
      void refresh();
      markListOpened(id);
      router.replace((status === 'own' ? `/lists/${id}` : `/lists/joined/${id}`) as Href);
    } catch (error) {
      // Our own plan ended: the paywall is already up (lib/read-only.ts).
      if (readOnlyRecently()) return;
      const why = joinedRefusal(error);
      toast.show({ text: why === 'too_many_lists' ? v.joinTooMany : why === 'not_shared' ? v.editNotShared : v.joinFailed, tone: 'warn' });
    } finally {
      busy.current = false;
      setJoining(false);
    }
  }, [state.status, familyId, client, token, guest, type, tracker, queryClient, toast, refresh]);

  // Back from signing in or setting up a family: add what was waiting for this link.
  useEffect(() => {
    if (!familyId) return;
    let live = true;
    void pendingSave().then((waiting) => {
      if (live && waiting?.list && waiting.token === token) void join();
    });
    return () => {
      live = false;
    };
  }, [familyId, token, join]);

  if (state.status === 'loading') return null;
  if (joined) {
    return (
      <View className="flex-row flex-wrap items-center gap-x-8">
        <Text size={15} weight="800">
          {v.inCocon}
        </Text>
        <Link label={v.open} underline onPress={() => router.push(`/lists/joined/${joined.id}` as Href)} />
      </View>
    );
  }
  return (
    <View className="items-start gap-4">
      <Button label={v.join} variant="soft" size="sm" icon="plus" busy={joining} disabled={joining} onPress={() => void join()} />
      {invites ? (
        <Text size={14} color="ink-muted">
          {v.joinHint}
        </Text>
      ) : null}
    </View>
  );
}
