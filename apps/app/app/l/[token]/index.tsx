import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Linking, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toggleChecklistLine, type GiftGuestWrite, type SharedGift, type SharedGiftListResponse, type SharedListEdit } from '@cocon/schemas';
import { useLayoutTier } from '@cocon/ui';
import { WebHead } from '../../../components/WebHead';
import { SharedList } from '../../../components/shared/SharedList';
import { SharedGiftList } from '../../../components/shared/SharedGiftList';
import { SharedItemForm } from '../../../components/shared/SharedItemForm';
import { SharedMovieList } from '../../../components/shared/SharedMovieList';
import { SharedRecipeList } from '../../../components/shared/SharedRecipeList';
import { GiftGiveSheet } from '../../../components/shared/GiftGiveSheet';
import { dateLabel } from '@cocon/calendar';
import { device24h } from '../../../lib/calendar-prefs';
import { editSharedList, giftGuestWrite, guestId, loadSharedList, PING_MS, POLL_MS, sharedListKey, sharedListTopic, tickSharedList, type GiftWriteRefusal, type SharedListLoad } from '../../../lib/shared-list';
import { useToast } from '../../../lib/toast';
import { strings } from '../../../strings';
import { supabase } from '../../../lib/supabase';
import { config } from '../../../lib/tracker';

