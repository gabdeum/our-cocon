// Timeline (spec 088), and its `row` layout for onboarding's Plan step from 960 (spec 089).
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Timeline } from './Timeline';

afterEach(cleanup);

const items = [
  { title: 'Today', line: 'Every feature, for everyone you invite.' },
  { title: 'Day 25', line: 'We remind you by email and in the app.' },
  { title: 'Day 30', line: 'Keep going, or stop.' },
];

describe('Timeline', () => {
  it('reads as a list of its steps, in a column or a row, the numbers hidden', () => {
    for (const row of [false, true]) {
      render(<Timeline items={items} label="How your free time works" row={row} />);
      const list = screen.getByRole('list', { name: 'How your free time works' });
      expect(screen.getAllByRole('listitem').map((i) => i.textContent)).toEqual(['1TodayEvery feature, for everyone you invite.', '2Day 25We remind you by email and in the app.', '3Day 30Keep going, or stop.']);
      expect(list.querySelectorAll('[aria-hidden="true"]')).toHaveLength(3);
      cleanup();
    }
  });
});
