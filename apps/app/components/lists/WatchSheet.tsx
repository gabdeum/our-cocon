import { useState } from 'react';
import { View } from 'react-native';
import { memberInitials } from '@cocon/schemas';
import type { WeekStartsOn } from '@cocon/calendar';
import { BottomSheet, Button, DateGrid, Dialog, FieldWarning, Link, MemberPickerChip, PillRow, Text } from '@cocon/ui';
import { weekdayLetters } from '../../lib/calendar-month';
import { dateGridMonth, shiftMonth } from '../../lib/event-form';
import { watchDay } from '../../lib/movies';
import type { Member } from '../../lib/session';
import { strings } from '../../strings';

const w = strings.lists.movies.watch;

export type WatchSaveOutcome = 'saved' | 'taken' | 'failed';

export interface WatchSheetProps {
  /** Null: "Other day", a new watch. Else the watch being changed. */
  watch: { id: string; watched_on: string; who: readonly string[] } | null;
  members: readonly Member[];
  today: string;
  weekStartsOn: WeekStartsOn;
  online: boolean;
  onSave: (change: { watched_on: string; who: string[] }) => Promise<WatchSaveOutcome>;
  /** Changing a watch only. */
  onDelete?: () => Promise<boolean>;
  onClose: () => void;
}

/**
 * FR-006: "Other day" logs a watch on a picked day; tapping a watch in the log changes its day or
 * who watched, or deletes it (confirmed). Days ahead of today can't be picked; the whole family is
 * picked to start with, as the eye does.
 */
export function WatchSheet({ watch, members, today, weekStartsOn, online, onSave, onDelete, onClose }: WatchSheetProps) {
  const [day, setDay] = useState<string | null>(watch?.watched_on ?? null);
  const [month, setMonth] = useState(`${(watch?.watched_on ?? today).slice(0, 7)}-01`);
  const [who, setWho] = useState<string[]>(watch ? [...watch.who] : members.map((m) => m.id));
  const [warning, setWarning] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const grid = dateGridMonth(month, today, weekStartsOn, undefined, today);
  const initials = memberInitials(members);
  const dirty = watch ? day !== watch.watched_on || who.join() !== [...watch.who].join() : day !== null;

  const save = async () => {
    if (!day) return;
    if (who.length === 0) {
      setWarning(w.needWho);
      return;
    }
    setBusy(true);
    setWarning(null);
    const outcome = await onSave({ watched_on: day, who });
    setBusy(false);
    if (outcome === 'saved') onClose();
    else setWarning(outcome === 'taken' ? w.taken : w.saveFailed);
  };

  return (
    <>
      <BottomSheet
        visible={!confirm}
        title={watch ? w.editTitle : w.addTitle}
        closeLabel={strings.lists.movies.page.close}
        closeButton
        dirty={dirty}
        onClose={onClose}
        footer={<Button label={w.save} variant="ink" block disabled={!online || !day} busy={busy} onPress={() => void save()} />}
      >
        <View className="gap-8">
          <Text size={15} weight="800" role="heading" aria-level={3}>
            {day ? `${w.day} · ${watchDay(day)}` : w.pickDay}
          </Text>
          <DateGrid
            title={grid.title}
            weekdays={weekdayLetters(weekStartsOn)}
            weeks={grid.weeks}
            selected={day}
            onSelect={setDay}
            previous={{ label: w.previousMonth, onPress: () => setMonth(shiftMonth(month, -1)) }}
            next={{ label: w.nextMonth, onPress: () => setMonth(shiftMonth(month, 1)) }}
          />
        </View>
        <View className="gap-8">
          <Text size={15} weight="800" role="heading" aria-level={3}>
            {w.who}
          </Text>
          <PillRow>
            {members.map((m) => (
              <MemberPickerChip
                key={m.id}
                name={m.display_name}
                initial={initials.get(m.id) ?? '?'}
                color={m.color}
                selected={who.includes(m.id)}
                onPress={() => setWho((list) => (list.includes(m.id) ? list.filter((x) => x !== m.id) : [...list, m.id]))}
              />
            ))}
          </PillRow>
          {warning ? <FieldWarning text={warning} /> : null}
        </View>
        {watch && onDelete ? <Link label={w.delete} tone="danger" onPress={() => setConfirm(true)} disabled={!online} /> : null}
      </BottomSheet>
      <Dialog
        visible={confirm}
        title={w.deleteTitle}
        body={w.deleteBody}
        confirmLabel={w.deleteConfirm}
        cancelLabel={w.keep}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          void onDelete?.().then((ok) => {
            if (ok) onClose();
            else {
              setConfirm(false);
              setWarning(w.saveFailed);
            }
          });
        }}
      />
    </>
  );
}
