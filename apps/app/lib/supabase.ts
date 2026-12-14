import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import type { Database } from '@cocon/schemas';
import { watchReadOnly } from './read-only';
import { config } from './tracker';

export type Client = SupabaseClient<Database>;

/**
 * The app's one Supabase client (constitution II: the app talks to Supabase directly, RLS is the
 * boundary). PKCE sign-in; the session is kept in the browser's storage on the web and in
 * AsyncStorage on iOS, and refreshed in the background (spec 003 FR-001b).
 */
// Supabase's own default key, named so storedSession() reads the same entry.
const storageKey = `sb-${new URL(config.supabaseUrl).hostname.split('.')[0]}-auth-token`;

export const supabase: Client = createClient<Database>(config.supabaseUrl, config.supabaseAnonKey, {
  auth: {
    flowType: 'pkce',
    storageKey,
    ...(Platform.OS === 'web' ? {} : { storage: AsyncStorage }),
    autoRefreshToken: true,
    persistSession: true,
    // /auth/callback exchanges the code itself, so it can show what went wrong.
    detectSessionInUrl: false,
  },
  // Spec 095 FR-014: a write refused for a read-only family opens the paywall (lib/read-only.ts).
  global: { fetch: watchReadOnly((...args) => fetch(...args)) },
});

/**
 * The session saved on the device, as it is, even with an expired access token. Offline, Supabase
 * can't refresh that token and answers "no session" (after half a minute of retries), though the
 * person never signed out: the app opens on their cached data with this instead (spec 004).
 * Signing out removes it, so null means signed out.
 */
export async function storedSession(): Promise<Session | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(storageKey) : await AsyncStorage.getItem(storageKey);
    const session = raw ? (JSON.parse(raw) as Partial<Session>) : null;
    return session?.user?.id && session.refresh_token ? (session as Session) : null;
  } catch {
    return null;
  }
}

/**
 * Removes the saved session. Offline with an expired token, Supabase's own sign-out stops before
 * removing it (it can't load the session to revoke it), and storedSession() would sign the person
 * back in: signing out always ends with this.
 */
export async function forgetStoredSession(): Promise<void> {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(storageKey);
    else await AsyncStorage.removeItem(storageKey);
  } catch {
    // Nothing saved, or storage unavailable: nothing to forget.
  }
}
