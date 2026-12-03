// Spec 090: what the container writes into /config.js at start (infra/web/site/write-config.sh),
// or the dev server locally. Missing values switch the matching feature off.
export interface SiteConfig {
  env?: string;
  /** The contact Edge Function: `${SUPABASE_URL}/functions/v1/contact`. */
  contactUrl?: string;
  posthogKey?: string;
  posthogHost?: string;
}

declare global {
  interface Window {
    __COCON_SITE__?: SiteConfig;
  }
}

export const siteConfig = (win: Window = window): SiteConfig => win.__COCON_SITE__ ?? {};
