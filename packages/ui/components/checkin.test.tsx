// Spec 082's components: CheckinRow (no tick box, opens the form, its ⋮), ChoiceRow and its group
// (radio and checkbox semantics, dimmed past top_n's picks), QuestionProgress, and the calendar's
// check-in row. Visuals are checked in /dev/gallery; these check behaviour and what screen readers get.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CheckinRow } from './CheckinRow';
import { ChoiceGroup, ChoiceRow } from './ChoiceRow';
import { ReminderListRow } from './EventListRow';
import { QuestionProgress } from './Progress';

afterEach(cleanup);

describe('CheckinRow', () => {
  it('SC-001: one button opens the form; there is no tick box; the ⋮ opens its menu', () => {
    const onOpen = vi.fn();
    const onMenu = vi.fn();
    render(<CheckinRow title="2-minute check-in" detail="Cooking mode and groceries · 5 questions" tag="+1 month" onOpen={onOpen} openLabel="Open the 2-minute check-in" onMenu={onMenu} menuLabel="More for the check-in" />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByText('+1 month')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open the 2-minute check-in' }));
    expect(onOpen).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'More for the check-in' }));
    expect(onMenu).toHaveBeenCalled();
  });

  it('a snoozed one shows the pill in the tag’s place', () => {
    render(<CheckinRow title="2-minute check-in" detail="Snoozed until Thu, Nov 12" tag="+1 month" snoozed="Snoozed" onOpen={vi.fn()} openLabel="Open" />);
    expect(screen.getByText('Snoozed')).toBeTruthy();
    expect(screen.queryByText('+1 month')).toBeNull();
  });

  it('in the calendar: a disc in the tick box’s place, and the ⋮', () => {
    const onMenu = vi.fn();
    render(
      <ReminderListRow
        item={{ key: 'k', title: '2-minute check-in', sub: 'Any time · Gabriel', late: null, done: false, future: false, toggleLabel: 'x', label: '2-minute check-in, Any time · Gabriel', checkin: true }}
        onToggle={vi.fn()}
        onOpen={vi.fn()}
        menu={{ label: 'More for the check-in', onPress: onMenu }}
      />,
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More for the check-in' }));
    expect(onMenu).toHaveBeenCalled();
  });
});

describe('ChoiceRow', () => {
  it('one answer: radios in a radiogroup; several: checkboxes, dimmed ones not pressable', () => {
    const pick = vi.fn();
    render(
      <>
        <ChoiceGroup label="Rating from 1 to 5">
          <ChoiceRow label="Useful" mark={{ number: 3 }} selected onPress={pick} />
        </ChoiceGroup>
        <ChoiceGroup label="Pick up to 2" multiple>
          <ChoiceRow label="Timers" mark="checkbox" selected={false} dimmed onPress={pick} />
        </ChoiceGroup>
      </>,
    );
    expect(screen.getByRole('radiogroup', { name: 'Rating from 1 to 5' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Useful' }).getAttribute('aria-checked')).toBe('true');
    const dimmed = screen.getByRole('checkbox', { name: 'Timers' });
    expect(dimmed.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(dimmed);
    expect(pick).not.toHaveBeenCalled();
  });
});

describe('QuestionProgress', () => {
  it('is a named progress bar', () => {
    render(<QuestionProgress count={5} current={1} label="Question 2 of 5" />);
    const bar = screen.getByRole('progressbar', { name: 'Question 2 of 5' });
    expect(bar.getAttribute('aria-valuenow')).toBe('2');
  });
});
