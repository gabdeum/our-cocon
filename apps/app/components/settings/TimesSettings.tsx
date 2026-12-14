import { useState } from 'react';
import { View } from 'react-native';
import { SLOT_KEYS, type SlotKey } from '@cocon/schemas/calendar';
import type { Tracker } from '@cocon/schemas';
import { calendarWords, checkSlotTimes, moveSlotEdge, slotNeighbour, toMinutes, type SlotTimes } from '@cocon/calendar';
import { BottomSheet, Icon, ListGroup, ListRow, SheetFooter, Text, TextField } from '@cocon/ui';
import { clock } from '../../lib/clock';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { SettingsGroup, SettingsPage } from './SettingsPage';

const s = strings.settings.times;
const slotName = (slot: SlotKey) => calendarWords.slots[slot];
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface TimesSettingsProps {
  /** The family's times of day (spec 029 FR-009); only the owner changes them. */
  slotTimes: SlotTimes;
  use24h: boolean;
  isOwner: boolean;
  ownerName: string;
  /** Throws when the database refuses. */
  onSaveSlots: (slotTimes: SlotTimes) => Promise<void>;
  onBack: () => void;
  tracker: Tracker;
  readOnly?: boolean;
}

/** The slot sheet's fields as typed, with a warning on the one that's wrong. */
type SlotEdit = { slot: SlotKey; start: string; end: string; warning?: { field: 'start' | 'end'; text: string } };

/**
 * The slot edit's problem, if any: a time like 18:30, an end after the start, and room left for
 * the neighbour whose edge moves with it (Gabriel, 2026-11-02). Then the engine's rule (FR-009).
 */
function slotProblem(times: SlotTimes, e: SlotEdit): SlotEdit['warning'] {
  const endPattern = e.slot === 'evening' ? /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/ : CLOCK;
  if (!CLOCK.test(e.start)) return { field: 'start', text: s.badTime };
  if (!endPattern.test(e.end)) return { field: 'end', text: s.badTime };
  if (toMinutes(e.start) >= toMinutes(e.end)) return { field: 'end', text: s.endBeforeStart };
  const before = slotNeighbour(e.slot, 'start');
  const after = slotNeighbour(e.slot, 'end');
  if (before && toMinutes(e.start) <= toMinutes(times[before].start)) return { field: 'start', text: s.overlap(slotName(e.slot), slotName(before)) };
  if (after && toMinutes(e.end) >= toMinutes(times[after].end)) return { field: 'end', text: s.overlap(slotName(after), slotName(e.slot)) };
  const problem = checkSlotTimes(edited(times, e));
  return problem ? { field: 'start', text: s.overlap(slotName(problem.slot), slotName(problem.previous ?? problem.slot)) } : undefined;
}

const edited = (times: SlotTimes, e: SlotEdit) => moveSlotEdge(moveSlotEdge(times, e.slot, 'start', e.start), e.slot, 'end', e.end);

/**
 * Menu › Times of day (`/settings/times`, spec 100 FR-005; OC-SettingsTimes): the family's five
 * slots, owner only, with the slot sheet moved from the old Calendar settings (spec 029).
 */
export function TimesSettings(p: TimesSettingsProps) {
  const { slotTimes, readOnly } = p;
  const toast = useToast();
  const [editing, setEditing] = useState<SlotEdit | null>(null);
  const [saving, setSaving] = useState(false);
  const hours = (slot: SlotKey) => s.hours(clock(slotTimes[slot].start, p.use24h), clock(slotTimes[slot].end, p.use24h));
  const ownerEdits = p.isOwner && !readOnly;

  async function saveSlot() {
    if (!editing) return;
    const warning = slotProblem(slotTimes, editing);
    if (warning) return setEditing({ ...editing, warning });
    setSaving(true);
    try {
      await p.onSaveSlots(edited(slotTimes, editing));
      p.tracker.track('calendar_settings_changed', { setting: 'times_of_day', value: editing.slot });
      setEditing(null);
    } catch {
      // Failed saves are warn toasts (spec 053 FR-015).
      toast.show({ text: s.saveFailed, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  }

  // What moves with the edge being typed: "Afternoon will end at 18:30."
  const movesWith = (e: SlotEdit, edge: 'start' | 'end') => {
    const neighbour = slotNeighbour(e.slot, edge);
    const time = edge === 'start' ? e.start : e.end;
    if (!neighbour || time === slotTimes[e.slot][edge] || !CLOCK.test(time)) return undefined;
    return s.movesWith(slotName(neighbour), edge === 'start' ? 'end' : 'start', clock(time, p.use24h));
  };

  return (
    <SettingsPage title={s.title} scope="family" onBack={p.onBack} tracker={p.tracker}>
      <SettingsGroup hint={s.hint}>
        <ListGroup>
          {SLOT_KEYS.map((slot, i) => (
            <ListRow
              key={slot}
              title={slotName(slot)}
              trailing={ownerEdits ? { kind: 'chevron', text: hours(slot) } : { kind: 'value', text: hours(slot) }}
              accessibilityLabel={s.slotLabel(slotName(slot), hours(slot))}
              onPress={ownerEdits ? () => setEditing({ slot, start: slotTimes[slot].start, end: slotTimes[slot].end }) : undefined}
              last={i === SLOT_KEYS.length - 1}
            />
          ))}
        </ListGroup>
      </SettingsGroup>
      <View className="flex-row items-center gap-6 px-4">
        <Icon name="lock" size={16} color="inkMuted" />
        <Text size={13} weight="700" color="ink-muted" fit="wrap">
          {s.ownerOnly(p.ownerName)}
        </Text>
      </View>

      <BottomSheet
        visible={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? slotName(editing.slot) : ''}
        closeLabel={s.cancel}
        dirty={editing !== null && (editing.start !== slotTimes[editing.slot].start || editing.end !== slotTimes[editing.slot].end)}
        footer={
          <SheetFooter
            cancel={{ label: s.cancel, onPress: () => setEditing(null) }}
            primary={{ label: s.save, busy: saving, busyLabel: s.saving, onPress: () => void saveSlot() }}
          />
        }
      >
        {editing ? (
          <View className="flex-row gap-8">
            {(['start', 'end'] as const).map((field) => (
              <TextField
                key={field}
                className="flex-1"
                label={field === 'start' ? s.starts : s.ends}
                value={editing[field]}
                keyboardType="numbers-and-punctuation"
                maxLength={5}
                hint={movesWith(editing, field)}
                warning={editing.warning?.field === field ? editing.warning.text : undefined}
                onChangeText={(v) => setEditing({ ...editing, [field]: v, warning: undefined })}
              />
            ))}
          </View>
        ) : null}
      </BottomSheet>
    </SettingsPage>
  );
}
