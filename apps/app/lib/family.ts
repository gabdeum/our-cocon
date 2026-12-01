import { z } from 'zod';
import { groupAssistants } from '@cocon/data';
import { InviteAccepted, InviteCode, PlanChosen, type PlanTrack, InviteLink, InviteLookup, InviteStatus, OnboardingSettings as OnboardingSettingsSchema, TimeZone, familyErrorOf, KnownAssistant, type FamilyError, type LanguageSetting, type MemberColor, type OnboardingSettings } from '@cocon/schemas';
import type { Client } from './supabase';

export type Result<T> = { ok: true; data: T } | { ok: false; error: FamilyError | 'failed' };

async function call<T>(run: () => PromiseLike<{ data: unknown; error: { message?: string } | null }>, parse: (d: unknown) => T): Promise<Result<T>> {
  try {
    const { data, error } = await run();
    if (error) return { ok: false, error: familyErrorOf(error) ?? 'failed' };
    return { ok: true, data: parse(data) };
  } catch {
    return { ok: false, error: 'failed' };
  }
}

const nothing = () => undefined;

const FamilyAssistants = z.array(z.object({ member_id: z.string(), assistant: KnownAssistant }).transform((r) => ({ memberId: r.member_id, assistant: r.assistant })));
const MyAssistantRows = z.array(
  z.object({ client_id: z.string(), assistant: z.string().nullable(), client_name: z.string().nullable(), granted_at: z.string(), last_used_at: z.string().nullable() }),
);
export type FamilyAssistant = z.infer<typeof FamilyAssistants>[number];

/**
 * Spec 045 FR-009: deleting an account goes through the delete-account Edge Function, which runs
 * `delete_my_account` as the member and then revokes their Sign in with Apple. Its refusals carry
 * the database's message, as the RPC's do.
 */
async function deleteAccount(client: Pick<Client, 'functions'>) {
  const { error } = await client.functions.invoke('delete-account', { method: 'POST' });
  if (!error) return { data: null, error: null };
  const context = (error as { context?: { json?: () => Promise<unknown> } }).context;
  const body = (await context?.json?.().catch(() => null)) as { message?: unknown } | null | undefined;
  return { data: null, error: { message: typeof body?.message === 'string' ? body.message : error.message } };
}

