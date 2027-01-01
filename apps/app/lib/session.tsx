import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Database, Tracker } from '@cocon/schemas';
import type { Client } from './supabase';
import { familyApi, type FamilyApi } from './family';
import { suggestedName } from './auth';
import { safeNext } from './links';

export type Member = Database['public']['Tables']['members']['Row'];
/** A member who signs in (spec 033 FR-001): the signed-in person always is one. */
export type AccountMember = Member & { user_id: string };
export type Family = Database['public']['Tables']['families']['Row'];

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut' }
  | { status: 'noFamily'; userId: string; suggestedName: string }
  | { status: 'ready'; userId: string; me: AccountMember; family: Family; members: Member[] };

interface SessionContextValue {
  state: SessionState;
  client: Pick<Client, 'auth' | 'from' | 'rpc' | 'storage' | 'functions'>;
  api: FamilyApi;
  tracker: Tracker;
  /** An App Store or AI directory reviewer's account (spec 093). */
  review?: boolean;
  /** Reloads the family after a change (create, join, remove…). */
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** Members in join order, so rows and initials read the same everywhere. */
function byJoined(a: Member, b: Member) {
  return a.joined_at.localeCompare(b.joined_at);
}

async function loadFamily(client: SessionContextValue['client'], session: Session): Promise<SessionState> {
  const userId = session.user.id;
  // RLS returns only the caller's family and its members.
  const [members, families] = await Promise.all([client.from('members').select('*'), client.from('families').select('*')]);
  if (members.error || families.error) throw members.error ?? families.error;
  const me = members.data.find((m): m is AccountMember => m.user_id === userId);
  const family = families.data[0];
  if (!me || !family) return { status: 'noFamily', userId, suggestedName: suggestedName(session.user) };
  return { status: 'ready', userId, me, family, members: [...members.data].sort(byJoined) };
}

/** The cache key of a person's family (spec 004: saved on the device, so it stays readable offline). */
export const familyKey = (userId: string | undefined) => ['family', userId] as const;

/** Whose data the cache holds; saved with it, so it is never shown to anyone else. */
const cacheOwnerKey = ['cache-owner'] as const;

/** Who is signed in and their family (spec 003). Everything signed-in reads it through useSession(). */
export function SessionProvider({
  client,
  tracker,
  persister,
  restored = Promise.resolve(),
  clearDevice,
  beforeSignOut,
  storedSession,
  forgetStoredSession,
  children,
}: {
  client: SessionContextValue['client'];
  tracker: Tracker;
  /** The saved copy of the cache (lib/query.ts), deleted on sign-out. */
  persister?: { removeClient: () => PromiseLike<void> | void };
  /** Resolves once the saved cache is loaded back (PersistQueryClientProvider onSuccess). */
  restored?: Promise<void>;
  /** Anything else this person keeps on the device (their timers, spec 010), removed on sign-out. */
  clearDevice?: (userId: string) => Promise<void>;
  /** While still signed in: removes this phone's push registration, so reminders stop (spec 046). */
  beforeSignOut?: () => Promise<void>;
  /** The session saved on the device, even expired (lib/supabase.ts): opens the app offline. */
  storedSession?: () => Promise<Session | null>;
  /** Removes that saved session: signing out offline must not leave it behind (lib/supabase.ts). */
  forgetStoredSession?: () => Promise<void>;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    // Before anyone's data is read: if the cache belongs to someone else, or nobody is signed in
    // (signed out here, elsewhere, or while the app was closed), it is emptied.
    // Once Supabase has answered, the saved session read at start no longer counts.
    let answered = false;
    const take = async (next: Session | null, provisional = false) => {
      if (!provisional) answered = true;
      // "No session" while one is still saved on the device: offline with an expired token (the
      // refresh couldn't reach the server), not signed out. Signing out removes the saved one.
      if (!next && !provisional && storedSession) next = await storedSession();
      await restored;
      if (provisional && answered) return;
      const person = next?.user.id ?? null;
      const owner = queryClient.getQueryData<string>(cacheOwnerKey);
      if (owner !== undefined && owner !== person) queryClient.clear();
      if (person) queryClient.setQueryData(cacheOwnerKey, person);
      // Spec 093 FR-007: an App Store or AI directory reviewer's account sends nothing to PostHog,
      // from before anything is tracked for it until sign-out (`tracker.reset`).
      if (next?.user.app_metadata?.review === true) tracker.pause();
      setSession(next);
    };
    // At once from the device: with an expired token, getSession waits for a refresh (about half a
    // minute of retries offline), and the app would stay blank meanwhile.
    if (storedSession) void storedSession().then((saved) => saved && take(saved, true));
    void client.auth.getSession().then(({ data }) => take(data.session));
    const { data } = client.auth.onAuthStateChange((_event, next) => void take(next));
    return () => data.subscription.unsubscribe();
  }, [client, queryClient, restored, tracker, storedSession]);

  // Loaded once per person (not on every token refresh), and kept from the cache while offline:
  // an offline reload keeps the family instead of asking to set one up.
  const userId = session?.user.id;
  const family = useQuery({
    queryKey: familyKey(userId),
    queryFn: () => loadFamily(client, session as Session),
    enabled: !!session,
  });

  const refresh = useCallback(async () => {
    if (userId) await queryClient.refetchQueries({ queryKey: familyKey(userId) });
  }, [queryClient, userId]);

