#!/bin/sh
# Spec 090: fills in the website's per-environment values when the container starts.
# - The App Store buttons: the link once APP_STORE_URL is set, "Coming soon to the App Store" until then.
# - Staging pages say noindex, and its robots.txt keeps search engines out.
# - /config.js: where the contact form posts, and PostHog (apps/site/src/scripts/config.ts).
# - /.well-known/openai-apps-challenge and google-connected-apps, only when their value is set.
# - The Content-Security-Policy, allowing calls only to Supabase and PostHog (headers.conf includes it).
# Stops the container if a value is missing or could break out of the page.
set -eu

check() {
  case "$2" in
    *[!A-Za-z0-9._:/=+-]*)
      echo "write-config: $1 has unexpected characters" >&2
      exit 1
      ;;
  esac
}

case "${COCON_ENV:-}" in staging | prod) ;; *) echo "write-config: COCON_ENV must be staging or prod" >&2; exit 1 ;; esac
: "${SUPABASE_URL:?write-config: SUPABASE_URL is not set}"
check SUPABASE_URL "$SUPABASE_URL"
check POSTHOG_KEY "${POSTHOG_KEY:-}"
check POSTHOG_HOST "${POSTHOG_HOST:-}"
check OPENAI_APPS_CHALLENGE "${OPENAI_APPS_CHALLENGE:-}"
store=${APP_STORE_URL:-}
if [ -n "$store" ]; then
  check APP_STORE_URL "$store"
  case "$store" in https://apps.apple.com/*) ;; *) echo "write-config: APP_STORE_URL must start with https://apps.apple.com/" >&2; exit 1 ;; esac
fi

html=${SITE_HTML:-/usr/share/nginx/html}

for page in "$html"/*.html; do
  if [ -n "$store" ]; then
    sed -e '/<!--store:soon-->/d' -e "s#__APP_STORE_URL__#$store#g" "$page" > "$page.tmp"
  else
    sed -e '/<!--store:link-->/d' "$page" > "$page.tmp"
  fi
  if [ "$COCON_ENV" = staging ]; then
    sed -e 's#<!--robots-->#<meta name="robots" content="noindex">#' "$page.tmp" > "$page"
    rm "$page.tmp"
  else
    mv "$page.tmp" "$page"
  fi
done
if [ "$COCON_ENV" = staging ]; then
  printf 'User-agent: *\nDisallow: /\n' > "$html/robots.txt"
fi

cat > "$html/config.js" <<JS
window.__COCON_SITE__ = {
  env: "$COCON_ENV",
  contactUrl: "$SUPABASE_URL/functions/v1/contact",
  posthogKey: "${POSTHOG_KEY:-}" || undefined,
  posthogHost: "${POSTHOG_HOST:-}" || undefined
};
JS

connect="'self' $SUPABASE_URL${POSTHOG_HOST:+ $POSTHOG_HOST}"
cat > "${SITE_CSP_FILE:-/tmp/cocon-site-csp.conf}" <<CSP
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src $connect; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" always;
CSP

mkdir -p "$html/.well-known"
rm -f "$html/.well-known/openai-apps-challenge" "$html/.well-known/google-connected-apps"
if [ -n "${OPENAI_APPS_CHALLENGE:-}" ]; then
  printf '%s' "$OPENAI_APPS_CHALLENGE" > "$html/.well-known/openai-apps-challenge"
fi
if [ -n "${GOOGLE_CONNECTED_APPS:-}" ]; then
  printf '%s\n' "$GOOGLE_CONNECTED_APPS" > "$html/.well-known/google-connected-apps"
fi
