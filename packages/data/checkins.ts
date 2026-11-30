import { answerSchema, CheckinSnapshot, type Answer, type Answers, type Question } from '@cocon/feedback';
import { z } from 'zod';
import type { Db } from './client';

// Spec 082: a member's check-in, read and answered from the form. The database checks every write
// (open, theirs, a question of this check-in, a valid answer); RLS shows each member only their own
// part and answers.

const Instant = z.iso.datetime({ offset: true });
const Instance = z.object({ id: z.uuid(), status: z.enum(['open', 'completed', 'expired']), expires_at: Instant, snapshot: z.unknown() });
const Recipient = z.object({ status: z.enum(['pending', 'in_progress', 'done', 'skipped']) });
const Response = z.object({ question_id: z.string(), value: z.json().nullable() });

export type CheckinState =
  | { state: 'open'; id: string; snapshot: CheckinSnapshot; answers: Answers }
  /** Sent already: the done screen. */
  | { state: 'sent'; id: string }
  /** Another member's link (or one from another household): this member's own open check-in. */
  | { state: 'mine'; id: string }
  /** Expired, skipped, or nothing for this member. */
  | { state: 'closed' };

/** The database's "this check-in is closed (for you)". */
export class CheckinClosedError extends Error {
  constructor() {
    super('checkin_closed');
  }
}

const closedOr = (error: { message?: string } | null) => (error?.message === 'checkin_closed' ? new CheckinClosedError() : error);

/** What opening `/checkin/:id` shows (spec 082 § Warnings and errors). */
export async function loadCheckin(client: Pick<Db, 'from'>, id: string, now: Date = new Date()): Promise<CheckinState> {
  const parsed = z.uuid().safeParse(id);
  const [instance, recipient] = parsed.success
    ? await Promise.all([
        client.from('survey_instances').select('id, status, expires_at, snapshot').eq('id', parsed.data).maybeSingle(),
        client.from('survey_recipients').select('status').eq('instance_id', parsed.data).maybeSingle(),
      ])
    : [{ data: null, error: null }, { data: null, error: null }];
  if (instance.error) throw instance.error;
  if (recipient.error) throw recipient.error;
  const open = (i: z.infer<typeof Instance>) => i.status === 'open' && Date.parse(i.expires_at) > now.getTime();
  const row = instance.data ? Instance.parse(instance.data) : null;
  const part = recipient.data ? Recipient.parse(recipient.data) : null;
  if (!row || !part) {
    // Not mine: my own open one, if there is one.
    const own = await client.from('survey_recipients').select('instance_id, status, survey_instances!inner(status, expires_at)').in('status', ['pending', 'in_progress']).eq('survey_instances.status', 'open').gt('survey_instances.expires_at', now.toISOString()).limit(1);
    if (own.error) throw own.error;
    const mine = own.data?.[0]?.instance_id;
    return mine && mine !== id ? { state: 'mine', id: mine } : { state: 'closed' };
  }
  if (part.status === 'done') return { state: 'sent', id: row.id };
  if (part.status === 'skipped' || !open(row)) return { state: 'closed' };
  const snapshot = CheckinSnapshot.parse(row.snapshot);
  const responses = await client.from('survey_responses').select('question_id, value').eq('instance_id', row.id);
  if (responses.error) throw responses.error;
  const answers = Object.fromEntries(z.array(Response).parse(responses.data).map((r) => [r.question_id, r.value as Answer | null]));
  return { state: 'open', id: row.id, snapshot, answers };
}

/** FR-011: saves one answer when the member moves on; null when they skipped the question. Checked here as the database does. */
export async function saveCheckinAnswer(client: Pick<Db, 'rpc'>, id: string, question: Question, value: Answer | null): Promise<void> {
  const answer = answerSchema(question).nullable().parse(value);
  const { error } = await client.rpc('save_checkin_answer', { p_instance: z.uuid().parse(id), p_question: z.string().min(1).max(200).parse(question.id), p_value: answer as never });
  if (error) throw closedOr(error);
}

/** FR-006: Send. True when this member is the household's first to send it (FR-014). */
export async function submitCheckin(client: Pick<Db, 'rpc'>, id: string): Promise<boolean> {
  const { data, error } = await client.rpc('submit_checkin', { p_instance: z.uuid().parse(id) });
  if (error) throw closedOr(error);
  return data === true;
}

/** FR-005: Skip from the reminder (no answers sent), and its Undo. */
export async function skipCheckin(client: Pick<Db, 'rpc'>, id: string, skipped = true): Promise<void> {
  const { error } = await client.rpc(skipped ? 'skip_checkin' : 'unskip_checkin', { p_instance: z.uuid().parse(id) });
  if (error) throw closedOr(error);
}

/** The check-in's questions, for its reminder's line ("Cooking mode and groceries · 5 questions"). */
export async function loadCheckinSnapshot(client: Pick<Db, 'from'>, id: string): Promise<CheckinSnapshot | null> {
  const { data, error } = await client.from('survey_instances').select('snapshot').eq('id', z.uuid().parse(id)).maybeSingle();
  if (error) throw error;
  const parsed = CheckinSnapshot.safeParse(data?.snapshot);
  return parsed.success ? parsed.data : null;
}
