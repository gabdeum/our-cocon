import { act } from '@testing-library/react';
import { vi } from 'vitest';
import type { OutgoingCalendar, Tracker } from '@cocon/schemas';
import type { FamilyApi } from '../lib/family';
import type { AccountMember, Family, Member } from '../lib/session';
import type { GroceryItem, PackData } from '../lib/groceries';
import type { PlacedReminder, StoredEvent } from '@cocon/data';

export const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));

export function fakeTracker() {
  return { track: vi.fn(), identify: vi.fn(), reset: vi.fn(), register: vi.fn(), pause: vi.fn() } satisfies Tracker;
}

const ok = <T>(data: T) => Promise.resolve({ ok: true as const, data });

/** Every family function succeeding; override one with `vi.fn().mockResolvedValue(...)`. */
export function fakeApi(overrides: Partial<Record<keyof FamilyApi, unknown>> = {}) {
  return {
    createFamily: vi.fn(() => ok('f1')),
    renameFamily: vi.fn(() => ok(undefined)),
    setOnboardingStep: vi.fn(() => ok(undefined)),
    saveOnboardingSettings: vi.fn(() => ok(undefined)),
    currentInvite: vi.fn(() => ok({ token: 'a'.repeat(43), code: '482917', expires_at: '2026-12-01T20:00:00Z', created: true, renewed: false })),
    revokeInvite: vi.fn(() => ok(undefined)),
    lookupInvite: vi.fn(() =>
      ok({ status: 'found' as const, token: 'b'.repeat(43), family_name: 'The Martin Cocon', inviter_name: 'Gabriel', members: [{ name: 'Gabriel', color: 'honey' as const }, { name: 'Marie', color: 'rose' as const }] }),
    ),
    familyAssistants: vi.fn(() => ok([] as { memberId: string; assistant: 'claude' | 'chatgpt' | 'gemini' }[])),
    myAssistants: vi.fn(() => ok({ known: {}, others: [] })),
    inviteStatus: vi.fn(() => ok({ status: 'valid' as const, family_name: 'The Demanges', inviter_name: 'Gabriel' })),
    acceptInvite: vi.fn(() => ok({ days_since_sent: 2 })),
    removeMember: vi.fn(() => ok(undefined)),
    makeOwner: vi.fn(() => ok(undefined)),
    setDisplayName: vi.fn(() => ok(undefined)),
    setLanguage: vi.fn(() => ok(undefined)),
    deleteFamily: vi.fn(() => ok(3)),
    deleteMyAccount: vi.fn(() => ok(undefined)),
    addManagedMember: vi.fn(() => ok('m-new')),
    renameManagedMember: vi.fn(() => ok(undefined)),
    removeManagedMember: vi.fn(() => ok(undefined)),
    managedMemberUpcomingEvents: vi.fn(() => ok(0)),
    setMemberColor: vi.fn(() => ok(undefined)),
    claimHomeTimeZone: vi.fn(() => ok(undefined)),
    foundersPlacesLeft: vi.fn(() => ok(37)),
    joinFoundersCircle: vi.fn(() => ok(36)),
    dismissFoundersInvite: vi.fn(() => ok(1)),
    leaveFoundersCircle: vi.fn(() => ok(12)),
    choosePlan: vi.fn((track: 'standard' | 'founders') => ok({ track, places_left: track === 'founders' ? 36 : null, full: false })),
    ...overrides,
  } as unknown as { [K in keyof FamilyApi]: FamilyApi[K] & ReturnType<typeof vi.fn> };
}

export const family: Family = {
  id: '5f3e2d1c-0b9a-4876-9543-210fedcba987',
  name: 'The Demanges',
  owner_id: 'u-gabriel',
  created_by: 'u-gabriel',
  updated_by: 'u-gabriel',
  source: 'app',
  created_at: '2026-10-01T10:00:00Z',
  updated_at: '2026-10-01T10:00:00Z',
  founders_joined_at: null,
  founders_left_at: null,
  founders_invite_dismissals: 0,
  free_from: '2026-10-01T10:00:00Z',
  complimentary_until: null,
  trial_reminder_sent_at: null,
};

function member(user_id: string, display_name: string, role: Member['role'], color: Member['color'], joined_at: string): AccountMember {
  return {
    id: `m-${user_id}`,
    user_id,
    managed_by: null,
    display_name,
    role,
    color,
    joined_at,
    language: 'automatic',
    checkin_email_opt_out: false,
    onboarding_step: null,
    onboarding_completed_at: joined_at,
    family_id: family.id,
    created_by: user_id,
    updated_by: user_id,
    source: 'app',
    created_at: joined_at,
    updated_at: joined_at,
  };
}

