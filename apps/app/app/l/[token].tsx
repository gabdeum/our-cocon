import { useEffect, useMemo, useRef } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toggleChecklistLine } from '@cocon/schemas';
import { WebHead } from '../../components/WebHead';
import { SharedList } from '../../components/shared/SharedList';
import { device24h } from '../../lib/calendar-prefs';
import { listShareUrl } from '../../lib/list-share';
import { guestId, loadSharedList, PING_MS, POLL_MS, sharedListKey, sharedListTopic, tickSharedList, type SharedListLoad } from '../../lib/shared-list';
import { supabase } from '../../lib/supabase';
import { config } from '../../lib/tracker';

/** /l/[token] (spec 106): a family list, live, for anyone with the link. Never opens the iPhone app (FR-009). */
export default function SharedListRoute() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const queryClient = useQueryClient();
  const endpoint = useMemo(() => ({ supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey }), []);
  // FR-003: this browser's random id, so the family sees how many people opened the link.
  const guest = useMemo(() => guestId(), []);
  const key = sharedListKey(token);
  const shared = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => loadSharedList(token, guest, endpoint, signal),
    staleTime: 0,
    retry: 1,
    refetchInterval: (query) => (query.state.data?.kind === 'not_shared' ? false : POLL_MS),
  });

  // FR-006: the database pings the link's public topic on each change; pings within a second make
  // one refetch. A public channel: a guest has no session, and the topic is as secret as the link.
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    const channel = supabase
      .channel(sharedListTopic(token))
      .on('broadcast', { event: 'change' }, () => {
        if (pending.current) return;
        pending.current = setTimeout(() => {
          pending.current = undefined;
          void queryClient.invalidateQueries({ queryKey: sharedListKey(token) });
        }, PING_MS);
      })
      .subscribe();
    return () => {
      clearTimeout(pending.current);
      pending.current = undefined;
      void supabase.removeChannel(channel);
    };
  }, [queryClient, token]);

  /**
   * A tick, shown at once, then the list as the database has it. Ticks go one at a time, each with
   * the version the one before left, so quick ticks don't read as "the list just changed".
   */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const tick = (line: number, checked: boolean) => {
    const current = queryClient.getQueryData<SharedListLoad>(key);
    if (current?.kind !== 'shared') return Promise.resolve('failed' as const);
    const next = toggleChecklistLine(current.list.body, line);
    if (next !== null) {
      const shown: SharedListLoad = { kind: 'shared', list: { ...current.list, body: next } };
      queryClient.setQueryData<SharedListLoad>(key, shown);
    }
    const run = queue.current.then(async () => {
      const latest = queryClient.getQueryData<SharedListLoad>(key);
      const version = latest?.kind === 'shared' ? latest.list.version : current.list.version;
      const result = await tickSharedList(token, { line, checked, version }, endpoint);
      await queryClient.invalidateQueries({ queryKey: key });
      return result;
    });
    queue.current = run.catch(() => undefined);
    return run;
  };

  return (
    <>
      <WebHead>
        <meta name="robots" content="noindex" />
      </WebHead>
      <SharedList
        address={listShareUrl(token).replace(/^[a-z]+:\/\//, '')}
        load={shared.data ?? (shared.isError ? 'failed' : undefined)}
        use24h={device24h()}
        onRetry={() => void shared.refetch()}
        onTick={tick}
      />
    </>
  );
}
