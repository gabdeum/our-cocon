import { loadConfig } from './config.js';
import { createMcpAnalytics } from './analytics.js';
import { createAssistantCheckServer } from './assistant-check.js';
import { createHttpServer } from './server.js';

/** How long requests in flight may finish after a stop (Compose waits 25 s before killing). */
const DRAIN_MS = 20_000;

const config = loadConfig();
const analytics = createMcpAnalytics(config);
const server = createHttpServer(config, { analytics });
const check = createAssistantCheckServer();

server.listen(config.port, () => {
  console.log(`MCP server (${config.env}) on :${config.port}`);
});
check.listen(config.checkPort);

/**
 * Spec 091 FR-006: a deploy never fails a request. On a stop, take no new connections (Caddy keeps
 * retrying the dial until the new container answers), let the requests in flight finish, then exit.
 * A second signal exits at once.
 */
let stopping = false;
function stop() {
  if (stopping) process.exit(0);
  stopping = true;
  const exit = () => void analytics.shutdown().finally(() => process.exit(0));
  const force = setTimeout(() => {
    server.closeAllConnections();
    check.closeAllConnections();
    exit();
  }, DRAIN_MS);
  force.unref();
  let open = 2;
  const closed = () => {
    open -= 1;
    if (open === 0) {
      clearTimeout(force);
      exit();
    }
  };
  server.close(closed);
  check.close(closed);
  // Kept-alive connections with nothing in flight would hold close() up: drop them now.
  server.closeIdleConnections();
  check.closeIdleConnections();
}

for (const signal of ['SIGTERM', 'SIGINT'] as const) process.on(signal, stop);
