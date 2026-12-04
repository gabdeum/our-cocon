// Spec 093 FR-006 against local Supabase: the nightly reset makes the accounts and the family once,
// then puts the content back without signing anyone out. Skipped when Supabase isn't running locally.
import { execFileSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { alexEmail, resetReviewFamilies, reviewEmail } from './review-families';

function localStatus(): { url: string; serviceKey: string; anonKey: string } | null {
  try {
    const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const s = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string | undefined>;
    return s.API_URL && s.SERVICE_ROLE_KEY && s.ANON_KEY ? { url: s.API_URL, serviceKey: s.SERVICE_ROLE_KEY, anonKey: s.ANON_KEY } : null;
  } catch {
    return null;
  }
}

describe('resetReviewFamilies', () => {
  it('refuses a short password, and never puts the password in an error', async () => {
    const http = vi.fn(async () => new Response('{"msg":"nope"}', { status: 500 }));
    await expect(resetReviewFamilies({ url: 'http://x', serviceKey: 'k', password: 'short', fetch: http })).rejects.toThrow('at least 12');
    await expect(resetReviewFamilies({ url: 'http://x', serviceKey: 'k', password: 'a-long-secret-password', fetch: http })).rejects.toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('a-long-secret-password') as string }),
    );
  });
});

const local = localStatus();
if (!local && process.env.CI) throw new Error('Local Supabase must be running in CI for the review families test');
if (!local) console.warn('review-families.test.ts skipped: local Supabase is not running (pnpm dev starts it).');

describe.skipIf(!local)('the nightly reset against local Supabase', () => {
  const { url, serviceKey, anonKey } = local ?? { url: '', serviceKey: '', anonKey: '' };
  const platform = `s${Array.from({ length: 10 }, () => String.fromCharCode(97 + randomInt(26))).join('')}`;
  const password = 'review-test-password-093';
  const admin = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
  const rest = async (path: string) => (await (await fetch(`${url}${path}`, { headers: admin })).json()) as Record<string, unknown>[];
  const auth = async (path: string, body: unknown) =>
    (await (await fetch(`${url}/auth/v1/${path}`, { method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json()) as Record<string, string>;
  let familyId = '';

  afterAll(async () => {
    if (familyId) await fetch(`${url}/rest/v1/families?id=eq.${familyId}`, { method: 'DELETE', headers: admin });
    for (const email of [reviewEmail(platform), alexEmail(platform)]) {
      const { users } = (await (await fetch(`${url}/auth/v1/admin/users?filter=${encodeURIComponent(email)}`, { headers: admin })).json()) as { users: { id: string; email: string }[] };
      for (const u of users.filter((x) => x.email === email)) await fetch(`${url}/auth/v1/admin/users/${u.id}`, { method: 'DELETE', headers: admin });
    }
  });

  it('makes the accounts and the family, and resets it without signing the reviewer out', async () => {
    const first = await resetReviewFamilies({ url, serviceKey, password, platforms: [platform] });
    familyId = first[platform] ?? '';
    const session = await auth('token?grant_type=password', { email: reviewEmail(platform), password });
    expect(session.access_token).toBeTruthy();
    const alex = await auth('token?grant_type=password', { email: alexEmail(platform), password });
    expect(alex.access_token).toBeUndefined();

    await fetch(`${url}/rest/v1/recipes?family_id=eq.${familyId}`, { method: 'DELETE', headers: admin });
    const second = await resetReviewFamilies({ url, serviceKey, password, platforms: [platform] });
    expect(second[platform]).toBe(familyId);
    expect(await rest(`/rest/v1/recipes?select=id&family_id=eq.${familyId}`)).toHaveLength(8);
    expect(await rest(`/rest/v1/members?select=id&family_id=eq.${familyId}`)).toHaveLength(3);
    const refreshed = await auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token });
    expect(refreshed).toMatchObject({ access_token: expect.any(String) });
  });
});