  const { data: cached, isError, isFetching } = family;
  const state = useMemo((): SessionState => {
    if (session === undefined) return { status: 'loading' };
    if (session === null) return { status: 'signedOut' };
    // A cached "no family" may be out of date (made on another device): wait for the fresh answer.
    if (cached && !(cached.status === 'noFamily' && isFetching)) return cached;
    // Online but failing (or a removed member whose session is ending): treat as no family for now.
    if (isError) return { status: 'noFamily', userId: session.user.id, suggestedName: suggestedName(session.user) };
    return { status: 'loading' };
  }, [session, cached, isError, isFetching]);

  const familyId = state.status === 'ready' ? state.family.id : null;
  useEffect(() => {
    if (userId) tracker.identify(userId, familyId);
  }, [tracker, userId, familyId]);

  const api = useMemo(() => familyApi(client), [client]);
  // Spec 035: the calendar's "today" is in the family's home time zone; the first device to open
  // the app sets it (a no-op once set, and offline it simply waits for the next start).
  useEffect(() => {
    if (familyId) void api.claimHomeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }, [api, familyId]);

  const signOut = useCallback(async () => {
    await beforeSignOut?.().catch(() => undefined);
    await client.auth.signOut().catch(() => undefined);
    // Offline with an expired token, Supabase's sign-out returns early and keeps the session on the
    // device; it's removed here, so the next start doesn't sign this person back in.
    await forgetStoredSession?.();
    setSession(null);
    queryClient.clear();
    // The saved copy too, now: the cache is only written to the device every second or so.
    await persister?.removeClient();
    if (userId) await clearDevice?.(userId);
    tracker.reset();
  }, [client, queryClient, persister, clearDevice, beforeSignOut, forgetStoredSession, userId, tracker]);

  const review = session?.user.app_metadata?.review === true;
  const value = useMemo(() => ({ state, client, api, tracker, review, refresh, signOut }), [state, client, api, tracker, review, refresh, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession needs a SessionProvider');
  return value;
}

/** Routes anyone can open; the rest need a signed-in member (design/flows.md). */
// `r`: a shared recipe (spec 019), `e` a shared event (spec 042), `g` a shared grocery list (spec 072) and `l` a shared list (spec 106), open to anyone, signed in or not. `oauth`: an AI assistant asking
// to connect (spec 023); it signs people in itself, so it can bring them back with the request.
const PUBLIC = new Set(['welcome', 'auth', 'join', 'r', 'e', 'g', 'l', 'oauth']);

/** Onboarding steps someone without a family can open (spec 084): the family is made on name-cocon. */
const BEFORE_FAMILY = new Set([undefined, 'index', 'about-you', 'name-cocon', 'join']);

/**
 * The onboarding step a member resumes on (spec 084 FR-007), or null once they're done.
 * A member with no saved step starts on About you.
 */
export function onboardingStep(state: SessionState): string | null {
  if (state.status !== 'ready' || state.me.onboarding_completed_at) return null;
  return state.me.onboarding_step ?? 'about-you';
}

/**
 * Where the gate sends someone, or null to stay. `segments` are Expo Router's route segments
 * ("onboarding", "about-you" for /onboarding/about-you; "(tabs)" for the tabs). `opened` is the page a
 * link opened, kept through sign-in (spec 054 FR-002); left out after signing out. `resumeStep`: the
 * onboarding step of a member who hasn't finished it (spec 084), from onboardingStep().
 */
export function gateRedirect(
  status: SessionState['status'],
  segments: readonly string[],
  opened?: string,
  resumeStep?: string | null,
): string | null {
  const [first = '', second] = segments;
  const isPublic = PUBLIC.has(first);
  switch (status) {
    case 'loading':
      return null;
    case 'signedOut': {
      if (isPublic && !(first === 'welcome' && second === 'family')) return null;
      const next = first === 'welcome' || first === 'onboarding' ? '/' : safeNext(opened);
      return next === '/' ? '/welcome' : `/welcome?next=${encodeURIComponent(next)}`;
    }
    case 'noFamily':
      if (first === 'join' || first === 'auth' || first === 'r' || first === 'e' || first === 'l' || first === 'oauth') return null;
      // Welcome's language pill (spec 084 FR-008) opens the Language page.
      if (first === 'settings' && second === 'language') return null;
      return first === 'onboarding' && BEFORE_FAMILY.has(second) ? null : '/onboarding';
    case 'ready':
      if (resumeStep) {
        if (first === 'onboarding' || first === 'join' || first === 'auth' || first === 'oauth') return null;
        if (first === 'settings' && second === 'language') return null;
        return `/onboarding/${resumeStep}`;
      }
      return first === 'welcome' || first === 'onboarding' ? '/' : null;
  }
}

/**
 * Whether the gate hides the screen with the plain page: while a redirect is on its way, and while the
 * family loads on an app page (signing in opens Home first; its empty tabs would flash before a
 * newcomer is sent to onboarding). Public pages (Welcome, Join, shared links) stay visible.
 */
export function gateCovers(status: SessionState['status'], segments: readonly string[], target: string | null): boolean {
  return target !== null || (status === 'loading' && !PUBLIC.has(segments[0] ?? ''));
}

/**
 * The page on screen as a path with its query ("/calendar/<id>?date=2026-11-12"): `params` are
 * Expo Router's global search params, which also hold the route's own segments ([id]), left out here.
 */
export function openedPath(pathname: string, segments: readonly string[], params: Record<string, string | string[] | undefined>): string {
  const own = new Set(segments.map((s) => /^\[(?:\.\.\.)?(.+)\]$/.exec(s)?.[1]).filter((name) => name !== undefined));
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (own.has(key) || value === undefined) continue;
    for (const v of Array.isArray(value) ? value : [value]) query.append(key, v);
  }
  const qs = query.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
