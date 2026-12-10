// Spec 096 FR-008, FR-009: Home's My to-dos: tick box, title, detail and late badge (no person
// circle, no ⋮), the drawer on a row, "See all {n} to-dos", and the empty state.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { render } from '../../test/render';
import { expectAccessible } from '../../test/axe';
import { placedReminder } from '../../test/fakes';
import { MyTodosCardView, type MyTodosCardViewProps } from './MyTodosCardView';

afterEach(cleanup);

const tz = 'Europe/Paris';
// Wednesday, Nov 11 at 15:00 Paris.
const plants = placedReminder({ title: 'Water the plants', has_time: false, due_at: '2026-11-08T23:00:00.000Z', due_on: '2026-11-09', section: 'overdue', late_days: 2, late_hours: 48 });
const checkup = placedReminder({ title: 'Book James’s check-up', due_at: '2026-11-11T16:00:00.000Z' });
const rsvp = placedReminder({ title: 'Reply to Léa’s party invite', assignee_id: null, has_time: false, due_at: '2026-11-10T23:00:00.000Z', due_on: '2026-11-11' });

function setup(over: Partial<MyTodosCardViewProps> = {}) {
  const props: MyTodosCardViewProps = {
    rows: [plants, checkup, rsvp].map((row) => ({ row, done: false })),
    empty: false,
    next: null,
    total: 5,
    today: '2026-11-11',
    tz,
    use24h: true,
    onToggle: vi.fn(),
    onOpen: vi.fn(),
    onSeeAll: vi.fn(),
    ...over,
  };
  render(<MyTodosCardView {...props} />);
  return props;
}

describe('My to-dos (spec 096)', () => {
  it('FR-008: rows with a tick box, the late badge, no person circle; a row opens its drawer; "See all 5 to-dos"', async () => {
    const props = setup();
    expect(screen.getByRole('heading', { name: 'My to-dos' })).toBeTruthy();
    expect(screen.getByText('2d late')).toBeTruthy();
    expect(screen.queryByRole('img', { name: 'Gabriel' })).toBeNull();
    expect(screen.queryByRole('img', { name: 'Everyone' })).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark done: Water the plants' }));
    expect(props.onToggle).toHaveBeenCalledWith(plants, false);
    fireEvent.click(screen.getByRole('button', { name: 'Open Book James’s check-up' }));
    expect(props.onOpen).toHaveBeenCalledWith(checkup);
    fireEvent.click(screen.getByRole('link', { name: 'See all 5 to-dos' }));
    expect(props.onSeeAll).toHaveBeenCalledWith(5);
    await expectAccessible();
  });

  it('FR-008: a ticked one stays, struck through, and can be unticked', () => {
    const props = setup({ rows: [{ row: plants, done: true }], total: 1 });
    expect(screen.getByText('Done just now')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark not done: Water the plants' }));
    expect(props.onToggle).toHaveBeenCalledWith(plants, true);
    expect(screen.getByRole('link', { name: 'See all to-dos' })).toBeTruthy();
  });

  it('FR-009: nothing to do, and the next one', () => {
    setup({ rows: [], empty: true, total: 0, next: placedReminder({ title: 'Pay the daycare', due_on: '2026-11-12' }) });
    expect(screen.getByText('Nothing to do today.')).toBeTruthy();
    expect(screen.getByText('Next one: Pay the daycare, Thursday.')).toBeTruthy();
  });

  it('FR-009: no next one, no second line', () => {
    setup({ rows: [], empty: true, total: 0 });
    expect(screen.getByText('Nothing to do today.')).toBeTruthy();
    expect(screen.queryByText(/^Next one/)).toBeNull();
  });

  it('offline: the tick boxes are off', () => {
    setup({ readOnly: true });
    expect(screen.getByRole('checkbox', { name: 'Mark done: Water the plants' }).getAttribute('aria-disabled')).toBe('true');
  });
});
