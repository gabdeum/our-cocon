import { describe, expect, it } from 'vitest';
import { applyStoreLink } from '../build/runtime';
import { readBuilt } from './helpers';

// Spec 090 FR-005: the App Store link from config; "Coming soon to the App Store" until it's set.
describe('App Store link', () => {
  it('unset: "Coming soon to the App Store", not a link; "Use it on the web" stays', async () => {
    const html = applyStoreLink(await readBuilt('index.html'), null);
    expect(html).not.toContain('Download on the App Store');
    expect(html.match(/<span class="btn btn-soft btn-static">Coming soon to the App Store<\/span>/g)).toHaveLength(2);
    expect(html).toContain('<!--store:soon--><a href="/#download">iPhone app</a>');
    expect(html).toContain('Use it on the web');
  });

  it('set: the ink link to the App Store, everywhere', async () => {
    const url = 'https://apps.apple.com/app/our-cocon/id1234567890';
    const html = applyStoreLink(await readBuilt('index.html'), url);
    expect(html).not.toContain('Coming soon to the App Store');
    expect(html.match(new RegExp(`href="${url}" data-cta="app_store"`, 'g'))).toHaveLength(2);
    expect(html).toContain(`<a href="${url}">iPhone app</a>`);
    expect(html).not.toContain('__APP_STORE_URL__');
  });
});
