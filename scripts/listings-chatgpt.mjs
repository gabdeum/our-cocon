// Spec 094 FR-009: `pnpm listings:chatgpt` zips listings/chatgpt/ for the ChatGPT portal's upload:
// plugin.json, mcp.json and the icons plugin.json names, nothing else, after `listings:check` passes
// (so no secret goes in; with REVIEW_PASSWORD set, the review password is looked for too). The zip goes
// to a new temporary folder; the script prints its path.
import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkListings } from './listings-check.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = join(ROOT, 'listings/chatgpt');

/** Why the package can't be zipped yet, or null when it can. */
export function refusal(plugin) {
  const url = plugin.extensions?.['com.openai']?.review?.demo_recording_url;
  if (!url) return 'Set demo_recording_url in listings/chatgpt/plugin.json first.';
  if (!/^https:\/\/\S+$/.test(url)) return 'demo_recording_url in listings/chatgpt/plugin.json must be an https:// link reviewers can open.';
  if (!/^\d+\.\d+\.\d+$/.test(String(plugin.version))) return 'version in listings/chatgpt/plugin.json must look like 1.0.0.';
  return null;
}

/** What goes in the zip: the two manifests and each icon plugin.json points to ("./assets/…"). */
export function packageFiles(plugin) {
  const ui = plugin.extensions?.['com.openai']?.interface ?? {};
  const icons = ['logo', 'logoDark', 'composerIcon', 'composerIconDark'].map((key) => ui[key]).filter(Boolean);
  for (const icon of icons) if (!/^\.\/assets\/[\w.-]+$/.test(icon)) throw new Error(`${icon}: icons must be files in ./assets/.`);
  return ['plugin.json', 'mcp.json', ...new Set(icons.map((icon) => icon.slice(2)))];
}

/** Zips the package's files into `outDir` and returns the zip's path. */
export function zipPackage(outDir, plugin) {
  const files = packageFiles(plugin);
  for (const file of files) if (!lstatSync(join(PACKAGE, file)).isFile()) throw new Error(`listings/chatgpt/${file} must be a plain file, not a link.`);
  const zip = join(outDir, `our-cocon-chatgpt-${plugin.version}.zip`);
  execFileSync('zip', ['-q', '-X', zip, ...files], { cwd: PACKAGE });
  return zip;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = checkListings(ROOT);
  if (errors.length > 0) {
    for (const error of errors) console.error(error);
    console.error('Fix these first (pnpm listings:check).');
    process.exit(1);
  }
  const plugin = JSON.parse(readFileSync(join(PACKAGE, 'plugin.json'), 'utf8'));
  const refused = refusal(plugin);
  if (refused) {
    console.error(refused);
    process.exit(1);
  }
  console.log(zipPackage(mkdtempSync(join(tmpdir(), 'cocon-chatgpt-')), plugin));
}
