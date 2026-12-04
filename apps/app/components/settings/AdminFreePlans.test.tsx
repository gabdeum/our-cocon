// Spec 095 FR-019, US5: an app admin finds a Cocon by a member's email, checks it, gives it a free
// plan for good or until a date, and removes one (confirmed first), with the events.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import type { FoundFamily, FreePlan } from '@cocon/schemas';
import { render } from '../../test/render';
import { fakeTracker } from '../../test/fakes';
import { expectAccessible } from '../../test/axe';
import { AdminFreePlans, type AdminFreePlansProps } from './AdminFreePlans';

afterEach(cleanup);

const lesDemange: FoundFamily = { family_id: '7b1c2d3e-4f50-4a61-8b72-9c83d4e5f601', name: 'Les Demange', members: ['Mamie', 'Papi'], complimentary_until: null };
const gift: FreePlan = { family_id: '7b1c2d3e-4f50-4a61-8b72-9c83d4e5f602', name: 'The Martins', members: ['Camille'], until: '2027-03-03T23:59:59' };
const day = (date: string, d: number) => ({ date, day: d, label: date, today: false });

function setup(over: Partial<AdminFreePlansProps> = {}) {
  const props: AdminFreePlansProps = {
    plans: [gift],
    loadFailed: false,
    onFind: vi.fn().mockResolvedValue(lesDemange),
    onSet: vi.fn().mockResolvedValue(true),
    month: () => ({ title: 'January 2027', weeks: [[day('2027-01-04', 4), day('2027-01-05', 5), null, null, null, null, null]] }),
    weekdays: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
    thisMonth: '2026-12-01',
    shiftMonth: (first) => (first === '2026-12-01' ? '2027-01-01' : '2026-12-01'),
    tracker: fakeTracker(),
    onBack: vi.fn(),
    ...over,
  };
  const view = render(<AdminFreePlans {...props} />);
  return { props, view };
}
const flush = () => act(async () => undefined);
const find = async (email = 'mother@example.com') => {
  fireEvent.click(screen.getByRole('button', { name: 'Add a family' }));
  fireEvent.change(screen.getByLabelText("A member's email"), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Find their Cocon' }));
  await flush();
};

describe('Free plans (admin)', () => {
  it('lists the families on a free plan, with their members and until when', async () => {
    const { view } = setup();
    expect(screen.getByText('The Martins')).toBeTruthy();
    expect(screen.getByText('Camille · Free until March 3 2027')).toBeTruthy();
    await expectAccessible(view.container);
  });

  it('US5: finds the Cocon by email, shows it for a check, and gives a free plan for good', async () => {
    const { props } = setup();
    await find();
    expect(props.onFind).toHaveBeenCalledWith('mother@example.com');
    expect(screen.getByText('Les Demange')).toBeTruthy();
    expect(screen.getByText('Mamie, Papi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give a free plan' }));
    await flush();
    expect(props.onSet).toHaveBeenCalledWith(lesDemange.family_id, 'infinity');
    expect(props.tracker.track).toHaveBeenCalledWith('admin_free_plan_set', { for_good: true, removed: false });
    expect(screen.getByText('Les Demange is on a free plan.')).toBeTruthy();
  });

  it('until a date: the last day is picked in the date sheet', async () => {
    const { props } = setup();
    await find();
    fireEvent.click(screen.getByRole('radio', { name: 'Until…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    fireEvent.click(screen.getByRole('button', { name: '2027-01-05' }));
    expect(screen.getByRole('radio', { name: 'Until January 5 2027' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give a free plan' }));
    await flush();
    const until = (props.onSet as ReturnType<typeof vi.fn>).mock.lastCall?.[1] as Date;
    expect(until.getFullYear()).toBe(2027);
    expect([until.getMonth(), until.getDate(), until.getHours()]).toEqual([0, 5, 23]);
    expect(props.tracker.track).toHaveBeenCalledWith('admin_free_plan_set', { for_good: false, removed: false });
  });

  it('an email with no Cocon says so', async () => {
    setup({ onFind: vi.fn().mockResolvedValue(null) });
    await find('nobody@example.com');
    expect(screen.getByText('No Cocon found for this email.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Give a free plan' })).toBeNull();
  });

  it('removing one is confirmed first', async () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: "Remove The Martins's free plan" }));
    expect(screen.getByText("They'll go back to their free time, or read-only if it has ended.")).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove free plan' }));
    await flush();
    expect(props.onSet).toHaveBeenCalledWith(gift.family_id, null);
    expect(props.tracker.track).toHaveBeenCalledWith('admin_free_plan_set', { for_good: false, removed: true });
  });
});