export const gabriel = member('u-gabriel', 'Gabriel', 'owner', 'honey', '2026-10-01T10:00:00Z');
export const alex = member('u-alex', 'Alex', 'editor', 'rose', '2026-10-02T10:00:00Z');
export const mia = member('u-mia', 'Mia', 'editor', 'sky', '2026-10-03T10:00:00Z');
/** Spec 033: a member without the app, added by Gabriel. */
export const james: Member = { ...member('none', 'James', 'editor', 'mint', '2026-10-04T10:00:00Z'), id: 'm-james', user_id: null, managed_by: gabriel.id, created_by: 'u-gabriel', updated_by: 'u-gabriel' };

/** The last match: a Dialog's confirm button repeats the label of the button that opened it. */
export function last<T>(items: T[]): T {
  const item = items[items.length - 1];
  if (item === undefined) throw new Error('no match');
  return item;
}

/** A grocery list row (spec 020): 2 Lemons in Produce, added by Gabriel in the app. */
export function groceryItem(over: Partial<GroceryItem>): GroceryItem {
  return {
    id: 'i1',
    name: 'Lemons',
    catalog_key: 'lemon',
    quantity: 2,
    unit: null,
    aisle: 'produce',
    checked: false,
    checked_by: null,
    checked_at: null,
    recipe_id: null,
    recipe_detail: null,
    from_recipe: false,
    created_by: gabriel.user_id,
    source: 'app',
    created_at: '2026-10-21T10:00:00Z',
    recipes: null,
    ...over,
  };
}

/** Spec 021: one catalog entry's packs and facts, from the real catalog, as loadPacks returns them. */
export async function packData(keys: string[], corrected: Record<string, string> = {}): Promise<Record<string, PackData>> {
  const { facts, packsOf } = await import('@cocon/quantity/catalog.fixture');
  return Object.fromEntries(keys.map((k) => [k, { packs: { us: packsOf(k, 'us'), eu: packsOf(k, 'eu') }, facts: facts(k), corrected: corrected[k] ?? null }]));
}

let eventCount = 0;
/** A family event (spec 035) as `loadEvents` gives it: Gabriel's, on Oct 25 2026 in the morning. */
export function storedEvent(fields: Partial<StoredEvent>): StoredEvent {
  eventCount += 1;
  return {
    id: `00000000-0000-4000-8000-${String(eventCount).padStart(12, '0')}`,
    title: 'Event',
    category: null,
    location: null,
    notes: null,
    reminder: null,
    starts_on: '2026-10-25',
    ends_on: '2026-10-25',
    time_type: 'slot',
    slots: ['morning'],
    start_time: null,
    end_time: null,
    recurrence: null,
    members: [gabriel.id],
    responsible_member_id: null,
    visibility: 'family',
    creator_member_id: gabriel.id,
    surprise: null,
    removed_members: [],
    exceptions: [],
    created_by: null,
    updated_by: null,
    source: 'app',
    created_at: '2026-10-01T00:00:00Z',
    updated_at: '2026-10-01T00:00:00Z',
    deleted_at: null,
    ...fields,
  };
}

let reminderCount = 0;

/** Spec 057: an open reminder as 056's lists return it; due today at 15:00 in Paris (14:00Z), not late. */
export function placedReminder(fields: Partial<PlacedReminder>): PlacedReminder {
  reminderCount += 1;
  const due_at = fields.due_at ?? '2026-11-11T14:00:00.000Z';
  return {
    id: `00000000-0000-4000-9000-${String(reminderCount).padStart(12, '0')}`,
    title: 'Reminder',
    notes: null,
    assignee_id: gabriel.id,
    due_at,
    has_time: true,
    repeat_rule: null,
    repeat_from: null,
    next_due_at: null,
    rollover: 'hour',
    snoozed_until: null,
    source: 'app',
    created_by: 'u-gabriel',
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    due_on: '2026-11-11',
    late_from: due_at,
    late_hours: 0,
    late_days: 0,
    section: 'today',
    on_home: true,
    sort_at: due_at,
    snoozed: false,
    kind: 'task',
    survey_instance_id: null,
    ...fields,
  };
}

/** Spec 099: one of the member's outgoing calendars. */
export function outgoingCalendar(over: Partial<OutgoingCalendar> = {}): OutgoingCalendar {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Cocon – Martin',
    people_member_ids: [gabriel.id],
    include_everyone: true,
    include_others: false,
    include_sources: ['app', 'assistant'],
    include_own_private: true,
    include_secret: false,
    include_notes: true,
    token: 'c'.repeat(43),
    created_at: '2026-12-13T10:00:00Z',
    updated_at: '2026-12-13T10:00:00Z',
    ...over,
  };
}

/** A list of the family's own, neither public nor followed (spec 112). */
export const notFollowed = { public: false, public_name: null, public_about: null, follows_source: null, follows_ref: null, follows_maker: null, synced_at: null, follow_ended_at: null, auto_add: false } as const;
