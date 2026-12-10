import { useState } from 'react';
import { View } from 'react-native';
import { ActivityRow, Dialog } from '@cocon/ui';
import { RestoreKind, UndoKind, type ActivityEntry, type Tracker, type UndoConflict } from '@cocon/schemas';
import { strings } from '../../strings';
import { useToast } from '../../lib/toast';
import { conflictText, describeEntry, type UndoOutcome } from '../../lib/activity';
import type { Member } from '../../lib/session';

const a = strings.activity;

export interface ActivityEntriesProps {
  entries: readonly ActivityEntry[];
  members: readonly Pick<Member, 'id' | 'user_id' | 'display_name' | 'color' | 'joined_at'>[];
  tracker: Tracker;
  /** Undo or Restore, as the member (lib/activity.ts › undoActivity). */
  onUndo: (entry: ActivityEntry, skipChanged: boolean) => Promise<UndoOutcome>;
  /** Offline: Undo and Restore are off. */
  readOnly?: boolean;
  now?: Date;
  /** The member's Time format (spec 029), for an event's "Wed, 10:00". */
  use24h?: boolean;
  /** Home v2's rows (spec 096 FR-014): 48 tall, the person's circle for an assistant's change too. */
  compact?: boolean;
}

/**
 * Entries as ActivityRows, AI ones with Undo (spec 026 US2): "Undone" when done; when someone changed
 * part of it since, a Dialog says who and what, then undoes only the rest.
 */
export function ActivityEntries({ entries, members, tracker, onUndo, readOnly, now = new Date(), use24h, compact }: ActivityEntriesProps) {
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const [asking, setAsking] = useState<{ entry: ActivityEntry; conflicts: UndoConflict[] } | null>(null);

  const run = async (entry: ActivityEntry, skipChanged: boolean) => {
    setAsking(null);
    setBusy(entry.key);
    const restoring = RestoreKind.safeParse(entry.kind).success;
    const outcome = await onUndo(entry, skipChanged);
    setBusy(null);
    switch (outcome.status) {
      case 'done':
        if (restoring) tracker.track('ai_delete_restored', {});
        else tracker.track('ai_change_undone', { kind: UndoKind.parse(outcome.result.kind) });
        toast.show({ text: restoring ? a.restored : a.undone });
        break;
      case 'conflicts':
        toast.hide();
        setAsking({ entry, conflicts: outcome.conflicts });
        break;
      case 'nothing':
        toast.show({ text: a.nothingLeft, tone: 'warn' });
        break;
      case 'expired':
        toast.show({ text: a.expired, tone: 'warn' });
        break;
      case 'failed':
        toast.show({ text: restoring ? a.restoreFailed : a.undoFailed, tone: 'warn' });
        break;
    }
  };

  return (
    <>
      <View role="list">
        {entries.map((entry, i) => {
          const view = describeEntry(entry, members, now, use24h);
          return (
            <ActivityRow
              key={entry.key}
              last={i === entries.length - 1}
              badge={compact ? view.person : view.badge}
              compact={compact}
              title={view.title}
              sub={view.sub}
              action={
                view.action
                  ? {
                      label: view.action === 'restore' ? a.restore : a.undo,
                      accessibilityLabel: view.action === 'restore' ? a.restoreA11y(view.title) : a.undoA11y(view.title),
                      onPress: () => void run(entry, false),
                      disabled: readOnly || busy !== null,
                    }
                  : undefined
              }
            />
          );
        })}
      </View>
      <Dialog
        visible={asking !== null}
        icon="warning"
        title={a.conflictTitle}
        body={asking ? conflictText(asking.conflicts, members) : ''}
        confirmLabel={a.undoRest}
        onConfirm={() => {
          if (asking) void run(asking.entry, true);
        }}
        cancelLabel={a.cancel}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
