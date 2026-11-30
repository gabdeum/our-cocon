import { describe, expect, it } from 'vitest';
import { colourChoices, firstName, nextStep, preselectedColour, savedName, stepPosition, tokenFromLink } from './onboarding';

describe('onboarding steps (spec 084 FR-002)', () => {
  it('counts 6 steps to create and 4 to join', () => {
    expect(stepPosition('create', 'about-you')).toEqual({ n: 1, of: 6 });
    expect(stepPosition('create', 'invite')).toEqual({ n: 6, of: 6 });
    expect(stepPosition('join', 'about-you')).toEqual({ n: 2, of: 4 });
    expect(stepPosition('join', 'join-done')).toBeNull();
  });

  it('never takes a joiner to Plan or Invite (US2.3)', () => {
    expect(nextStep('join', 'about-you')).toBe('join-settings');
    expect(nextStep('join', 'join-settings')).toBe('join-assistant');
    expect(nextStep('join', 'join-assistant')).toBe('join-done');
    expect(nextStep('create', 'assistant')).toBe('plan');
    expect(nextStep('create', 'invite')).toBeNull();
  });
});

describe('colour choices (FR-004)', () => {
  it('marks the colours others have, with their first names', () => {
    const { choices, free, allTaken } = colourChoices([
      { color: 'honey', name: 'Gabriel' },
      { color: 'peach', name: 'Marie' },
    ]);
    expect(free).toBe(6);
    expect(allTaken).toBe(false);
    expect(choices.find((c) => c.color === 'honey')?.takenBy).toBe('Gabriel');
    expect(choices.find((c) => c.color === 'rose')?.takenBy).toBeNull();
  });

  it('frees every colour once all 8 are taken (FR-004b)', () => {
    const all = (['honey', 'rose', 'sky', 'mint', 'lilac', 'peach', 'pistachio', 'clay'] as const).map((color) => ({ color, name: 'X' }));
    const { choices, free, allTaken } = colourChoices(all);
    expect(free).toBe(0);
    expect(allTaken).toBe(true);
    expect(choices.every((c) => c.takenBy === null)).toBe(true);
  });

  it('pre-selects your own colour, or the first free one', () => {
    expect(preselectedColour('sky', [{ color: 'honey', name: 'G' }])).toBe('sky');
    expect(preselectedColour('honey', [{ color: 'honey', name: 'G' }])).toBe('rose');
    expect(preselectedColour(null, [])).toBe('honey');
  });
});

describe('helpers', () => {
  it('reads a first name and a pasted link', () => {
    expect(firstName('  Marie Claire ')).toBe('Marie');
    const token = 'a'.repeat(43);
    expect(tokenFromLink(`https://app.ourcocon.com/join/${token}`)).toBe(token);
    expect(tokenFromLink(`Join us: https://app.ourcocon.com/join/${token}?x=1`)).toBe(token);
    expect(tokenFromLink('482917')).toBeNull();
  });
});

describe('the name About you starts from', () => {
  it("is empty while it's still Join's placeholder, in any language", () => {
    expect(savedName('New member')).toBeNull();
    expect(savedName('Nouveau membre')).toBeNull();
    expect(savedName('Nuevo miembro')).toBeNull();
    expect(savedName('Léa')).toBe('Léa');
  });
});
