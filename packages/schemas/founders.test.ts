import { describe, expect, it } from 'vitest';
import { foundersInviteDue, isFounder, type FoundersFamily } from './founders';

const created = '2026-11-01T10:00:00Z';
const family = (over: Partial<FoundersFamily> = {}): FoundersFamily => ({ created_at: created, founders_joined_at: null, founders_invite_dismissals: 0, ...over });
const day = (n: number, extraMs = 0) => new Date(new Date(created).getTime() + n * 86_400_000 + extraMs);

describe('foundersInviteDue (spec 080 FR-005)', () => {
  it('waits until 7 days after sign-up', () => {
    expect(foundersInviteDue(family(), 40, day(6))).toBe(false);
    expect(foundersInviteDue(family(), 40, day(7, -1))).toBe(false);
    expect(foundersInviteDue(family(), 40, day(7))).toBe(true);
    expect(foundersInviteDue(family(), 40, day(30))).toBe(true);
  });

  it('shows after one "Not now", never after the second', () => {
    expect(foundersInviteDue(family({ founders_invite_dismissals: 1 }), 40, day(8))).toBe(true);
    expect(foundersInviteDue(family({ founders_invite_dismissals: 2 }), 40, day(8))).toBe(false);
  });

  it('never for a household that joined, even after leaving', () => {
    expect(foundersInviteDue(family({ founders_joined_at: created }), 40, day(8))).toBe(false);
  });

  it('never once the circle is full', () => {
    expect(foundersInviteDue(family(), 0, day(8))).toBe(false);
    expect(foundersInviteDue(family(), 1, day(8))).toBe(true);
  });
});

describe('isFounder', () => {
  it('is a household that joined and has not left', () => {
    expect(isFounder({ founders_joined_at: null, founders_left_at: null })).toBe(false);
    expect(isFounder({ founders_joined_at: created, founders_left_at: null })).toBe(true);
    expect(isFounder({ founders_joined_at: created, founders_left_at: created })).toBe(false);
  });
});
