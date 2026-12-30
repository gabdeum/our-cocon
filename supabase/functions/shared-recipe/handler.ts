// Spec 019: the share endpoint, the only public way to read a shared recipe (FR-002). Kept free of
// Deno and npm imports so the tests run it with fake dependencies; index.ts wires the real ones.

import { photoPaths, type Shared } from '../_shared/recipe-photos.ts';

/** A share token: 32 random bytes in base64url (packages/schemas/share.ts). */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Signed photo links last an hour, like the app's own (032-later L26). */
export const SIGNED_SECONDS = 60 * 60;

export interface Deps {
  /** `shared_recipe(token)` with the service role: null when the link isn't shared. */
  sharedRecipe: (token: string) => Promise<Shared | null>;
  /**
   * Signed links by path, as `/storage/v1/object/sign/…?token=…`: inside Supabase the function
   * only knows an internal address, so callers put their own public Supabase URL in front.
   * Paths it can't sign are left out.
   */
  signPhotos: (paths: string[], seconds: number) => Promise<Record<string, string>>;
}

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'GET') return json(405, { status: 'method_not_allowed' });
  const token = new URL(request.url).searchParams.get('token') ?? '';
  if (!TOKEN.test(token)) return json(404, { status: 'not_shared' });
  try {
    const shared = await deps.sharedRecipe(token);
    if (!shared) return json(404, { status: 'not_shared' });
    const paths = photoPaths(shared);
    const signedPhotos = paths.length > 0 ? await deps.signPhotos(paths, SIGNED_SECONDS) : {};
    // `photo_prefix` stays here; photo paths (and their signed links) are the only place ids show.
    return json(200, { recipe: shared.recipe, signedPhotos });
  } catch {
    return json(500, { status: 'error' });
  }
}
