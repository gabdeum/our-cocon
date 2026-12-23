import { describe, expect, it } from 'vitest';
import { isNewTitle, ListSourceRef, ListSourcesRequest, seasonToFollow } from './list-sources';

describe('lists to follow (spec 112)', () => {
  it('FR-003: the season comes from the month, and some months have none', () => {
    expect([12, 10, 2, 7, 8].map(seasonToFollow)).toEqual(['christmas', 'halloween', 'valentine', 'summer', 'summer']);
    expect([1, 3, 4, 5, 6, 9, 11].map(seasonToFollow)).toEqual([null, null, null, null, null, null, null]);
  });

  it('FR-006: a title is new for 7 days from the sync that brought it', () => {
    const now = Date.parse('2026-12-20T12:00:00Z');
    expect(isNewTitle('2026-12-13T12:00:01Z', now)).toBe(true);
    expect(isNewTitle('2026-12-13T12:00:00Z', now)).toBe(false);
    expect(isNewTitle(null, now)).toBe(false);
  });

  it('a ref is a Cocon id or a Trakt number, nothing that could change a path', () => {
    expect(ListSourceRef.safeParse('123').success).toBe(true);
    expect(ListSourceRef.safeParse('00000000-0000-4000-8000-000000000001').success).toBe(true);
    for (const bad of ['../users/me', '0', '12/items', '', 'christmas']) expect(ListSourceRef.safeParse(bad).success, bad).toBe(false);
  });

  it('refuses a request it does not know', () => {
    expect(ListSourcesRequest.safeParse({ op: 'follow', source: 'trakt', ref: '1', language: 'en' }).success).toBe(true);
    expect(ListSourcesRequest.safeParse({ op: 'follow', source: 'letterboxd', ref: '1', language: 'en' }).success).toBe(false);
    expect(ListSourcesRequest.safeParse({ op: 'browse', month: 13, language: 'en' }).success).toBe(false);
  });
});
