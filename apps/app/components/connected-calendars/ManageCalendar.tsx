import { useRef, useState } from 'react';
import { View } from 'react-native';
import { OUTGOING_CALENDAR_NAME_MAX, type OutgoingCalendar, type OutgoingCalendarUpdate } from '@cocon/schemas';
import { Button, Dialog, Link, PushedScreen, ScopeTag, Text, TextField } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { OfflineBanner } from '../sync/OfflineBanner';
import { AddToCalendarTabs, type LinkActions } from './AddToCalendarTabs';
import { ChoicesHeading, nobody, OptionChoices, WhoChoices, type OptionField, type WhoChoice } from './CalendarChoices';
import { nameProblem } from './NewCalendar';

const c = strings.connectedCalendars;

export interface ManageCalendarProps extends Omit<LinkActions, 'screen'> {
  calendar: OutgoingCalendar;
  members: readonly { id: string; display_name: string }[];
  myMemberId: string;
  /** Each throws when the database refuses. */
  onUpdate: (change: OutgoingCalendarUpdate) => Promise<void>;
  /** Returns the new token. */
  onReset: () => Promise<string>;
  onDelete: () => Promise<void>;
  onBack: () => void;
  readOnly?: boolean;
}

/**
 * Manage one calendar (099 FR-008): its name (tap to edit), Whose plans?, What to include and Add it
 * to your calendar, as in the create flow; each change saves at once with "Saved". Reset link and
 * Delete calendar ask first. A change that leaves nobody ticked isn't saved: the tick list says why.
 */
export function ManageCalendar(p: ManageCalendarProps) {
  const toast = useToast();
  const [cal, setCal] = useState(p.calendar);
  const [who, setWho] = useState<WhoChoice>(p.calendar);
  const [name, setName] = useState<string | null>(null);
  const [ask, setAsk] = useState<'reset' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);
  const savingName = useRef(false);
  const off = p.readOnly || busy;

  const save = async (change: OutgoingCalendarUpdate, field: 'name' | 'people' | OptionField) => {
    const before = cal;
    setCal({ ...cal, ...change });
    try {
      await p.onUpdate(change);
      p.tracker.track('outgoing_calendar_updated', { field });
      toast.show({ text: c.saved });
      return true;
    } catch {
      setCal(before);
      toast.show({ text: c.saveFailed, tone: 'warn' });
      return false;
    }
  };

  const changeWho = (next: WhoChoice) => {
    setWho(next);
    if (nobody(next)) return;
    void save({ people_member_ids: next.people_member_ids, include_everyone: next.include_everyone, include_others: next.include_others }, 'people').then((ok) => {
      if (!ok) setWho(cal);
    });
  };

  const saveName = async () => {
    if (name === null || savingName.current) return;
    const trimmed = name.trim();
    if (nameProblem(trimmed)) return;
    savingName.current = true;
    try {
      if (trimmed !== cal.name && !(await save({ name: trimmed }, 'name'))) return;
      setName(null);
    } finally {
      savingName.current = false;
    }
  };

  const reset = async () => {
    setAsk(null);
    setBusy(true);
    try {
      const token = await p.onReset();
      setCal((current) => ({ ...current, token }));
      p.tracker.track('outgoing_calendar_link_reset', {});
      toast.show({ text: c.saved });
    } catch {
      toast.show({ text: c.saveFailed, tone: 'warn' });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setAsk(null);
    setBusy(true);
    try {
      await p.onDelete();
      p.tracker.track('outgoing_calendar_deleted', {});
      p.onBack();
    } catch {
      setBusy(false);
      toast.show({ text: c.saveFailed, tone: 'warn' });
    }
  };

  const problem = name === null ? null : nameProblem(name);
  return (
    <PushedScreen className="gap-24" topBar={{ back: { label: c.backToList, onPress: p.onBack }, title: cal.name, titleMode: 'onScroll' }}>
      {/* Spec 100 FR-012: the "Just for you" tag. */}
      <ScopeTag scope="you" label={strings.settings.scope.you} />
      <OfflineBanner screen="settings" tracker={p.tracker} />
      {name === null ? (
        // The name is the title: tap it to edit (UI doc › Manage screen).
        <Link label={cal.name} accessibilityLabel={`${c.editName}: ${cal.name}`} tone="ink" size={28} weight="900" icon="edit" disabled={off} onPress={() => setName(cal.name)} />
      ) : (
        <TextField
          label={c.nameLabel}
          value={name}
          autoFocus
          maxLength={OUTGOING_CALENDAR_NAME_MAX}
          hint={c.nameHint}
          warning={problem ?? undefined}
          onChangeText={setName}
          // Saves when the field is left or Return is pressed; a name that can't be saved stays open.
          onBlur={() => void saveName()}
          onSubmitEditing={() => void saveName()}
          returnKeyType="done"
        />
      )}

      <View role="region" aria-label={c.whoTitle} className="gap-8">
        <ChoicesHeading>{c.whoTitle}</ChoicesHeading>
        <Text size={15} weight="600" color="ink-muted">
          {c.whoHint}
        </Text>
        <WhoChoices value={who} members={p.members} myMemberId={p.myMemberId} onChange={changeWho} disabled={off} />
      </View>

      <View role="region" aria-label={c.optionsTitle} className="gap-8">
        <ChoicesHeading>{c.optionsTitle}</ChoicesHeading>
        <OptionChoices value={cal} onChange={(change, field) => void save(change, field)} disabled={off} />
      </View>

      <View role="region" aria-label={c.addTitle} className="gap-8">
        <ChoicesHeading>{c.addTitle}</ChoicesHeading>
        <AddToCalendarTabs token={cal.token} copy={p.copy} openUrl={p.openUrl} feedBase={p.feedBase} tracker={p.tracker} screen="manage" />
      </View>

      <View className="gap-12">
        <Button label={c.resetLink} variant="outline" block disabled={off} onPress={() => setAsk('reset')} />
        <Button label={c.deleteCalendar} variant="danger-outline" block disabled={off} onPress={() => setAsk('delete')} />
      </View>

      <Dialog
        visible={ask === 'reset'}
        icon="retry"
        title={c.resetTitle}
        body={c.resetBody}
        confirmLabel={c.reset}
        onConfirm={() => void reset()}
        cancelLabel={c.cancel}
        onCancel={() => setAsk(null)}
      />
      <Dialog
        visible={ask === 'delete'}
        title={c.deleteTitle}
        body={c.deleteBody}
        confirmLabel={c.delete}
        onConfirm={() => void remove()}
        cancelLabel={c.cancel}
        onCancel={() => setAsk(null)}
      />
    </PushedScreen>
  );
}
