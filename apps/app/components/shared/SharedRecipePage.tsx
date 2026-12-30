import { useEffect, useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { createTracker } from '@cocon/schemas';
import { playChime, vibrateDone } from '../../lib/chime';
import { clearPendingSave, pendingSave, pendingSavePath, rememberPendingSave, type PendingSave } from '../../lib/pending-save';
import { saveSharedRecipe } from '../../lib/save-shared';
import { loadSharedListRecipe } from '../../lib/shared-list';
import { loadSharedRecipe, sharedListRecipeKey, sharedRecipeKey } from '../../lib/shared-recipe';
import { useSession } from '../../lib/session';
import { TimersProvider } from '../../lib/timer-store';
import { anonymousTracker, config } from '../../lib/tracker';
import { TimerAlerts } from '../timers/TimerAlerts';
import { WebHead } from '../WebHead';
import { SharedRecipe } from './SharedRecipe';

// Timers on this page send nothing: their events would carry the viewer's identity (constitution VI).
const silent = createTracker(null);

/**
 * A shared recipe, view only, for anyone with the link: its own (`/r/[token]`, spec 019), or one of a
 * shared recipe list (`/l/[token]/recipes/[id]`, spec 114 FR-012, `listRecipe`).
 */
export function SharedRecipePage({ token, listRecipe }: { token: string; listRecipe?: string }) {
  const { state, client, refresh } = useSession();
  const endpoint = { supabaseUrl: config.supabaseUrl, anonKey: config.supabaseAnonKey };
  const shared = useQuery({
    queryKey: listRecipe === undefined ? sharedRecipeKey(token) : sharedListRecipeKey(token, listRecipe),
    queryFn: () => (listRecipe === undefined ? loadSharedRecipe(token, endpoint) : loadSharedListRecipe(token, listRecipe, endpoint)),
    staleTime: 0,
    retry: 1,
  });
  const load = shared.data ?? (shared.isError ? 'failed' : undefined);
  const recipe = shared.data?.kind === 'shared' ? shared.data : null;
  const link = useMemo<PendingSave>(() => ({ token, ...(listRecipe === undefined ? {} : { recipe: listRecipe }) }), [token, listRecipe]);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // One save at a time: a second tap, or the page coming back, never makes two copies.
  const busy = useRef(false);

  const familyId = state.status === 'ready' ? state.family.id : null;
  const save = useMemo(
    () => async () => {
      if (!recipe) return;
      if (state.status === 'signedOut') {
        await rememberPendingSave(link);
        router.push(`/welcome?next=${encodeURIComponent(pendingSavePath(link))}`);
        return;
      }
      if (state.status === 'noFamily') {
        await rememberPendingSave(link);
        router.push('/welcome/family');
        return;
      }
      if (!familyId || busy.current) return;
      busy.current = true;
      setSaving(true);
      setSaveFailed(false);
      await clearPendingSave();
      const id = await saveSharedRecipe(client, familyId, recipe.recipe, recipe.photoUrls);
      busy.current = false;
      setSaving(false);
      if (!id) {
        setSaveFailed(true);
        return;
      }
      // The family is already loaded: refreshing it must not hold up opening the new recipe.
      void refresh();
      router.replace(`/recipes/${id}`);
    },
    [recipe, state.status, familyId, client, link, refresh],
  );

  // Back from signing in or setting up a family: save what was waiting for this link.
  useEffect(() => {
    // Only once there's a family to save into; before that, the button asks again.
    if (!recipe || state.status !== 'ready') return;
    let live = true;
    void pendingSave().then((waiting) => {
      if (live && waiting && pendingSavePath(waiting) === pendingSavePath(link)) void save();
    });
    return () => {
      live = false;
    };
  }, [recipe, state.status, link, save]);

  // Its timers are keyed by the link, and in a list by the recipe too.
  const timers = listRecipe === undefined ? token : `${token}-${listRecipe}`;
  const name = recipe?.recipe.name;
  return (
    <TimersProvider userId={`shared-${timers}`} storage={AsyncStorage} tracker={silent}>
      <WebHead>
        <meta name="robots" content="noindex" />
        {name ? <title>{`${name} · Our Cocon`}</title> : null}
        {name ? <meta property="og:title" content={name} /> : null}
      </WebHead>
      <SharedRecipe
        load={load}
        token={timers}
        tracker={anonymousTracker}
        timerTracker={silent}
        onRetry={() => void shared.refetch()}
        onSave={() => void save()}
        saving={saving}
        saveFailed={saveFailed}
      />
      <TimerAlerts chime={playChime} vibrate={vibrateDone} />
    </TimersProvider>
  );
}
