import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryKey } from '@tanstack/react-query';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));
const { createQueryClient, shouldPersistQuery } = await import('./query');

const client = createQueryClient();
afterEach(() => client.clear());
const saved = (queryKey: QueryKey) => {
  client.setQueryData(queryKey, []);
  const query = client.getQueryCache().find({ queryKey });
  return query && shouldPersistQuery(query);
};

describe("what's saved on the device", () => {
  it("the family's things, never what it looked for in other families' lists and recipes", () => {
    expect(saved(['recipes', 'f', 'list'])).toBe(true);
    for (const key of [['shared-recipe', 'x'], ['list_sources', 'f', 'recipes', 'poireau'], ['list_sources', 'f', 'search', 'all', 'ghibli', 'en'], ['list_sources', 'f', 'recipe', 'x']]) expect(saved(key)).toBe(false);
  });
});
