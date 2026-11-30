import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { CheckinClosedError, saveCheckinAnswer, submitCheckin, type Db } from '@cocon/data';
import { answerSchema, checkinSteps, introText, isAnswered, resumeIndex, TEXT_TYPES, visibleSteps, type Answer, type Answers, type CheckinSnapshot, type Question } from '@cocon/feedback';
import { createTracker, type AppLanguage, type Tracker } from '@cocon/schemas';
import { Button, Callout, FormScreen, IconButton, Link, QuestionProgress, StatusBanner, Text } from '@cocon/ui';
import { useToast } from '../../lib/toast';
import { strings } from '../../strings';
import { CheckinQuestion, questionHint } from './CheckinQuestion';

const k = strings.checkin;

/** Seconds since `from` (ms), for `checkin_sent.duration_s`. */
const secondsSince = (from: number) => Math.max(0, Math.round((Date.now() - from) / 1000));
const clock = () => Date.now();

export interface CheckinFormProps {
  id: string;
  snapshot: CheckinSnapshot;
  /** What this member saved before (null: skipped). */
  answers: Answers;
  language: AppLanguage;
  client: Pick<Db, 'rpc'>;
  tracker: Tracker;
  /** ×: what's saved stays; reopening carries on (SC-002). */
  onClose: () => void;
  onSent: () => void;
  /** The check-in closed meanwhile (expired, or skipped elsewhere). */
  onClosed: () => void;
  /** Spec 083 FR-010: the admin's preview. Nothing is saved or tracked; a banner says so. */
  preview?: boolean;
}

const silent = createTracker(null);

/**
 * OC-Checkin (spec 082 FR-010, FR-011): one question at a time. Each answer is saved when the member
 * moves on; one that couldn't be saved is kept here and tried again on the next move, and at Send.
 * Follow-up questions (`showIf`) depend on this member's own answers.
 */
export function CheckinForm(props: CheckinFormProps) {
  const p = props.preview ? { ...props, tracker: silent } : props;
  const toast = useToast();
  const steps = useMemo(() => checkinSteps(p.snapshot), [p.snapshot]);
  const [answers, setAnswers] = useState<Answers>(p.answers);
  const visible = visibleSteps(steps, answers);
  const [index, setIndex] = useState(() => resumeIndex(visibleSteps(steps, p.answers), p.answers));
  const step = visible[Math.min(index, visible.length - 1)];
  const [draft, setDraft] = useState<Answer | undefined>(() => (step ? (p.answers[step.question.id] ?? undefined) : undefined));
  const [sending, setSending] = useState(false);
  // Answers not saved yet, by question, in the order given.
  const pending = useRef(new Map<string, { question: Question; value: Answer | null }>());
  const opened = useRef(0);
  useEffect(() => {
    opened.current = clock();
  }, []);
  if (!step) return null;

  const q = step.question;
  const last = index >= visible.length - 1;
  const text = TEXT_TYPES.includes(q.type);
  const empty = draft === undefined || draft === '';
  const valid = text ? empty || answerSchema(q).safeParse(draft).success : draft !== undefined && answerSchema(q).safeParse(draft).success;
  const answered = (all: Answers) => visibleSteps(steps, all).filter((s) => isAnswered(all[s.question.id])).length;

  /** Saves what's waiting; false when something couldn't be saved. */
  const flush = async (): Promise<boolean> => {
    if (p.preview) {
      pending.current.clear();
      return true;
    }
    for (const [questionId, { question, value }] of [...pending.current]) {
      try {
        await saveCheckinAnswer(p.client, p.id, question, value);
        pending.current.delete(questionId);
      } catch (error) {
        if (error instanceof CheckinClosedError) throw error;
        return false;
      }
    }
    return true;
  };

  const send = async (all: Answers) => {
    setSending(true);
    try {
      if (!(await flush())) {
        toast.show({ text: k.sendFailed, tone: 'warn' });
        return;
      }
      if (!p.preview) await submitCheckin(p.client, p.id);
      p.tracker.track('checkin_sent', { answered: answered(all), total: visibleSteps(steps, all).length, duration_s: secondsSince(opened.current) });
      p.onSent();
    } catch (error) {
      if (error instanceof CheckinClosedError) p.onClosed();
      else toast.show({ text: k.sendFailed, tone: 'warn' });
    } finally {
      setSending(false);
    }
  };

  /** Next, Send or Skip: keeps the answer (null when skipped or left empty), then the next question. */
  const move = (value: Answer | null) => {
    const all = { ...answers, [q.id]: value };
    setAnswers(all);
    pending.current.set(q.id, { question: q, value });
    if (value === null) p.tracker.track('checkin_question_skipped', { question_id: q.id });
    else p.tracker.track('checkin_question_answered', { question_id: q.id, type: q.type });
    if (last) {
      void send(all);
      return;
    }
    void flush().catch((error) => error instanceof CheckinClosedError && p.onClosed());
    const nextStep = visibleSteps(steps, all)[index + 1];
    setIndex(index + 1);
    setDraft(nextStep ? (all[nextStep.question.id] ?? undefined) : undefined);
  };

  const close = () => {
    p.tracker.track('checkin_closed_early', { answered: answered(answers), total: visible.length });
    void flush().catch(() => undefined);
    p.onClose();
  };

  const hint = questionHint(q, p.language);
  return (
    <FormScreen
      card
      onDismiss={close}
      bar={
        <View className="flex-row items-center gap-12">
          <IconButton icon="close" label={k.close} variant="card" iconSize={20} onPress={close} />
          <QuestionProgress count={visible.length} current={index} label={k.progress(index + 1, visible.length)} />
          <Text variant="caption" weight="800" color="ink-muted" tabular>
            {k.counter(index + 1, visible.length)}
          </Text>
        </View>
      }
      footer={
        <>
          <Button
            label={last ? k.send : k.next}
            block
            busy={sending}
            busyLabel={k.sending}
            inactive={!valid}
            onPress={() => {
              if (!valid) return;
              move(text && empty ? null : (draft ?? null));
            }}
          />
          {!text || empty ? <Link label={text ? k.skipShort : k.skipQuestion} weight="700" className="min-h-touch-min" onPress={() => move(null)} /> : null}
        </>
      }
    >
      <View className="gap-24">
        {p.preview ? <StatusBanner message={k.previewBanner} tone="sage" /> : null}
        {step.intro ? <Callout variant="context" icon="clock" text={introText(step.intro[p.language], step.activeDays)} /> : null}
        <View className="gap-8">
          <Text variant="overline" color="ink-muted" uppercase>
            {step.closing || !step.label ? k.lastOne : step.label[p.language]}
          </Text>
          <Text variant="displayLg" role="heading" aria-level={1}>
            {q.prompt[p.language]}
          </Text>
          {hint ? (
            <Text size={15} weight="600" color="ink-muted">
              {hint}
            </Text>
          ) : null}
        </View>
        <CheckinQuestion key={q.id} question={q} value={draft} onChange={setDraft} language={p.language} />
      </View>
    </FormScreen>
  );
}
