import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error: plain ESM script without types
import { checkListings, checkPrivacy, field, findSecrets, overLimit } from './listings-check.mjs';
// @ts-expect-error: plain ESM script without types
import { packageFiles, refusal } from './listings-chatgpt.mjs';

const REPO = join(__dirname, '..');
/** A made-up key in a real key's shape, put together here so no key-shaped text is committed. */
const fake = (prefix: string) => prefix + ['Zq7', 'Xw3', 'Pl9', 'Mn2', 'Kj5', 'Hg8', 'Fd1', 'Sa4'].join('');
const roots: string[] = [];

/** A copy of the repo's listings, contract and app.json to break on purpose. */
function copy() {
  const root = mkdtempSync(join(tmpdir(), 'listings-check-'));
  roots.push(root);
  cpSync(join(REPO, 'listings'), join(root, 'listings'), { recursive: true });
  for (const file of ['apps/mcp/contract.json', 'apps/app/app.json']) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    cpSync(join(REPO, file), join(root, file));
  }
  const edit = (file: string, change: (text: string) => string) => {
    const path = join(root, file);
    writeFileSync(path, change(readFileSync(path, 'utf8')));
  };
  return { root, edit };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('listings check (spec 094)', () => {
  it("SC-001: the repo's listings pass", () => {
    expect(checkListings(REPO)).toEqual([]);
  });

  it('edge: a field over its limit names the field, the limit and how much it is over', () => {
    expect(overLimit('shared.md › Long description', 'a'.repeat(2145), 2000, 'characters')).toBe(
      'shared.md › Long description: 2,145 characters, limit 2,000 (145 over).',
    );
    expect(overLimit('x', 'a'.repeat(2000), 2000, 'characters')).toBeNull();
    const { root, edit } = copy();
    edit('listings/app-store/metadata.md', (t) => t.replace('Family plans, meals and lists', 'Family plans, meals, lists and more'));
    expect(checkListings(root)).toEqual(['app-store/metadata.md › Subtitle: 35 characters, limit 30 (5 over).']);
  });

  it('reads a field up to the next heading, without notes in brackets', () => {
    expect(field('# T\n\n## Name\n\nOur Cocon\n\n(a note)\n\n## Next\n\nx', 'Name')).toBe('Our Cocon');
    expect(field('## Other\n\nx', 'Name')).toBeNull();
  });

  it('US3: a test prompt naming a tool that no longer exists fails, naming the prompt and the tool', () => {
    const { root, edit } = copy();
    edit('apps/mcp/contract.json', (t) => JSON.stringify((JSON.parse(t) as { name: string }[]).filter((tool) => tool.name !== 'add_groceries')));
    const errors = checkListings(root) as string[];
    expect(errors).toContain(
      'test-prompts.md › Positive 2: Add to the grocery list ("Add 1 litre of milk, 2 lemons and 500 g of carrots to our grocery list."): tool "add_groceries" isn\'t in apps/mcp/contract.json (renamed or removed?).',
    );
    expect(errors.some((e) => e.startsWith('chatgpt/plugin.json › positive test case 2') && e.includes('"add_groceries"'))).toBe(true);
  });

  it('the ChatGPT package must match test-prompts.md', () => {
    const { root, edit } = copy();
    edit('listings/test-prompts.md', (t) => t.replace('Write a short poem about autumn leaves.', 'Write a haiku.'));
    expect(checkListings(root)).toContain('chatgpt/plugin.json › negative test cases differs from test-prompts.md › ChatGPT: negative cases: copy it again.');
  });

  it('catches a password or token, not the review-notes wording', () => {
    expect(findSecrets('Password: in the review notes field', 'a.md')).toEqual([]);
    expect(findSecrets('Password: the sealed `prod-review-password`', 'a.md')).toEqual([]);
    expect(findSecrets('https://ourcocon.com/support#connect', 'a.md')).toEqual([]);
    expect(findSecrets('Password: Tr0ub4dor-horse', 'a.md')[0]).toMatch(/^a\.md:1: "Password" is followed by what looks like the password itself\./);
    expect(findSecrets('x\nkey eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc', 'b.md')[0]).toMatch(/^b\.md:2: looks like a JSON Web Token\./);
    expect(findSecrets('client 4f9a1c2b7d8e0f3a6b5c4d2e1f0a9b8c7d6e5f4a', 'c.md')[0]).toMatch(/generated token/);
    const { root, edit } = copy();
    edit('listings/gemini.md', (t) => `${t}\nclient_secret: ${fake('sb_secret_')}\n`);
    expect((checkListings(root) as string[]).some((e) => e.startsWith('gemini.md:') && e.includes('client_secret'))).toBe(true);
  });

  it("catches this project's key formats, even next to a full stop or a slash", () => {
    expect(findSecrets(`Use ${fake('sb_secret_')}.`, 'a.md')[0]).toMatch(/a Supabase key/);
    expect(findSecrets(`The key is ${fake('re_Ab12Cd34_')}.`, 'a.md')[0]).toMatch(/a Resend key/);
    expect(findSecrets('see /4f9a1c2b7d8e0f3a6b5c4d2e1f0a9b8c7d6e5f4a/', 'a.md')[0]).toMatch(/generated token/);
    expect(findSecrets('MIGTAgEAMBMG+ByqGSM49AgEGCCq/GSM49AwEHBHkw+dwIBAQQgXy/Z', 'a.md')[0]).toMatch(/base64/);
    expect(findSecrets('Password — Mart1nsFamily!2026', 'a.md')[0]).toMatch(/looks like the password itself/);
    expect(findSecrets('The password is Martins-Family!', 'a.md')[0]).toMatch(/looks like the password itself/);
  });

  it('with REVIEW_PASSWORD set, refuses a file holding that password, however it is written', () => {
    expect(findSecrets('Reviewers type correct horse battery staple', 'a.md', ['correct horse battery staple'])[0]).toMatch(/^a\.md:1: holds the review password\./);
    const { root, edit } = copy();
    edit('listings/app-store/review-notes.md', (t) => `${t}\nthen: correct horse battery staple\n`);
    expect(checkListings(root, [])).toEqual([]);
    expect((checkListings(root, ['correct horse battery staple']) as string[])[0]).toMatch(/^app-store\/review-notes\.md:\d+: holds the review password\./);
  });

  it('refuses a link to a file outside listings/ (the zip would carry what it points to)', () => {
    const { root } = copy();
    symlinkSync(join(REPO, 'package.json'), join(root, 'listings/chatgpt/assets/x.png'));
    expect(checkListings(root)).toContain('chatgpt/assets/x.png: is a link to another file. Put the file itself here.');
  });

  it('the App Privacy answers must match the privacy manifest', () => {
    const app = JSON.parse(readFileSync(join(REPO, 'apps/app/app.json'), 'utf8')) as { expo: { ios: { privacyManifests: { NSPrivacyCollectedDataTypes: unknown[] } } } };
    const table = readFileSync(join(REPO, 'listings/app-store/privacy.md'), 'utf8');
    expect(checkPrivacy(table, app)).toEqual([]);
    const withoutPurchases = table.split('\n').filter((l) => !l.includes('PurchaseHistory')).join('\n');
    expect(checkPrivacy(withoutPurchases, app)).toEqual([
      'app-store/privacy.md: NSPrivacyCollectedDataTypePurchaseHistory is in the privacy manifest (apps/app/app.json) but not in the table.',
    ]);
    expect(checkPrivacy(table.replace('| Usage Data › Product Interaction | NSPrivacyCollectedDataTypeProductInteraction | Analytics |', '| x | NSPrivacyCollectedDataTypeProductInteraction | App Functionality |'), app)).toEqual([
      "app-store/privacy.md › NSPrivacyCollectedDataTypeProductInteraction: the purposes differ from the privacy manifest's.",
    ]);
  });

  it('edge: no demo video URL, no zip', () => {
    const review = (url: string) => ({ extensions: { 'com.openai': { review: { demo_recording_url: url } } } });
    expect(refusal(review(''))).toBe('Set demo_recording_url in listings/chatgpt/plugin.json first.');
    expect(refusal(review('youtube.com/x'))).toMatch(/must be an https:\/\/ link/);
    expect(refusal({ version: '1.0.0', ...review('https://youtu.be/abc') })).toBeNull();
    expect(refusal({ version: '../../x', ...review('https://youtu.be/abc') })).toMatch(/must look like 1\.0\.0/);
  });

  it('the zip holds the two manifests and the icons plugin.json names, nothing else', () => {
    const plugin = JSON.parse(readFileSync(join(REPO, 'listings/chatgpt/plugin.json'), 'utf8')) as object;
    expect(packageFiles(plugin)).toEqual(['plugin.json', 'mcp.json', 'assets/logo.png']);
    expect(() => packageFiles({ extensions: { 'com.openai': { interface: { logo: '../../.env.local' } } } })).toThrow(/must be files in \.\/assets/);
  });
});
