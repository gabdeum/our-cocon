import { useState } from 'react';
import { View } from 'react-native';
import { Dialog, Link, Text } from '@cocon/ui';
import { minutesSince } from '../../lib/lists';
import { useClock } from '../../lib/use-clock';
import { strings } from '../../strings';

const l = strings.lists;
const g = l.guestEdit;

/** The last changes made through the list's link, and how to take them back (spec 117 FR-005). */
export interface GuestEdit {
  id: string;
  editedAt: string;
  /** 'changed': the family changed the same things since, so it asks first; `force` goes on. */
  undo: (force: boolean) => Promise<'done' | 'changed'>;
}

/** "Changed via the shared link · 2 min ago · Undo", under a list's name (OC-ListEditedByGuest). */
export function GuestEditLine({ edit, online, now: fixed }: { edit: GuestEdit; online: boolean; now?: number }) {
  const now = useClock(fixed);
  const [busy, setBusy] = useState(false);
  // The changes the question is about: a newer change from a guest isn't undone by an old answer.
  const [asking, setAsking] = useState<GuestEdit | null>(null);
  const undo = async (what: GuestEdit, force: boolean) => {
    setAsking(null);
    setBusy(true);
    const result = await what.undo(force);
    setBusy(false);
    if (result === 'changed') setAsking(what);
  };
  return (
    <View className="flex-row flex-wrap items-center gap-x-8">
      <Text variant="caption" weight="700" color="ink-muted" className="shrink">
        {l.changedViaLink(strings.time.ago(minutesSince(edit.editedAt, now)))}
      </Text>
      <Link label={g.undo} size={14} underline disabled={busy || !online} onPress={() => void undo(edit, false)} />
      <Dialog
        visible={asking !== null}
        icon="undo"
        title={g.title}
        body={g.body}
        confirmLabel={g.confirm}
        onConfirm={() => {
          if (asking) void undo(asking, true);
        }}
        cancelLabel={g.keep}
        onCancel={() => setAsking(null)}
      />
    </View>
  );
}
