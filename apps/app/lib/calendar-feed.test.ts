import { describe, expect, it } from 'vitest';
import { defaultProvider, feedBaseUrl, feedUrl, planFileUrl, webcalUrl, whoNames } from './calendar-feed';

const token = 'a'.repeat(43);

describe('the feed host (spec 099)', () => {
  it('is cal. on prod, cal-staging. on staging, and the local MCP server in dev', () => {
    expect(feedBaseUrl({ env: 'prod', mcpUrl: 'https://mcp.ourcocon.com' })).toBe('https://cal.ourcocon.com');
    expect(feedBaseUrl({ env: 'staging', mcpUrl: 'https://mcp-staging.ourcocon.com' })).toBe('https://cal-staging.ourcocon.com');
    expect(feedBaseUrl({ env: 'local', mcpUrl: 'http://localhost:8787/' })).toBe('http://localhost:8787');
  });

  it('makes the link, its webcal twin and one Plan file', () => {
    const base = 'https://cal.ourcocon.com';
    expect(feedUrl(token, base)).toBe(`https://cal.ourcocon.com/${token}.ics`);
    expect(webcalUrl(token, base)).toBe(`webcal://cal.ourcocon.com/${token}.ics`);
    expect(webcalUrl(token, 'http://localhost:8787')).toBe(`webcal://localhost:8787/${token}.ics`);
    expect(planFileUrl(token, base)).toBe(`https://cal.ourcocon.com/p/${token}.ics`);
  });
});

it('opens Apple first on an iPhone, Google elsewhere', () => {
  expect(defaultProvider('ios')).toBe('apple');
  expect(defaultProvider('web')).toBe('google');
});

describe('whoNames', () => {
  const words = { me: 'Me', everyone: 'Everyone', other: 'Other' };
  const members = [
    { id: 'tom', display_name: 'Tom' },
    { id: 'me', display_name: 'Gabriel' },
    { id: 'lea', display_name: 'Léa' },
  ];
  it('says me first, then the others in family order, then Everyone and Other', () => {
    expect(whoNames({ people_member_ids: ['lea', 'me'], include_everyone: true, include_others: true }, members, 'me', words)).toEqual(['Me', 'Léa', 'Everyone', 'Other']);
    expect(whoNames({ people_member_ids: ['lea', 'tom'], include_everyone: false, include_others: false }, members, 'me', words)).toEqual(['Tom', 'Léa']);
  });
});