/** /l/[token] (spec 106): a family list, live, for anyone with the link. Never opens the iPhone app (FR-009). */
export default function SharedListRoute() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const queryClient = useQueryClient();
  const { tier } = useLayoutTier();
  const endpoint = useMemo(() => ({ supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey }), []);
  // FR-003: this browser's random id, so the family sees how many people opened the link. Spec 108:
  // it's also how a guest finds their own claims again; without storage, one for this visit.
  const guest = useMemo(() => guestId() ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : null), []);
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
      const result = await tickSharedList(token, guest, { line, checked, version }, endpoint);
      await queryClient.invalidateQueries({ queryKey: key });
      return result;
    });
    queue.current = run.catch(() => undefined);
    return run;
  };

  /** Spec 117: a guest's change, after any tick still on its way, then the list as the database has it. */
  const edit = (change: SharedListEdit) => {
    const run = queue.current.then(async () => {
      const result = await editSharedList(token, guest, change, endpoint);
      await queryClient.invalidateQueries({ queryKey: key });
      return result;
    });
    queue.current = run.catch(() => undefined);
    return run;
  };
  // A wish list's item being added or changed. It keeps the list it opened on, so the form stays with
  // what was typed when the link stops.
  const [form, setForm] = useState<{ gift: SharedGift | null; list: SharedGiftListResponse } | null>(null);
  // Behind the form's card the list still shows: Tab mustn't reach it.
  const behind = useRef<ComponentRef<typeof View>>(null);
  const covered = form !== null;
  useEffect(() => {
    const page: unknown = behind.current;
    if (typeof HTMLElement !== 'undefined' && page instanceof HTMLElement) page.toggleAttribute('inert', covered);
  }, [covered]);

  // --- Spec 108: a gift list -----------------------------------------------------------------------
  const toast = useToast();
  const g = strings.giftGuest;
  // `free`: the gift was free when its sheet opened, so someone taking it meanwhile closes it.
  const [open, setOpen] = useState<{ id: string; step: 'start' | 'back' | 'chip'; free: boolean } | null>(null);
  const giftList = shared.data?.kind === 'gift' ? shared.data.list : null;
  const write = async (w: GiftGuestWrite) => {
    const r = await giftGuestWrite(token, guest, w, endpoint);
    await queryClient.invalidateQueries({ queryKey: key });
    return r;
  };
  const refused = (reason: GiftWriteRefusal | 'open_failed') => {
    const text = { taken: g.takenNow, gone: g.failed, not_shared: g.failed, read_only: g.readOnly, too_many: g.tooMany, too_much: g.tooMuch, failed: g.failed, open_failed: g.openFailed }[reason];
    toast.show({ text, tone: 'warn' });
  };
  const openSheet = (gift: SharedGift) => setOpen({ id: gift.id, step: 'start', free: Boolean(gift.mine) || !gift.taken });

  // FR-004: back on the page with a gift held and the sheet closed, "Welcome back!" asks again
  // (buying), or the Chip in page shows again (chipping in).
  const held = giftList?.gifts.find((x) => (x.mine === 'held' && x.shop_url) || x.mine === 'chipping');
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      void queryClient.invalidateQueries({ queryKey: sharedListKey(token) });
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [queryClient, token]);
  // Only when a hold shows up, not each time the sheet closes.
  const heldId = held?.id;
  const [seenHeld, setSeenHeld] = useState<string | undefined>(undefined);
  if (heldId !== seenHeld) {
    setSeenHeld(heldId);
    if (held && !open) setOpen({ id: held.id, step: held.mine === 'chipping' ? 'chip' : 'back', free: true });
  }

  // Taken by someone else (or removed) while the sheet was open: say so and close it.
  const openGift = open ? giftList?.gifts.find((x) => x.id === open.id) : undefined;
  const lost = open !== null && giftList !== null && (!openGift || (open.free && openGift.taken && !openGift.mine));
  const [lostCount, setLostCount] = useState(0);
  if (lost) {
    setOpen(null);
    setLostCount((n) => n + 1);
  }
  useEffect(() => {
    if (lostCount > 0) toast.show({ text: g.takenNow, tone: 'warn' });
  }, [lostCount, toast, g.takenNow]);

  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  // Spec 109 FR-009: a movie list, view only.
  if (shared.data?.kind === 'movie') {
    return (
      <>
        <WebHead>
          <meta name="robots" content="noindex" />
        </WebHead>
        <SharedMovieList list={shared.data.list} use24h={device24h()} />
      </>
    );
  }

  // Spec 114 FR-012: a recipe list, view only; a row opens the recipe under this same link.
  if (shared.data?.kind === 'recipe') {
    return (
      <>
        <WebHead>
          <meta name="robots" content="noindex" />
        </WebHead>
        <SharedRecipeList list={shared.data.list} use24h={device24h()} onOpen={(recipe) => router.push(`/l/${token}/recipes/${recipe}` as Href)} />
      </>
    );
  }

  // Spec 117: a wish list people can edit; its form over it (a card from 600), so the page keeps its place.
  if (form || giftList?.access === 'edit') {
    const items = giftList ?? form?.list;
    return (
      <>
        <WebHead>
          <meta name="robots" content="noindex" />
        </WebHead>
        {items ? (
          <View ref={behind} className="flex-1" aria-hidden={covered} style={form && tier === 'compact' ? { display: 'none' } : undefined}>
            <SharedGiftList
              list={items}
              today={todayIso}
              use24h={device24h()}
              onOpen={(gift) => setForm({ gift, list: items })}
              onAdd={() => setForm({ gift: null, list: items })}
            />
          </View>
        ) : null}
        {form ? (
          <View className={tier === 'compact' ? 'flex-1' : 'absolute inset-0'}>
            <SharedItemForm
              gift={form.gift}
              list={form.list}
              access={shared.data?.kind === 'not_shared' ? null : giftList ? giftList.access : form.list.access}
              onEdit={edit}
              copy={(text) => Clipboard.setStringAsync(text)}
              openUrl={(url) => Linking.openURL(url)}
              onClose={() => setForm(null)}
            />
          </View>
        ) : null}
      </>
    );
  }

  if (giftList) {
    return (
      <>
        <WebHead>
          <meta name="robots" content="noindex" />
        </WebHead>
        <SharedGiftList list={giftList} today={todayIso} use24h={device24h()} onOpen={openSheet} />
        {openGift && !lost ? (
          <GiftGiveSheet
            key={openGift.id}
            gift={openGift}
            list={giftList}
            today={todayIso}
            eventLabel={giftList.event_date ? dateLabel(giftList.event_date, 'long') : null}
            initialStep={open?.step}
            write={write}
            refused={refused}
            onClose={() => setOpen(null)}
            openUrl={(url) => Linking.openURL(url)}
            copy={(text) => Clipboard.setStringAsync(text)}
          />
        ) : null}
      </>
    );
  }

  return (
    <>
      <WebHead>
        <meta name="robots" content="noindex" />
      </WebHead>
      <SharedList
        load={shared.data ?? (shared.isError ? 'failed' : undefined)}
        use24h={device24h()}
        onRetry={() => void shared.refetch()}
        onTick={tick}
        onEdit={edit}
        copy={(text) => Clipboard.setStringAsync(text)}
      />
    </>
  );
}
