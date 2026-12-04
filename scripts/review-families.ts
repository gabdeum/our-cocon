/**
 * Spec 093 FR-004 – FR-006: the App Store's and AI directories' reviewers' demo families, one per
 * platform, each "The Martins" (Camille, Alex and Léa). Makes the accounts when they're missing,
 * sets Camille's password from the sealed secret, then puts the family's content back as new, dated
 * from today (`reset_review_family`, one transaction). Sessions and assistant grants are never
 * touched, so a reviewer stays signed in and their assistant stays connected.
 *
 * Runs nightly on the server (systemd timer cocon-review@<env>, infra/bin/cocon-review); `pnpm
 * review:reset` runs it once against local Supabase, with the password `review-local-password`.
 * Only standard Supabase APIs (Auth admin and REST) with the service key. The password is never
 * printed.
 */

export const PLATFORMS = ['apple', 'openai', 'anthropic', 'google'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** The review login (FR-004), and Alex's account, which has no password and so can't sign in. */
export const reviewEmail = (platform: string) => `review-${platform}@ourcocon.com`;
export const alexEmail = (platform: string) => `review-${platform}-alex@ourcocon.com`;

/** Local development's password (never used on a server: the script refuses it there). */
export const LOCAL_PASSWORD = 'review-local-password';
const MIN_PASSWORD = 12;

export interface ReviewConfig {
  url: string;
  serviceKey: string;
  password: string;
  /** The four platforms; a test passes its own name (letters only). */
  platforms?: readonly string[];
  fetch?: typeof fetch;
}

interface AdminUser {
  id: string;
  email?: string;
}

export async function resetReviewFamilies({ url, serviceKey, password, platforms = PLATFORMS, fetch: http = fetch }: ReviewConfig): Promise<Record<string, string>> {
  if (password.length < MIN_PASSWORD) throw new Error(`The review password must be at least ${MIN_PASSWORD} characters.`);
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await http(`${url}${path}`, {
      method,
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    // Never the body we sent (it may hold the password); Supabase's answer doesn't echo it.
    if (!res.ok) throw new Error(`${method} ${path.split('?')[0]} failed: ${res.status} ${(await res.text()).slice(0, 300)}`);
    return (await res.json()) as T;
  };

  const findUser = async (email: string): Promise<AdminUser | null> => {
    for (let page = 1; ; page++) {
      const { users } = await call<{ users: AdminUser[] }>('GET', `/auth/v1/admin/users?page=${page}&per_page=200&filter=${encodeURIComponent(email)}`);
      const found = users.find((u) => u.email?.toLowerCase() === email);
      if (found) return found;
      if (users.length < 200) return null;
    }
  };

  /**
   * Whether the sealed password already signs this account in. Setting a password signs the person
   * out everywhere, so it's set only when it changed (a new secret); the session this check makes is
   * ended at once.
   */
  const passwordWorks = async (email: string): Promise<boolean> => {
    const res = await http(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) return false;
    const { access_token: token } = (await res.json()) as { access_token?: string };
    if (token) await http(`${url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: serviceKey, Authorization: `Bearer ${token}` } });
    return Boolean(token);
  };

  /** The account, flagged as a review account (FR-001); Camille's with the password (FR-002). */
  const account = async (email: string, withPassword: boolean): Promise<string> => {
    const existing = await findUser(email);
    if (existing) {
      const fields = { app_metadata: { review: true }, ...(withPassword && !(await passwordWorks(email)) ? { password } : {}) };
      await call('PUT', `/auth/v1/admin/users/${existing.id}`, fields);
      return existing.id;
    }
    const made = await call<AdminUser>('POST', '/auth/v1/admin/users', { email, email_confirm: true, app_metadata: { review: true }, ...(withPassword ? { password } : {}) });
    return made.id;
  };

  const families: Record<string, string> = {};
  for (const platform of platforms) {
    const owner = await account(reviewEmail(platform), true);
    const alex = await account(alexEmail(platform), false);
    families[platform] = await call<string>('POST', '/rest/v1/rpc/reset_review_family', { p_platform: platform, p_owner: owner, p_alex: alex });
  }
  return families;
}

/** Local development: the URL and service key from the Supabase CLI (never printed). */
async function localConfig(): Promise<{ url: string; serviceKey: string } | null> {
  const { execFileSync } = await import('node:child_process');
  try {
    const out = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const status = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string | undefined>;
    return status.API_URL && status.SERVICE_ROLE_KEY ? { url: status.API_URL, serviceKey: status.SERVICE_ROLE_KEY } : null;
  } catch {
    return null;
  }
}

// CLI: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... REVIEW_PASSWORD=... node review.mjs (or `pnpm review:reset` locally).
if (import.meta.url === `file://${process.argv[1]}`) {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: serviceKey, REVIEW_PASSWORD: sealed } = process.env;
  const server = url && serviceKey ? { url, serviceKey } : null;
  const config = server ?? (await localConfig());
  const password = server ? sealed : LOCAL_PASSWORD;
  if (!config) {
    console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are not set, and local Supabase is not running.');
    process.exit(1);
  }
  if (!password || (server && password === LOCAL_PASSWORD)) {
    console.error('REVIEW_PASSWORD is not set (seal it: sudo cocon-secrets ask <env>-review-password "Review password").');
    process.exit(1);
  }
  resetReviewFamilies({ ...config, password }).then(
    (families) => console.log(`Reset ${Object.keys(families).length} review families: ${Object.keys(families).join(', ')}.`),
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exit(1);
    },
  );
}
