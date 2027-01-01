/**
 * Spec 080: the Founders' circle. The cap is also the database's `founders_cap()`
 * (supabase/migrations, founders_circle); a test checks they agree.
 */
export const FOUNDERS_CAP = 100;
/** FR-005: the invite waits until the household's 7th day since sign-up. */
export const FOUNDERS_INVITE_AFTER_DAYS = 7;
/** FR-006: one "Not now" hides the invite for good; the family can still join from Plan (FR-010). */
export const FOUNDERS_MAX_DISMISSALS = 1;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface FoundersFamily {
  created_at: string;
  founders_joined_at: string | null;
  founders_invite_dismissals: number;
}

/** A household that joined, and hasn't left. */
export function isFounder(family: { founders_joined_at: string | null; founders_left_at: string | null }): boolean {
  return family.founders_joined_at !== null && family.founders_left_at === null;
}

/**
 * FR-010: whether the household can join. Not one that ever joined (leaving doesn't bring it back),
 * with no places left, or before day 7 (the database refuses it too: `founders_not_yet`).
 */
export function canJoinFounders(family: Pick<FoundersFamily, 'created_at' | 'founders_joined_at'>, placesLeft: number, now: Date): boolean {
  if (family.founders_joined_at !== null || placesLeft <= 0) return false;
  return now.getTime() - new Date(family.created_at).getTime() >= FOUNDERS_INVITE_AFTER_DAYS * DAY_MS;
}

/** FR-005: whether this app open may show the invite: the household can join, and never said "Not now". */
export function foundersInviteDue(family: FoundersFamily, placesLeft: number, now: Date): boolean {
  return family.founders_invite_dismissals < FOUNDERS_MAX_DISMISSALS && canJoinFounders(family, placesLeft, now);
}
