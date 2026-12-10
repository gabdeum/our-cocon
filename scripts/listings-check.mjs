// Spec 094 FR-008: `pnpm listings:check` keeps listings/ ready to paste into each portal. It checks
// every length limit, that each tool a test case names exists in apps/mcp/contract.json, that copied
// fields match their source (the ChatGPT package and Gemini's answers come from shared.md and
// test-prompts.md), that the App Privacy answers match the app's privacy manifest, and that no file
// holds a password or token. Prints only problems; exits 1 when there are any. CI runs it.
// `REVIEW_PASSWORD=… pnpm listings:check` also refuses any file holding the review password itself.
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Markdown fields and their limits: the strictest of the platforms that use each one. `each` holds
 * every list item to the limit; words count for Gemini's "under 30 words".
 */
export const LIMITS = [
  { file: 'shared.md', field: 'Name', limit: 30, unit: 'characters' },
  { file: 'shared.md', field: 'One-liner', limit: 200, unit: 'characters' },
  { file: 'shared.md', field: 'Short description', limit: 29, unit: 'words' },
  { file: 'shared.md', field: 'Long description', limit: 2000, unit: 'characters' },
  { file: 'shared.md', field: 'Capabilities', limit: 120, unit: 'characters', each: true },
  { file: 'claude-directory.md', field: 'Server name', limit: 100, unit: 'characters' },
  { file: 'claude-directory.md', field: 'One-liner', limit: 200, unit: 'characters' },
  { file: 'gemini.md', field: 'Description', limit: 29, unit: 'words' },
  { file: 'gemini.md', field: 'Capabilities', limit: 120, unit: 'characters', each: true },
  { file: 'app-store/metadata.md', field: 'Name', limit: 30, unit: 'characters' },
  { file: 'app-store/metadata.md', field: 'Subtitle', limit: 30, unit: 'characters' },
  { file: 'app-store/metadata.md', field: 'Keywords', limit: 100, unit: 'bytes' },
  { file: 'app-store/metadata.md', field: 'Description', limit: 4000, unit: 'characters' },
  { file: 'app-store/metadata.md', field: 'Promotional text', limit: 170, unit: 'characters' },
  { file: 'app-store/metadata.md', field: "What's New", limit: 4000, unit: 'characters' },
  { file: 'app-store/metadata.md', field: 'Subscription display name', limit: 30, unit: 'characters' },
  { file: 'app-store/metadata.md', field: 'Subscription description', limit: 45, unit: 'characters' },
];

/** plugin.json fields (OpenAI's final-submission limits), by path under the manifest. */
export const PLUGIN_LIMITS = [
  { path: 'name', limit: 64, unit: 'characters' },
  { path: 'description', limit: 1024, unit: 'characters' },
  { path: 'extensions.com\\.openai.interface.displayName', limit: 30, unit: 'characters' },
  { path: 'extensions.com\\.openai.interface.shortDescription', limit: 30, unit: 'characters' },
  { path: 'extensions.com\\.openai.interface.longDescription', limit: 4000, unit: 'characters' },
  { path: 'extensions.com\\.openai.interface.developerName', limit: 80, unit: 'characters' },
  { path: 'extensions.com\\.openai.interface.capabilities', limit: 120, unit: 'characters', each: true, most: 20 },
  { path: 'extensions.com\\.openai.interface.defaultPrompt', limit: 128, unit: 'characters', each: true, most: 3 },
];

const n = (value) => value.toLocaleString('en-US');

/** The size of a text in the limit's unit. */
export function measure(text, unit) {
  if (unit === 'bytes') return Buffer.byteLength(text, 'utf8');
  if (unit === 'words') return text.split(/\s+/).filter(Boolean).length;
  return [...text].length;
}

/** "<file> › <field>: 2,145 characters, limit 2,000 (145 over).", or null within the limit. */
export function overLimit(where, text, limit, unit) {
  const size = measure(text, unit);
  return size > limit ? `${where}: ${n(size)} ${unit}, limit ${n(limit)} (${n(size - limit)} over).` : null;
}

/**
 * A field's text: everything under the heading named `name` (any level), up to the next heading.
 * Lines in round brackets are notes for Gabriel, not part of the field. Null when there's no such heading.
 */
export function field(markdown, name) {
  const lines = markdown.split('\n');
  const start = lines.findIndex((line) => /^#{1,6} /.test(line) && line.replace(/^#+ /, '').trim() === name);
  if (start < 0) return null;
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6} /.test(line)) break;
    if (/^\(.*\)$/.test(line.trim())) continue;
    body.push(line);
  }
  return body.join('\n').trim();
}

