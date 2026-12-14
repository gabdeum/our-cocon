// Spec 102 FR-005: a refused write opens the Plan sheet; the banners open the Plan page.
import { describe, expect, it } from 'vitest';
import { paywallHref } from './plan-state';

describe('paywallHref', () => {
  it('sends a refused write to the sheet and everything else to the page, with what opened it', () => {
    expect(paywallHref('blocked_write')).toBe('/plan?source=blocked_write');
    expect(paywallHref('banner')).toBe('/settings/plan?source=banner');
    expect(paywallHref('trial_end')).toBe('/settings/plan?source=trial_end');
  });
});
