// Spec 082 FR-010, FR-011 (OC-Checkin): one question at a time, saved when the member moves on,
// carried on where they stopped (SC-002), sent with a text left empty (SC-006); a save that fails is
// kept and tried again, and Send says so when it still can't.
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { CLOSING_QUESTION, CheckinSnapshot, type Answers } from '@cocon/feedback';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { flush } from '../../test/fakes';
import { CheckinForm, type CheckinFormProps } from './CheckinForm';

afterEach(cleanup);

const t = (s: string) => ({ en: s, fr: s, es: s });
const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const snapshot = CheckinSnapshot.parse({
  sets: [
    {
      feature: 'cooking_mode',
      scenario: 'heavy',
      version: 1,
      label: t('Cooking mode'),
      intro: t('You’ve used cooking mode on {activeDays} days lately'),
      activeDays: 6,
      questions: [
        { id: 'cooking_mode.heavy.v1.timers', type: 'rating_5', prompt: t('How useful are the timers while you cook?'), options: ['Not useful', 'A little useful', 'Useful', 'Very useful', 'Can’t do without it'].map(t) },
        { id: 'cooking_mode.heavy.v1.knew', type: 'yes_no', prompt: t('Did you know about big text?') },
      ],
    },
  ],
  closing: CLOSING_QUESTION,
});

type Rpc = (name: string, args?: unknown) => Promise<{ data: unknown; error: { message: string } | null }>;

function setup(over: Partial<CheckinFormProps> = {}, rpc: Mock<Rpc> = vi.fn<Rpc>(async () => ({ data: true, error: null }))) {
  const props: CheckinFormProps = {
    id: ID,
    snapshot,
    answers: {},
    language: 'en',
    client: { rpc } as never,
    tracker: { track: vi.fn() } as never,
    onClose: vi.fn(),
    onSent: vi.fn(),
    onClosed: vi.fn(),
    ...over,
  };
  render(<CheckinForm {...props} />);
  return { props, rpc, track: props.tracker.track as ReturnType<typeof vi.fn> };
}

const saved = (rpc: Mock<Rpc>) => rpc.mock.calls.filter(([name]) => name === 'save_checkin_answer').map(([, args]) => [(args as { p_question: string }).p_question, (args as { p_value: unknown }).p_value]);

describe('CheckinForm', () => {
  it('asks the first question with its context line, progress and the rating rows', async () => {
    setup();
    expect(screen.getByText('You’ve used cooking mode on 6 days lately')).toBeTruthy();
    expect(screen.getByText('Cooking mode')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'How useful are the timers while you cook?' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Question 1 of 3' })).toBeTruthy();
    expect(screen.getByText('1 of 3')).toBeTruthy();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getByRole('button', { name: 'Skip this question' })).toBeTruthy();
    await expectAccessible(document.body);
  });

  it('saves each answer when moving on, and a skip as nothing (FR-011)', async () => {
    const { rpc, track } = setup();
    fireEvent.click(screen.getByRole('radio', { name: 'Very useful' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await act(flush);
    expect(screen.getByRole('heading', { name: 'Did you know about big text?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Skip this question' }));
    await act(flush);
    expect(saved(rpc)).toEqual([
      ['cooking_mode.heavy.v1.timers', 4],
      ['cooking_mode.heavy.v1.knew', null],
    ]);
    expect(track).toHaveBeenCalledWith('checkin_question_answered', { question_id: 'cooking_mode.heavy.v1.timers', type: 'rating_5' });
    expect(track).toHaveBeenCalledWith('checkin_question_skipped', { question_id: 'cooking_mode.heavy.v1.knew' });
    // The closing question: "Last one", optional.
    expect(screen.getByText('Last one')).toBeTruthy();
    expect(screen.getByText('Ideas, annoyances, anything. Optional.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  });

  it('SC-002: reopened, it carries on after the questions already seen, earlier answers kept', () => {
    const answers: Answers = { 'cooking_mode.heavy.v1.timers': 4 };
    setup({ answers });
    expect(screen.getByRole('heading', { name: 'Did you know about big text?' })).toBeTruthy();
    expect(screen.getByText('2 of 3')).toBeTruthy();
  });

  it('SC-006: sends with the wish left empty', async () => {
    const { rpc, props, track } = setup({ answers: { 'cooking_mode.heavy.v1.timers': 4, 'cooking_mode.heavy.v1.knew': true } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(flush);
    expect(saved(rpc)).toEqual([['closing.v1.wish', null]]);
    expect(rpc).toHaveBeenCalledWith('submit_checkin', { p_instance: ID });
    expect(props.onSent).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('checkin_sent', expect.objectContaining({ answered: 2, total: 3 }));
  });

  it('keeps an answer it couldn’t save, and says so at Send instead of sending', async () => {
    const rpc = vi.fn<Rpc>(async (name) => (name === 'save_checkin_answer' ? { data: null, error: { message: 'offline' } } : { data: true, error: null }));
    const { props } = setup({ answers: { 'cooking_mode.heavy.v1.timers': 4, 'cooking_mode.heavy.v1.knew': true } }, rpc);
    fireEvent.change(screen.getByRole('textbox', { name: 'Anything you wish Cocon could do?' }), { target: { value: 'Plan our meals' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(flush);
    expect(screen.getByText('We couldn’t send your answers. We’ll try again when you’re back online.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('submit_checkin', expect.anything());
    expect(props.onSent).not.toHaveBeenCalled();
  });

  it('× closes it to finish later', () => {
    const { props, track } = setup({ answers: { 'cooking_mode.heavy.v1.timers': 4 } });
    fireEvent.click(screen.getByRole('button', { name: 'Close and finish later' }));
    expect(props.onClose).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('checkin_closed_early', { answered: 1, total: 3 });
  });

  it('spec 083 FR-010: a preview says nothing is saved, and saves, sends and tracks nothing', async () => {
    const { props, rpc, track } = setup({ preview: true });
    expect(screen.getByText('Preview, answers aren’t saved')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Very useful' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Skip this question' }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await flush();
    expect(props.onSent).toHaveBeenCalledOnce();
    expect(rpc).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });
});
