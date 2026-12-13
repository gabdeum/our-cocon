import { useState } from 'react';
import { View } from 'react-native';
import { defaultOutgoingCalendar, OUTGOING_CALENDAR_NAME_MAX, OutgoingCalendarName, type OutgoingCalendarSettings } from '@cocon/schemas';
import { Button, FormScreen, IconButton, Link, QuestionProgress, Text, TextField } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { AddToCalendarTabs, type LinkActions } from './AddToCalendarTabs';
import { nobody, OptionChoices, WhoChoices } from './CalendarChoices';

const c = strings.connectedCalendars;
const STEPS = 4;

export interface NewCalendarProps extends Omit<LinkActions, 'screen'> {
  familyName: string;
  members: readonly { id: string; display_name: string }[];
  myMemberId: string;
  /** Saves the calendar (step 3) and returns its token; throws when the database refuses. */
  onCreate: (settings: OutgoingCalendarSettings) => Promise<{ id: string; token: string }>;
  /** ✕ before or after saving, or Done. */
  onClose: () => void;
  readOnly?: boolean;
}

/** A name's problem in the app's words, or null. */
export function nameProblem(name: string): string | null {
  const result = OutgoingCalendarName.safeParse(name);
  if (result.success) return null;
  return result.error.issues[0]?.message === 'name_too_long' ? c.nameTooLong(OUTGOING_CALENDAR_NAME_MAX) : c.nameRequired;
}

/**
 * New calendar (099 FR-003, full-screen; a centred card from 600): Name → Whose plans? → What to
 * include → Add it to your calendar. Back (the progress bar) and ✕ work at each step, and nothing is
 * saved until "Create calendar". Step 4 has only Done and ✕: the calendar is saved (build plan Q12).
 */
export function NewCalendar(p: NewCalendarProps) {
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OutgoingCalendarSettings>(() => defaultOutgoingCalendar(p.myMemberId, c.defaultName(p.familyName).slice(0, OUTGOING_CALENDAR_NAME_MAX)));
  const [touchedName, setTouchedName] = useState(false);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ id: string; token: string } | null>(null);

  const problem = nameProblem(draft.name);
  const canNext = step === 0 ? problem === null : step === 1 ? !nobody(draft) : true;

  const create = async () => {
    setSaving(true);
    try {
      const saved = await p.onCreate({ ...draft, name: draft.name.trim() });
      p.tracker.track('outgoing_calendar_created', {
        people_count: draft.people_member_ids.length,
        includes_everyone: draft.include_everyone,
        include_own_private: draft.include_own_private,
        include_secret: draft.include_secret,
        include_notes: draft.include_notes,
      });
      setCreated(saved);
      setStep(3);
    } catch {
      toast.show({ text: c.saveFailed, tone: 'warn' });
    } finally {
      setSaving(false);
    }
  };

  const next = () => {
    if (step === 0) setTouchedName(true);
    if (!canNext) return;
    if (step === 2) void create();
    else setStep(step + 1);
  };

  const title = [c.nameTitle, c.whoTitle, c.optionsTitle, c.addTitle][step] ?? c.nameTitle;
  return (
    <FormScreen
      card
      onDismiss={p.onClose}
      bar={
        <View className="flex-row items-center gap-12">
          <IconButton icon="close" label={c.close} variant="card" iconSize={20} onPress={p.onClose} />
          <QuestionProgress
            thin
            count={STEPS}
            current={step}
            label={c.progress(step + 1, STEPS)}
            // Back to a step already done, until the calendar is saved.
            onSelect={{ go: setStep, canSelect: () => created === null }}
            segmentLabel={(i) => c.goToStep(i + 1, STEPS)}
          />
          <Text variant="caption" weight="800" color="ink-muted" tabular>
            {`${step + 1}/${STEPS}`}
          </Text>
        </View>
      }
      footer={
        step === 3 ? (
          <Button label={c.done} block onPress={p.onClose} />
        ) : (
          <>
            <Button label={step === 2 ? c.create : c.next} block inactive={!canNext} disabled={p.readOnly} busy={saving} busyLabel={c.creating} onPress={next} />
            {step > 0 ? <Link label={c.previous} weight="700" className="min-h-touch-min" disabled={saving} onPress={() => setStep(step - 1)} /> : null}
          </>
        )
      }
    >
      <View className="gap-18">
        <Text variant="displayLg" role="heading" aria-level={1}>
          {title}
        </Text>
        {step === 0 ? (
          <TextField
            label={c.nameLabel}
            labelHidden
            value={draft.name}
            placeholder={c.namePlaceholder}
            hint={c.nameHint}
            maxLength={OUTGOING_CALENDAR_NAME_MAX}
            warning={touchedName && problem ? problem : undefined}
            onChangeText={(name) => setDraft({ ...draft, name })}
            onBlur={() => setTouchedName(true)}
            returnKeyType="next"
            onSubmitEditing={next}
          />
        ) : step === 1 ? (
          <View className="gap-12">
            <Text size={15} weight="600" color="ink-muted">
              {c.whoHint}
            </Text>
            <WhoChoices value={draft} members={p.members} myMemberId={p.myMemberId} onChange={(who) => setDraft({ ...draft, ...who })} />
          </View>
        ) : step === 2 ? (
          <OptionChoices value={draft} onChange={(change) => setDraft({ ...draft, ...change })} />
        ) : created ? (
          <AddToCalendarTabs token={created.token} copy={p.copy} openUrl={p.openUrl} feedBase={p.feedBase} tracker={p.tracker} screen="create" />
        ) : null}
      </View>
    </FormScreen>
  );
}
