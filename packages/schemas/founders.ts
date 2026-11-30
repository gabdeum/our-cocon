/**
 * Spec 080: the Founders' circle. The cap is also the database's `founders_cap()`
 * (supabase/migrations, founders_circle); a test checks they agree.
 */
export const FOUNDERS_CAP = 100;
/** FR-005: the invite waits until the household's 7th day since sign-up. */
export const FOUNDERS_INVITE_AFTER_DAYS = 7;
/** FR-006: the second "Not now" hides the invite for good. */
export const FOUNDERS_MAX_DISMISSALS = 2;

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
 * FR-005: whether this app open may show the invite. Not for a household that ever joined (leaving
 * doesn't bring it back), after 2 "Not now", with no places left, or before day 7.
 */
export function foundersInviteDue(family: FoundersFamily, placesLeft: number, now: Date): boolean {
  if (family.founders_joined_at !== null) return false;
  if (family.founders_invite_dismissals >= FOUNDERS_MAX_DISMISSALS) return false;
  if (placesLeft <= 0) return false;
  return now.getTime() - new Date(family.created_at).getTime() >= FOUNDERS_INVITE_AFTER_DAYS * DAY_MS;
}
