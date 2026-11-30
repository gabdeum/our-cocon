import { languages, stringsFor } from '../strings';
import { MEMBER_COLORS, nextMemberColor, type MemberColor, type OnboardingPath, type OnboardingStepKey } from '@cocon/schemas';

/** Spec 084 FR-002: the steps each path counts in its progress bar, in order. */
export const CREATE_STEPS = ['about-you', 'name-cocon', 'settings', 'assistant', 'plan', 'invite'] as const;
export const JOIN_STEPS = ['join', 'about-you', 'join-settings', 'join-assistant'] as const;

export type OnboardingKind = 'create' | 'join';

/** "Step 3 of 6": where a step sits in its path (1-based), or null for Welcome and You're in. */
export function stepPosition(kind: OnboardingKind, step: OnboardingStepKey): { n: number; of: number } | null {
  const steps: readonly string[] = kind === 'create' ? CREATE_STEPS : JOIN_STEPS;
  const i = steps.indexOf(step);
  return i < 0 ? null : { n: i + 1, of: steps.length };
}

/** The step after this one; null at the end of the path. */
export function nextStep(kind: OnboardingKind, step: OnboardingStepKey): OnboardingStepKey | null {
  if (kind === 'join' && step === 'join-assistant') return 'join-done';
  const steps: readonly string[] = kind === 'create' ? CREATE_STEPS : JOIN_STEPS;
  const i = steps.indexOf(step);
  return i < 0 || i === steps.length - 1 ? null : (steps[i + 1] as OnboardingStepKey);
}

/** What the progress events say: a join opened from a link is its own path. */
export function analyticsPath(kind: OnboardingKind, fromLink: boolean): OnboardingPath {
  return kind === 'create' ? 'create' : fromLink ? 'link' : 'join';
}

export interface ColourOwner {
  color: MemberColor;
  name: string;
}

export interface ColourChoice {
  color: MemberColor;
  /** Someone else in the family has it (account or managed member). */
  takenBy: string | null;
}

/**
 * FR-004, FR-004b: the 8 colours with who has each. When every colour is taken, nothing is taken any
 * more (colours repeat, spec 033) and `allTaken` is true.
 */
export function colourChoices(others: readonly ColourOwner[]): { choices: ColourChoice[]; free: number; allTaken: boolean } {
  const owners = new Map<MemberColor, string>();
  for (const o of others) if (!owners.has(o.color)) owners.set(o.color, o.name);
  const free = MEMBER_COLORS.filter((c) => !owners.has(c)).length;
  const allTaken = free === 0;
  return {
    choices: MEMBER_COLORS.map((color) => ({ color, takenBy: allTaken ? null : (owners.get(color) ?? null) })),
    free,
    allTaken,
  };
}

/** The colour pre-selected on About you: the person's own if nobody else has it, else the first free one. */
export function preselectedColour(own: MemberColor | null, others: readonly ColourOwner[]): MemberColor {
  const taken = others.map((o) => o.color);
  if (own && (!taken.includes(own) || MEMBER_COLORS.every((c) => taken.includes(c)))) return own;
  return nextMemberColor(taken);
}

/** First word of a name, as the invite card and the colour grid show people. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

/** The token in a pasted invite link ("…/join/<token>"), if it is one. */
export function tokenFromLink(text: string): string | null {
  const m = /\/join\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(text.trim());
  return m?.[1] ?? null;
}

/** The placeholder Join saves as the name until About you, in whichever language it was saved. */
const placeholderNames: ReadonlySet<string> = new Set(languages.map((l) => stringsFor(l).onboarding.join.newMember));

/** The name About you starts from: the saved one, or nothing while it's still Join's placeholder. */
export const savedName = (displayName: string): string | null => (placeholderNames.has(displayName) ? null : displayName);
