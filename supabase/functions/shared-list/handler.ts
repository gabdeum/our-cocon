// Spec 106: the list share endpoint, the only public way to read or change a shared list (FR-005).
// Kept free of Deno and npm imports so the tests run it with fake dependencies; index.ts wires the
// real ones. The database checks the link on every call; this only checks shapes.

/** A share token: 32 random bytes in base64url (packages/schemas/share.ts). */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** The random id a guest's browser keeps (FR-003): a v4 UUID it made. */
const GUEST = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A list body's version: md5 in hex (SharedListResponse). */
const VERSION = /^[0-9a-f]{32}$/;
/** A list body is at most 20 000 characters, so never more lines (LIST_BODY_MAX). */
const MAX_LINE = 20000;

/** A database refusal the page tells apart: the migration's `raise exception` names. */
export type Refusal = 'not_shared' | 'read_only' | 'too_many' | 'invalid';

/** The list types a link can be for (packages/schemas/lists.ts › ListType). */
const TYPES = ['classic', 'gift', 'movie', 'place'] as const;
type ListType = (typeof TYPES)[number];

export interface Deps {
  /** A service-role RPC: its result, or the refusal's name (any other failure throws). */
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown } | { refused: Refusal }>;
  /** `list_shared_opened`, a server event with no person (never content). */
  track: (event: 'list_shared_opened', properties: { type: ListType }) => Promise<void>;
}

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
const refusedStatus: Record<Refusal, number> = { not_shared: 404, read_only: 403, too_many: 429, invalid: 400 };

/** FR-003: a guest's first open counts once; the event never stops the page from loading. */
async function opened(token: string, guest: string, deps: Deps) {
  try {
    const result = await deps.rpc('shared_list_opened', { p_token: token, p_guest: guest });
    if ('refused' in result) return;
    const answer = result.data as { type?: unknown; first?: unknown } | null;
    if (answer?.first === true && TYPES.includes(answer.type as ListType)) await deps.track('list_shared_opened', { type: answer.type as ListType });
  } catch {
    // Counting is a nicety: the list still opens.
  }
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  try {
    if (request.method === 'GET') {
      const params = new URL(request.url).searchParams;
      const token = params.get('token') ?? '';
      if (!TOKEN.test(token)) return json(404, { status: 'not_shared' });
      const result = await deps.rpc('shared_list', { p_token: token });
      if ('refused' in result) return json(refusedStatus[result.refused], { status: result.refused });
      if (!result.data) return json(404, { status: 'not_shared' });
      const guest = params.get('guest') ?? '';
      if (GUEST.test(guest)) await opened(token, guest, deps);
      return json(200, result.data);
    }
    if (request.method !== 'POST') return json(405, { status: 'method_not_allowed' });
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return json(400, { status: 'bad_request' });
    const { token, op, line, checked, version } = body as Record<string, unknown>;
    if (typeof token !== 'string' || !TOKEN.test(token)) return json(404, { status: 'not_shared' });
    if (op !== 'tick' || !Number.isInteger(line) || (line as number) < 0 || (line as number) > MAX_LINE || typeof checked !== 'boolean' || typeof version !== 'string' || !VERSION.test(version)) {
      return json(400, { status: 'bad_request' });
    }
    const result = await deps.rpc('shared_list_tick', { p_token: token, p_line: line, p_checked: checked, p_version: version });
    if ('refused' in result) return json(refusedStatus[result.refused], { status: result.refused });
    // 'ok', or 'moved' (the body changed since: the page refetches) or 'invalid' (not a checkbox).
    if (result.data === 'invalid') return json(400, { status: 'invalid' });
    return json(200, { status: result.data === 'moved' ? 'moved' : 'ok' });
  } catch {
    return json(500, { status: 'error' });
  }
}
