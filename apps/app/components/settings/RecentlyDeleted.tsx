import { useState } from 'react';
import { View } from 'react-native';
import { BottomSheet, Button, Dialog, Link, ListGroup, ListRow, PushedScreen, RecipeItemSkeleton, Text } from '@cocon/ui';
import type { Tracker } from '@cocon/schemas';
import { strings } from '../../strings';
import { useFailureToast, useToast } from '../../lib/toast';
import { daysLeft, daysSinceDelete } from '../../lib/recipe-delete';
import type { DeletedItem } from '../../lib/recently-deleted';
import type { Member } from '../../lib/session';
import { OfflineBanner } from '../sync/OfflineBanner';
import { useSettingsBack } from './settings-frame';

const d = strings.recentlyDeleted;

export interface RecentlyDeletedProps {
  /** Undefined while loading. Recipes and events, newest first (lib/recently-deleted.ts). */
  items: DeletedItem[] | undefined;
  members: readonly Pick<Member, 'user_id' | 'display_name'>[];
  tracker: Tracker;
  failed?: boolean;
  onRetry: () => void;
  onBack: () => void;
  onRestore: (item: DeletedItem) => Promise<void>;
  onDeleteNow: (item: DeletedItem) => Promise<void>;
  /** Offline: the list stays readable, Restore and Delete now are off. */
  readOnly?: boolean;
  now?: Date;
}

/**
 * Settings › Recently deleted (spec 018, design/flows.md): the family's deleted recipes and (spec
 * 042) events, newest first, each with who deleted it, when, and how long it stays. "Restore" brings one back; tapping
 * a row also offers "Delete now", which removes it for good after a Dialog.
 */
function restoredText(item: DeletedItem): string {
  if (item.kind === 'recipe') return d.restored(item.name);
  if (item.kind === 'event') return d.eventRestored(item.name);
  if (item.kind === 'list') return d.listRestored(item.name);
  return d.reminderRestored(item.name);
}

export function RecentlyDeleted({ items, members, tracker, failed, onRetry, onBack, onRestore, onDeleteNow, readOnly, now = new Date() }: RecentlyDeletedProps) {
  const [selected, setSelected] = useState<DeletedItem | null>(null);
  const [confirm, setConfirm] = useState<DeletedItem | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useFailureToast(items === undefined && failed && d.loadFailed, onRetry);

  const nameOf = (userId: string | null) => members.find((m) => m.user_id === userId)?.display_name ?? strings.recipe.formerMember;

  const restore = async (item: DeletedItem) => {
    setSelected(null);
    setBusy(true);
    try {
      await onRestore(item);
      if (item.kind === 'recipe') tracker.track('recipe_restored', { days_since_delete: daysSinceDelete(item.deleted_at) });
      if (item.kind === 'list' && item.listType) tracker.track('list_restored', { type: item.listType });
      toast.show({ text: restoredText(item) });
    } catch {
      toast.show({ text: d.restoreFailed, tone: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  const deleteNow = async (item: DeletedItem) => {
    setConfirm(null);
    setSelected(null);
    setBusy(true);
    try {
      await onDeleteNow(item);
      toast.hide();
    } catch {
      toast.show({ text: d.deleteFailed, tone: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  const off = readOnly || busy;

  let body;
  // A failed load is a toast with Try again (spec 053 FR-015); the skeleton stays.
  if (items === undefined) {
    body = (
      <View role="progressbar" aria-label={d.loading}>
        <RecipeItemSkeleton />
      </View>
    );
  } else if (items.length === 0) {
    body = (
      <View className="gap-6">
        <Text size={17} weight="900">
          {d.emptyTitle}
        </Text>
        <Text color="ink-muted">{d.emptyBody}</Text>
      </View>
    );
  } else {
    body = (
      <ListGroup>
        {items.map((item, i) => (
          <ListRow
            key={`${item.kind}-${item.id}`}
            title={item.name}
            leading={item.kind === 'list' && item.listType ? { kind: 'list', list: item.listType } : undefined}
            sub={d.sub(nameOf(item.deleted_by), daysSinceDelete(item.deleted_at, now), daysLeft(item.deleted_at, now))}
            onPress={off ? undefined : () => setSelected(item)}
            trailing={{
              kind: 'node',
              node: <Link label={d.restore} accessibilityLabel={d.restoreA11y(item.name)} disabled={off} onPress={() => void restore(item)} />,
            }}
            last={i === items.length - 1}
          />
        ))}
      </ListGroup>
    );
  }

  const back = useSettingsBack({ label: d.back, onPress: onBack });
  return (
    <PushedScreen className="gap-18" topBar={{ back, title: d.title }}>
      <OfflineBanner screen="settings" tracker={tracker} />
      {body}
      <BottomSheet visible={selected !== null} onClose={() => setSelected(null)} title={selected?.name ?? ''} closeLabel={strings.settings.family.close}>
        {selected ? (
          <View className="gap-10">
            <Button label={d.restore} variant="olive" block onPress={() => void restore(selected)} />
            <Link label={d.deleteNow} tone="danger" onPress={() => setConfirm(selected)} />
          </View>
        ) : null}
      </BottomSheet>
      <Dialog
        visible={confirm !== null}
        title={d.deleteNowTitle(confirm?.name ?? '')}
        body={confirm?.kind === 'recipe' ? d.deleteNowBody : confirm?.kind === 'list' ? d.listDeleteNowBody : d.eventDeleteNowBody}
        confirmLabel={d.deleteNow}
        onConfirm={() => {
          if (confirm) void deleteNow(confirm);
        }}
        cancelLabel={d.keep}
        onCancel={() => setConfirm(null)}
      />
    </PushedScreen>
  );
}
