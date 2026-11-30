import { strings } from '../strings';
import { appUrl } from './links';
import { shareMessage, systemShare, type ShareDeps, type ShareOutcome } from './system-share';

export type { ShareDeps, ShareOutcome } from './system-share';

export function inviteUrl(token: string) {
  return appUrl(`/join/${token}`);
}

/** Where invites open, without the scheme, for "Works for 24 hours · app.ourcocon.com/join" (spec 086 FR-003). */
export function inviteHost() {
  return appUrl('/join').replace(/^[a-z]+:\/\//i, '');
}

/** "482917" → "482 917", as it's said out loud. */
export function groupCode(code: string) {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** "Copy link" (FR-007): the bare link, for a message the person writes. */
export async function copyInvite(token: string, deps: ShareDeps = systemShare) {
  await deps.copy(inviteUrl(token));
}

/**
 * Sends the invite through the system share sheet (FR-004), or copies it where there's none.
 * `memberName`: the link is for that member without the app (spec 033).
 */
export async function shareInvite(token: string, familyName: string, deps: ShareDeps = systemShare, memberName?: string): Promise<ShareOutcome> {
  const f = strings.settings.family;
  const url = inviteUrl(token);
  return shareMessage(memberName ? f.inviteMessageAs(familyName, memberName, url) : f.inviteMessage(familyName, url), deps);
}
