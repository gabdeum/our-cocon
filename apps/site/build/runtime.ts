// Spec 090: what the container does at start (infra/web/site/write-config.sh), for the local dev
// server and the tests. Each App Store button is built twice, one per line: `<!--store:link-->`
// (the real link) and `<!--store:soon-->` ("Coming soon to the App Store", not a link). One stays.

export function applyStoreLink(html: string, appStoreUrl: string | null): string {
  const drop = appStoreUrl ? 'soon' : 'link';
  return html
    .split('\n')
    .filter((line) => !line.includes(`<!--store:${drop}-->`))
    .join('\n')
    .replaceAll('__APP_STORE_URL__', appStoreUrl ?? '');
}

export const configJs = (config: Record<string, string>) => `window.__COCON_SITE__ = ${JSON.stringify(config)};\n`;
