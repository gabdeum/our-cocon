/**
 * Spec 091 FR-008: the MCP tool contract (docs/mcp-release.md).
 *
 *   pnpm --dir apps/mcp contract                       Write contract.json from the tools
 *   pnpm --dir apps/mcp contract --check [base.json]   Fail when contract.json is out of date, or
 *                                                      when the tools break main's contract (CI)
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { modules } from '../tools/index.js';
import { breakingChanges, buildContract, contractText, type Contract } from '../src/contract.js';

const file = resolve(import.meta.dirname, '../contract.json');
const contract = buildContract(modules);
const text = contractText(contract);
const [mode, base] = process.argv.slice(2);

if (mode !== '--check') {
  writeFileSync(file, text);
  process.exit(0);
}

const problems: string[] = [];
if (base) {
  // A pull request is compared with main's contract, so updating the snapshot can't hide a break.
  if (existsSync(base) && readFileSync(base, 'utf8').trim()) problems.push(...breakingChanges(JSON.parse(readFileSync(base, 'utf8')) as Contract, contract));
}
if (!existsSync(file) || readFileSync(file, 'utf8') !== text) {
  problems.push('apps/mcp/contract.json is out of date: run `pnpm --dir apps/mcp contract` and commit it (a new tool or field belongs in the same pull request).');
}
for (const problem of problems) console.error(problem);
process.exit(problems.length > 0 ? 1 : 0);