/** The family functions of spec 003 (supabase/migrations, accounts_family). Each checks the caller. */
export function familyApi(client: Pick<Client, 'rpc' | 'functions'>) {
  return {
    /** `color`: picked on onboarding's About you (spec 084). */
    createFamily: (familyName: string, displayName: string, color?: MemberColor) =>
      call(() => client.rpc('create_family', { family_name: familyName, display_name: displayName, ...(color ? { pick: color } : {}) }), String),
    /** Spec 084: back on Name your Cocon after the family was made. Owner only. */
    renameFamily: (familyName: string) => call(() => client.rpc('rename_family', { family_name: familyName }), nothing),
    /** Spec 084 FR-007: the onboarding step reached; `completed` finishes it for good. */
    setOnboardingStep: (step: string, completed = false) => call(() => client.rpc('set_onboarding_step', { step, completed }), nothing),
    /**
     * Spec 085 FR-009: "Looks good" on the Settings step, in one write: the person's time format,
     * week start and units; `storeProfile` (owner creating the family only) sets where the family
     * shops. Moves them on to the Assistant step.
     */
    saveOnboardingSettings: (settings: OnboardingSettings) =>
      call(() => {
        const s = OnboardingSettingsSchema.parse(settings);
        return client.rpc('save_onboarding_settings', { time_format: s.timeFormat, week_start: s.weekStart, units: s.units, ...(s.storeProfile ? { store_profile: s.storeProfile } : {}) });
      }, nothing),
    /**
     * Spec 086 FR-001: the family's open invite (link and code, 24 hours), made when there's none.
     * `forMember`: one for that member without the app instead (spec 033 FR-006).
     */
    currentInvite: (forMember?: string) => call(() => client.rpc('current_invite', forMember ? { for_member: forMember } : {}), (d) => InviteLink.parse(d)),
    /** Spec 086 FR-002: "Stop this invite"; its link and code fail at once. */
    revokeInvite: (forMember?: string) => call(() => client.rpc('revoke_invite', forMember ? { for_member: forMember } : {}), nothing),
    /** Spec 086 FR-005: the Join step's code check (rate-limited per account in the database). */
    lookupInvite: (code: string) => call(() => client.rpc('lookup_invite', { code: InviteCode.parse(code) }), (d) => InviteLookup.parse(d)),
    /** Spec 087 FR-005: the assistant each other member of the family connected, latest use first. */
    familyAssistants: () => call(() => client.rpc('family_assistants'), (d) => FamilyAssistants.parse(d)),
    /** Spec 025: the caller's own connections; the Assistant step checks them after Connect (087). */
    myAssistants: () => call(() => client.rpc('my_assistants'), (d) => groupAssistants(MyAssistantRows.parse(d))),
    inviteStatus: (token: string) => call(() => client.rpc('invite_status', { token }), (d) => InviteStatus.parse(d)),
    acceptInvite: (token: string, displayName: string, replaceOwnFamily = false) =>
      call(() => client.rpc('accept_invite', { token, display_name: displayName, replace_own_family: replaceOwnFamily }), (d) => InviteAccepted.parse(d)),
    removeMember: (userId: string) => call(() => client.rpc('remove_member', { member_id: userId }), nothing),
    makeOwner: (userId: string) => call(() => client.rpc('make_owner', { member_id: userId }), nothing),
    setDisplayName: (name: string) => call(() => client.rpc('set_display_name', { display_name: name }), nothing),
    /** Spec 076 FR-005. */
    setLanguage: (language: LanguageSetting) => call(() => client.rpc('set_my_language', { language }), nothing),
    deleteFamily: () => call(() => client.rpc('delete_family'), Number),
    deleteMyAccount: () => call(() => deleteAccount(client), nothing),
    // Spec 033: members without the app (any member) and member colors.
    addManagedMember: (name: string, color?: MemberColor) =>
      call(() => client.rpc('add_managed_member', color ? { name, pick: color } : { name }), String),
    renameManagedMember: (memberId: string, name: string) => call(() => client.rpc('rename_managed_member', { member_id: memberId, name }), nothing),
    removeManagedMember: (memberId: string) => call(() => client.rpc('remove_managed_member', { member_id: memberId }), nothing),
    /** Spec 035 (032-later L78): how many of their events are still to come, for the Remove dialog. */
    managedMemberUpcomingEvents: (memberId: string) => call(() => client.rpc('managed_member_upcoming_events', { member_id: memberId }), Number),
    setMemberColor: (memberId: string, color: MemberColor) => call(() => client.rpc('set_member_color', { member_id: memberId, pick: color }), nothing),
    /** Spec 035: the family's home time zone, from the first device that opens the app (a no-op once set). */
    claimHomeTimeZone: (timeZone: string) => call(() => client.rpc('claim_home_time_zone', { tz: TimeZone.parse(timeZone) }), nothing),
    // Spec 080: the Founders' circle. Joining returns the places left; leaving, the days in the circle.
    foundersPlacesLeft: () => call(() => client.rpc('founders_places_left'), Number),
    joinFoundersCircle: (familyId: string) => call(() => client.rpc('join_founders_circle', { p_family_id: z.uuid().parse(familyId) }), Number),
    dismissFoundersInvite: () => call(() => client.rpc('dismiss_founders_invite'), Number),
    leaveFoundersCircle: () => call(() => client.rpc('leave_founders_circle'), Number),
    /** Spec 088: the onboarding Plan step's choice (the owner, while onboarding). */
    choosePlan: (track: PlanTrack) => call(() => client.rpc('choose_plan', { p_track: track }), (d) => PlanChosen.parse(d)),
  };
}

export type FamilyApi = ReturnType<typeof familyApi>;
