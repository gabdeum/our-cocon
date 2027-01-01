import { useMemo, useState } from 'react';
import { router, type Href } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { leaveJoinedList, type JoinedList } from '@cocon/data';
import { Dialog, IconButton, PublicListFrameProvider } from '@cocon/ui';
import { joinedListsKey } from '../../lib/joined-lists';
import { useOnline } from '../../lib/online';
import { pickChanges } from '../../lib/recipe-lists';
import { useSession } from '../../lib/session';
import { sharedListKey } from '../../lib/shared-list';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { SharedList } from '../shared/SharedList';
import { SharedListView } from '../shared/SharedListView';
import { ChooseRecipesSheet } from './ChooseRecipesSheet';
import { useJoinedRecipes } from './use-joined-recipes';
import { useFamilyRecipes } from './use-recipe-lists';

const v = strings.sharedList;

export interface JoinedListScreenProps {
  /** Undefined while it loads; null once its link has stopped, or it was removed. */
  list: JoinedList | null | undefined;
  failed: boolean;
  onRetry: () => void;
  /** Left out beside the Lists column. */
  onBack?: () => void;
  /** Removed from the cocon. */
  onLeft: () => void;
}

/**
 * A list another cocon shares, in the app (spec 120 FR-002, FR-005): its page as its link shows it, with the
 * way back and "Remove from your cocon". On a recipe list people can edit, "Add your recipes".
 */
export function JoinedListScreen({ list, failed, onRetry, onBack, onLeft }: JoinedListScreenProps) {
  const { state, client, tracker } = useSession();
  const queryClient = useQueryClient();
  const toast = useToast();
  const online = useOnline();
  const familyId = state.status === 'ready' ? state.family.id : '';
  const [asking, setAsking] = useState(false);
  const [choosing, setChoosing] = useState<{ before: ReadonlySet<string>; now: ReadonlySet<string> } | null>(null);
  const [saving, setSaving] = useState(false);
  const canAdd = list?.type === 'recipe' && list.access === 'edit';
  const family = useFamilyRecipes(canAdd);
  const save = useJoinedRecipes();

  const frame = useMemo(
    () => ({
      topBar: {
        back: onBack ? { label: strings.lists.classic.back, onPress: onBack } : undefined,
        title: list?.name,
        titleMode: 'onScroll' as const,
        actions: list ? <IconButton icon="trash" label={v.leave} variant="round" onPress={() => setAsking(true)} disabled={!online} /> : undefined,
      },
    }),
    [onBack, list, online],
  );

  const leave = async () => {
    setAsking(false);
    if (!list) return;
    try {
      await leaveJoinedList(client, list.id);
    } catch {
      toast.show({ text: v.leaveFailed, tone: 'warn' });
      return;
    }
    tracker.track('shared_list_left', { type: list.type });
    onLeft();
    void queryClient.invalidateQueries({ queryKey: joinedListsKey(familyId) });
    toast.show({ text: v.left });
  };
  const done = async () => {
    if (!choosing || !list || saving) return;
    const change = pickChanges(choosing.before, choosing.now);
    if (change.add.length + change.remove.length > 0) {
      setSaving(true);
      const ok = await save(list.id, change, 'list');
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: sharedListKey(list.token) });
      // The ticks stay for another try.
      if (!ok) return;
    }
    setChoosing(null);
  };

  return (
    <PublicListFrameProvider value={frame}>
      {list ? (
        <SharedListView
          key={list.id}
          token={list.token}
          guest={list.guest}
          onOpenRecipe={(recipe) => router.push(`/lists/joined/${list.id}/recipes/${recipe}` as Href)}
          onAddRecipes={
            canAdd
              ? () => {
                  const ours = new Set(list.ours);
                  setChoosing({ before: ours, now: ours });
                }
              : undefined
          }
        />
      ) : (
        <SharedList
          load={list === null ? { kind: 'not_shared' } : failed ? 'failed' : undefined}
          use24h={false}
          onRetry={onRetry}
          onTick={() => Promise.resolve('failed')}
          onEdit={() => Promise.resolve('failed')}
          copy={() => Promise.resolve()}
        />
      )}
      {choosing && list ? (
        <ChooseRecipesSheet
          listName={list.name}
          title={v.addRecipes}
          recipes={family.own}
          photoUrls={family.photoUrls}
          failed={family.failed}
          onRetry={family.onRetry}
          picked={choosing.now}
          onPick={(now) => setChoosing((s) => (s ? { ...s, now } : s))}
          action={strings.lists.recipes.save}
          onAction={() => void done()}
          busy={saving}
          dirty={choosing.now !== choosing.before}
          online={online}
          onClose={() => setChoosing(null)}
        />
      ) : null}
      <Dialog
        visible={asking}
        title={v.leaveTitle(list?.name ?? '')}
        body={v.leaveBody}
        confirmLabel={v.leaveConfirm}
        onConfirm={() => void leave()}
        cancelLabel={v.leaveKeep}
        onCancel={() => setAsking(false)}
      />
    </PublicListFrameProvider>
  );
}
