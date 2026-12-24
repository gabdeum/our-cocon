# Spec 090: the website (ourcocon.com), static pages built by apps/site and served by unprivileged
# nginx. One build for staging and prod; per-environment values are filled in when it starts.
FROM node:24.11-slim AS build
WORKDIR /repo
RUN npm install -g pnpm@12.30.1
COPY . .
RUN pnpm install --frozen-lockfile --filter "@cocon/site..." \
 && pnpm --filter @cocon/site run build \
 && cp -r apps/site/dist /out
ARG COMMIT
RUN test -n "$COMMIT" && printf '{"commit":"%s"}\n' "$COMMIT" > /out/version.json

FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY --from=build --chown=nginx:nginx /out /usr/share/nginx/html
COPY infra/web/site/nginx.conf /etc/nginx/conf.d/default.conf
COPY infra/web/site/headers.conf /etc/nginx/site-headers.conf
COPY --chmod=755 infra/web/site/write-config.sh /docker-entrypoint.d/40-cocon-site.sh
# The start script writes config.js and the .well-known files next to the pages.
USER root
RUN rm -f /usr/share/nginx/html/50x.html && chown nginx:nginx /usr/share/nginx/html
USER 101
EXPOSE 8080
