import type { Database } from '@cocon/schemas';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { FEATURES, type Feature } from './features';

describe('FEATURES', () => {
  it('matches the database enum', () => {
    expectTypeOf<Feature>().toEqualTypeOf<Database['public']['Enums']['usage_feature']>();
    expect(new Set(FEATURES).size).toBe(FEATURES.length);
  });
});