/** A field's list items ("- …"), without the dash. */
export const items = (text) => text.split('\n').filter((line) => line.startsWith('- ')).map((line) => line.slice(2).trim());

/** The test cases in test-prompts.md: each `### Heading` with its Prompt, Expected tools and Expected result. */
export function testCases(markdown) {
  const cases = [];
  for (const section of markdown.split(/^### /m).slice(1)) {
    const heading = section.split('\n')[0].trim();
    const line = (label) => section.match(new RegExp(`^- \\*\\*${label}:\\*\\* (.+)$`, 'm'))?.[1].trim() ?? null;
    const tools = line('Expected tools');
    cases.push({
      heading,
      kind: heading.match(/^(Positive|Negative|Gemini)\b/)?.[1] ?? null,
      title: heading.replace(/^\w+ \d+:?\s*/, ''),
      prompt: line('Prompt'),
      tools: tools === null || tools === 'none' ? [] : [...tools.matchAll(/`([^`]+)`/g)].map((m) => m[1]),
      toolsLine: tools,
      result: line('Expected result'),
    });
  }
  return cases;
}

const SECRET_PATTERNS = [
  ['a JSON Web Token', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['an API key', /\b(?:sk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{16,}/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{20,}/],
  ['a Supabase key', /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{16,}/],
  ['a Resend key', /\bre_[A-Za-z0-9]{6,}_[A-Za-z0-9]{16,}/],
  ['an AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a PostHog key', /\bph[cx]_[A-Za-z0-9]{20,}/],
];

/** A value after "password", "secret", "token" or "api key" (then ":", "=", a dash or "is") that looks like the thing itself. */
const LABELLED = /\b(password|passwd|secret|token|api[ _-]?key|client[ _-]?secret)\b\**\s*(?:[:=—–-]|\bis\b)\**\s*[`"']?([^\s`"',]+)/gi;
/** Letters and digits mixed (8+), or 12+ characters with a capital or a symbol: not a word like "prod-review-password". */
const looksSecret = (value) => (value.length >= 8 && /\d/.test(value) && /[A-Za-z]/.test(value)) || (value.length >= 12 && /[^a-z-]/.test(value));
const mixed = (s) => /\d/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s);
/** A long run of letters and digits, like a generated token, even when a "." or "/" sits next to it. */
const RANDOM = /(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}(?![A-Za-z0-9_-])/;
/** A base64 body (a .p8 key without its BEGIN line, a client secret). */
const BASE64 = /[A-Za-z0-9+/]{40,}={0,2}/g;

/**
 * "<file>:<line>: looks like a …" for each line that seems to hold a password or token. `known` are
 * exact secrets to refuse wherever they appear (the review password, from REVIEW_PASSWORD).
 */
export function findSecrets(text, file, known = []) {
  const found = [];
  text.split('\n').forEach((line, i) => {
    const where = `${file}:${i + 1}`;
    const add = (problem) => found.push(`${where}: ${problem}`);
    for (const secret of known) if (secret && line.includes(secret)) add('holds the review password.');
    for (const [kind, pattern] of SECRET_PATTERNS) if (pattern.test(line)) add(`looks like ${kind}.`);
    for (const m of line.matchAll(LABELLED)) if (looksSecret(m[2])) add(`"${m[1]}" is followed by what looks like the ${m[1].toLowerCase()} itself.`);
    const flagged = () => found.some((f) => f.startsWith(`${where}:`));
    if (!flagged() && RANDOM.test(line)) add('looks like a generated token or key.');
    if (!flagged() && [...line.matchAll(BASE64)].some((m) => mixed(m[0]))) add('looks like a key in base64.');
  });
  return found.map((f) => `${f} Passwords and tokens go only into the portals, never into listings/.`);
}

const at = (object, path) => path.split(/(?<!\\)\./).reduce((o, key) => o?.[key.replace('\\.', '.')], object);

/** Every problem in `<root>/listings`, as sentences. Empty when it's ready. */
export function checkListings(root = ROOT, known = [process.env.REVIEW_PASSWORD ?? '']) {
  const dir = join(root, 'listings');
  const errors = [];
  const read = (file) => readFileSync(join(dir, file), 'utf8');
  const files = {};
  for (const file of new Set(LIMITS.map((l) => l.file).concat(['test-prompts.md', 'app-store/privacy.md']))) files[file] = read(file);

  // Lengths.
  for (const { file, field: name, limit, unit, each } of LIMITS) {
    const text = field(files[file], name);
    if (!text) {
      errors.push(`${file} › ${name}: missing (add a "## ${name}" heading with its text).`);
      continue;
    }
    const values = each ? items(text) : [text];
    values.forEach((value, i) => {
      const problem = overLimit(each ? `${file} › ${name} › item ${i + 1}` : `${file} › ${name}`, value, limit, unit);
      if (problem) errors.push(problem);
    });
  }

  // The ChatGPT package.
  const plugin = JSON.parse(read('chatgpt/plugin.json'));
  for (const { path, limit, unit, each, most } of PLUGIN_LIMITS) {
    const name = `chatgpt/plugin.json › ${path.replaceAll('\\.', '.')}`;
    const value = at(plugin, path);
    if (value === undefined) {
      errors.push(`${name}: missing.`);
      continue;
    }
    const values = each ? [value].flat() : [value];
    if (most && values.length > most) errors.push(`${name}: ${values.length} items, at most ${most}.`);
    values.forEach((v, i) => {
      const problem = overLimit(each ? `${name} › item ${i + 1}` : name, String(v), limit, unit);
      if (problem) errors.push(problem);
    });
  }

  // Tools.
  const contract = new Set(JSON.parse(readFileSync(join(root, 'apps/mcp/contract.json'), 'utf8')).map((t) => t.name));
  const missingTool = (where, tool) => `${where}: tool "${tool}" isn't in apps/mcp/contract.json (renamed or removed?).`;
  const cases = testCases(files['test-prompts.md']);
  for (const c of cases) {
    if (!c.prompt) errors.push(`test-prompts.md › ${c.heading}: no "- **Prompt:**" line.`);
    if (c.toolsLine === null) errors.push(`test-prompts.md › ${c.heading}: no "- **Expected tools:**" line (write "none" for a negative case).`);
    if (c.kind !== 'Negative' && c.toolsLine !== null && c.tools.length === 0) errors.push(`test-prompts.md › ${c.heading}: name the tools it should call.`);
    for (const tool of c.tools) if (!contract.has(tool)) errors.push(missingTool(`test-prompts.md › ${c.heading} ("${c.prompt}")`, tool));
  }
  const review = at(plugin, 'extensions.com\\.openai.review') ?? {};
  const positive = review.test_cases?.positive ?? [];
  const negative = review.test_cases?.negative ?? [];
  positive.forEach((t, i) => {
    for (const tool of String(t.tools_triggered ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
      if (!contract.has(tool)) errors.push(missingTool(`chatgpt/plugin.json › positive test case ${i + 1} ("${t.prompt}")`, tool));
    }
  });

  // Counts.
  const ofKind = (kind) => cases.filter((c) => c.kind === kind);
  if (ofKind('Positive').length !== 5) errors.push(`test-prompts.md: ${ofKind('Positive').length} positive ChatGPT cases; OpenAI needs exactly 5.`);
  if (ofKind('Negative').length !== 3) errors.push(`test-prompts.md: ${ofKind('Negative').length} negative ChatGPT cases; OpenAI needs exactly 3.`);
  const gemini = ofKind('Gemini');
  const name = field(files['shared.md'], 'Name') ?? 'Our Cocon';
  if (gemini.length < 3) errors.push(`test-prompts.md: ${gemini.length} Gemini prompts; Gemini needs at least 3.`);
  if (gemini.filter((c) => c.prompt?.startsWith(`@${name}`)).length < 2) errors.push(`test-prompts.md: Gemini needs at least 2 prompts starting with "@${name}".`);
  if (!gemini.some((c) => c.prompt && !c.prompt.startsWith('@') && c.prompt.includes(name))) errors.push(`test-prompts.md: Gemini needs a prompt naming ${name} mid-sentence.`);
  for (const c of gemini) if (c.prompt && /["“”]|^\d/.test(c.prompt)) errors.push(`test-prompts.md › ${c.heading}: Gemini prompts can't have quotation marks or start with a number.`);
  if (items(field(files['shared.md'], 'Capabilities') ?? '').length < 3) errors.push('shared.md › Capabilities: at least 3.');

  // Copies match their source.
  const same = (where, copy, source, sourceName) => {
    if (JSON.stringify(copy) !== JSON.stringify(source)) errors.push(`${where} differs from ${sourceName}: copy it again.`);
  };
  const shared = (f) => field(files['shared.md'], f);
  const iface = at(plugin, 'extensions.com\\.openai.interface') ?? {};
  same('chatgpt/plugin.json › interface.longDescription', iface.longDescription, shared('Long description'), 'shared.md › Long description');
  same('chatgpt/plugin.json › interface.capabilities', iface.capabilities, items(shared('Capabilities') ?? ''), 'shared.md › Capabilities');
  same('chatgpt/plugin.json › description', plugin.description, shared('One-liner'), 'shared.md › One-liner');
  same('claude-directory.md › One-liner', field(files['claude-directory.md'], 'One-liner'), shared('One-liner'), 'shared.md › One-liner');
  same('gemini.md › Description', field(files['gemini.md'], 'Description'), shared('Short description'), 'shared.md › Short description');
  same('gemini.md › Capabilities', items(field(files['gemini.md'], 'Capabilities') ?? ''), items(shared('Capabilities') ?? ''), 'shared.md › Capabilities');
  same('gemini.md › Example prompts', items(field(files['gemini.md'], 'Example prompts') ?? ''), gemini.map((c) => c.prompt), 'test-prompts.md › Gemini prompts');
  same(
    'chatgpt/plugin.json › positive test cases',
    positive.map((t) => [t.description, t.prompt, t.tools_triggered, t.expected_behavior]),
    ofKind('Positive').map((c) => [c.title, c.prompt, c.tools.join(', '), c.result]),
    'test-prompts.md › ChatGPT: positive cases',
  );
  same(
    'chatgpt/plugin.json › negative test cases',
    negative.map((t) => [t.description, t.prompt]),
    ofKind('Negative').map((c) => [c.title, c.prompt]),
    'test-prompts.md › ChatGPT: negative cases',
  );

  errors.push(...checkPrivacy(files['app-store/privacy.md'], JSON.parse(readFileSync(join(root, 'apps/app/app.json'), 'utf8'))));
  errors.push(...scanSecrets(dir, known.filter(Boolean)));
  return errors;
}

const PURPOSES = { 'App Functionality': 'NSPrivacyCollectedDataTypePurposeAppFunctionality', Analytics: 'NSPrivacyCollectedDataTypePurposeAnalytics' };

/** The App Privacy table against `ios.privacyManifests` › NSPrivacyCollectedDataTypes. */
export function checkPrivacy(markdown, appJson) {
  const errors = [];
  const where = 'app-store/privacy.md';
  const manifest = new Map((appJson.expo?.ios?.privacyManifests?.NSPrivacyCollectedDataTypes ?? []).map((d) => [d.NSPrivacyCollectedDataType, d]));
  const rows = new Map();
  for (const line of markdown.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells[2]?.startsWith('NSPrivacyCollectedDataType')) rows.set(cells[2], { purposes: cells[3], linked: cells[4], tracking: cells[5] });
  }
  for (const type of manifest.keys()) if (!rows.has(type)) errors.push(`${where}: ${type} is in the privacy manifest (apps/app/app.json) but not in the table.`);
  for (const [type, row] of rows) {
    const d = manifest.get(type);
    if (!d) {
      errors.push(`${where}: ${type} is in the table but not in the privacy manifest (apps/app/app.json).`);
      continue;
    }
    const purposes = row.purposes.split(',').map((p) => PURPOSES[p.trim()] ?? p.trim());
    if ([...purposes].sort().join() !== [...d.NSPrivacyCollectedDataTypePurposes].sort().join()) errors.push(`${where} › ${type}: the purposes differ from the privacy manifest's.`);
    if ((row.linked === 'Yes') !== d.NSPrivacyCollectedDataTypeLinked) errors.push(`${where} › ${type}: "Linked" differs from the privacy manifest.`);
    if ((row.tracking === 'Yes') !== d.NSPrivacyCollectedDataTypeTracking) errors.push(`${where} › ${type}: "Tracking" differs from the privacy manifest.`);
  }
  return errors;
}

/** Images and videos: the only files not read as text. */
const BINARY = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.mp4', '.mov']);

/** findSecrets over every file in the folder but images; a link to elsewhere is refused (the zip would follow it). */
export function scanSecrets(dir, known = []) {
  const found = [];
  const walk = (path) => {
    for (const entry of readdirSync(path)) {
      const full = join(path, entry);
      const stat = lstatSync(full);
      if (stat.isSymbolicLink()) found.push(`${relative(dir, full)}: is a link to another file. Put the file itself here.`);
      else if (stat.isDirectory()) walk(full);
      else if (!BINARY.has(extname(entry).toLowerCase())) found.push(...findSecrets(readFileSync(full, 'utf8'), relative(dir, full), known));
    }
  };
  walk(dir);
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = checkListings();
  for (const error of errors) console.error(error);
  if (errors.length > 0) process.exit(1);
}
