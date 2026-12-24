# MCP server: one bundled file on Node, running as the unprivileged `node` user.
FROM node:24.11-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@12.30.1
COPY . .
RUN pnpm install --frozen-lockfile --filter "@cocon/mcp..." && pnpm --filter @cocon/mcp run build

FROM node:24.11-slim
ARG COMMIT
ENV NODE_ENV=production COCON_COMMIT=$COMMIT MCP_PORT=8787
WORKDIR /app
COPY --from=build /repo/apps/mcp/dist ./
USER node
EXPOSE 8787
# The process answers: 503 means Supabase is down (spec 091), which UptimeRobot and the stack's own
# containers report.
HEALTHCHECK --interval=10s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:8787/health').then(r=>process.exit(r.status===200||r.status===503?0:1),()=>process.exit(1))"]
CMD ["node", "--enable-source-maps", "main.js"]
