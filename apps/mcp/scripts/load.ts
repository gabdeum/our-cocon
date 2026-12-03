/**
 * Spec 091 SC-002: run this while a deploy replaces the MCP server; no request may fail.
 *
 *   pnpm --dir apps/mcp load https://mcp-staging.ourcocon.com [seconds]
 *
 * One request every 200 ms (60 s by default). With MCP_TOKEN set (an assistant's access token) it
 * lists the tools; without, each request is refused with 401, which still proves the server
 * answered. Anything else (a 502, a timeout, a refused connection) is a failure.
 */
const [url, seconds = '60'] = process.argv.slice(2);
if (!url) {
  console.error('Usage: pnpm --dir apps/mcp load <server url> [seconds]');
  process.exit(2);
}
const token = process.env.MCP_TOKEN;
const expected = token ? 200 : 401;
const end = Date.now() + Number(seconds) * 1000;
let sent = 0;
const failures: string[] = [];

async function call(n: number): Promise<void> {
  const started = Date.now();
  try {
    const res = await fetch(`${url}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: n, method: 'tools/list', params: {} }),
      signal: AbortSignal.timeout(45_000),
    });
    await res.text();
    if (res.status !== expected) failures.push(`#${n}: ${res.status} after ${Date.now() - started} ms`);
  } catch (error) {
    failures.push(`#${n}: ${error instanceof Error ? error.message : String(error)} after ${Date.now() - started} ms`);
  }
}

const calls: Promise<void>[] = [];
while (Date.now() < end) {
  calls.push(call(++sent));
  await new Promise((resolve) => setTimeout(resolve, 200));
}
await Promise.all(calls);
console.log(`${sent} requests, ${failures.length} failed`);
for (const failure of failures) console.log(failure);
process.exit(failures.length > 0 ? 1 : 0);

export {};
