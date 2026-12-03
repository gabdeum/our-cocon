import type { Tool as McpTool } from '@modelcontextprotocol/sdk/types.js';
import { listing, type Module } from './tools.js';

/**
 * Spec 091 FR-008: the tools as assistants see them, sorted by name. Saved in apps/mcp/contract.json;
 * CI compares a pull request's with main's, so nothing assistants rely on disappears by accident.
 */
export type ContractTool = Pick<McpTool, 'name' | 'title' | 'description' | 'inputSchema' | 'annotations'>;
export type Contract = ContractTool[];

export function buildContract(list: readonly Module[]): Contract {
  return listing(list.flatMap((m) => m.tools))
    .map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The file as written: two-space JSON and a final newline. */
export const contractText = (contract: Contract) => `${JSON.stringify(contract, null, 2)}\n`;

const ADVICE = 'Add a new optional field instead, or follow docs/mcp-release.md.';
const breaking = (what: string) => `Breaking MCP change: ${what}. ${ADVICE}`;

type Schema = Record<string, unknown>;
const asSchema = (value: unknown): Schema => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Schema) : {});
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []);
const variantsOf = (s: Schema): Schema[] | null => {
  const list = s.anyOf ?? s.oneOf;
  return Array.isArray(list) ? list.map(asSchema) : null;
};

/** The JSON types a schema accepts; null when it doesn't say (so it accepts any). */
function typesOf(s: Schema): Set<string> | null {
  const variants = variantsOf(s);
  if (variants) {
    const all = new Set<string>();
    for (const v of variants) {
      const t = typesOf(v);
      if (!t) return null;
      t.forEach((x) => all.add(x));
    }
    return all;
  }
  if (typeof s.type === 'string') return new Set([s.type === 'integer' ? 'integer' : s.type]);
  if (Array.isArray(s.type)) return new Set(strings(s.type));
  if ('const' in s) return new Set([s.const === null ? 'null' : typeof s.const]);
  return null;
}

/** The values a schema allows when it lists them (enum or const); null when it doesn't. */
function valuesOf(s: Schema): unknown[] | null {
  if (Array.isArray(s.enum)) return s.enum;
  if ('const' in s) return [s.const];
  return null;
}

/** A union member's key: the value of its discriminator (a property with a const), if any. */
function discriminator(s: Schema): string | null {
  for (const [key, prop] of Object.entries(asSchema(s.properties))) {
    const p = asSchema(prop);
    if ('const' in p) return `${key}=${JSON.stringify(p.const)}`;
  }
  return null;
}

/** What a schema change takes away from callers, at `path` (`tool.field.sub`). */
function compareSchema(path: string, base: Schema, next: Schema, out: string[]): void {
  const baseTypes = typesOf(base);
  const nextTypes = typesOf(next);
  if (baseTypes && nextTypes) {
    // An integer field may become a number (wider), not the other way round.
    const accepts = (t: string) => nextTypes.has(t) || (t === 'integer' && nextTypes.has('number'));
    const lost = [...baseTypes].filter((t) => !accepts(t));
    if (lost.length > 0) out.push(breaking(`${path} no longer accepts ${lost.join(' or ')}`));
  }

  const baseValues = valuesOf(base);
  const nextValues = valuesOf(next);
  if (baseValues && nextValues) {
    const kept = new Set(nextValues.map((v) => JSON.stringify(v)));
    const lost = baseValues.filter((v) => !kept.has(JSON.stringify(v)));
    if (lost.length > 0) out.push(breaking(`${path} no longer accepts ${lost.map((v) => JSON.stringify(v)).join(', ')}`));
  } else if (!baseValues && nextValues) {
    out.push(breaking(`${path} now accepts only ${nextValues.map((v) => JSON.stringify(v)).join(', ')}`));
  }

  const baseProps = asSchema(base.properties);
  const nextProps = asSchema(next.properties);
  const baseRequired = new Set(strings(base.required));
  const nextRequired = strings(next.required);
  for (const key of Object.keys(baseProps)) {
    if (!(key in nextProps)) out.push(breaking(`${path}.${key} removed`));
    else compareSchema(`${path}.${key}`, asSchema(baseProps[key]), asSchema(nextProps[key]), out);
  }
  for (const key of nextRequired) if (!baseRequired.has(key)) out.push(breaking(`${path}.${key} is now required`));

  if (base.items !== undefined && next.items !== undefined) compareSchema(`${path}[]`, asSchema(base.items), asSchema(next.items), out);

  // Unions (a discriminated one, say): each old variant must still be there and accept as much.
  const baseVariants = variantsOf(base);
  const nextVariants = variantsOf(next);
  if (baseVariants && nextVariants) {
    baseVariants.forEach((variant, i) => {
      const key = discriminator(variant);
      const match = key ? nextVariants.find((v) => discriminator(v) === key) : baseVariants.length === nextVariants.length ? nextVariants[i] : undefined;
      if (match) compareSchema(path, variant, match, out);
      else if (key) out.push(breaking(`${path} no longer accepts ${key}`));
      else if (nextVariants.length < baseVariants.length) out.push(breaking(`${path} accepts fewer kinds of value`));
    });
  }
}

/** Each change in `next` that could break an assistant built against `base`, as CI says it. */
export function breakingChanges(base: Contract, next: Contract): string[] {
  const out: string[] = [];
  const byName = new Map(next.map((t) => [t.name, t]));
  for (const tool of base) {
    const now = byName.get(tool.name);
    if (!now) out.push(breaking(`${tool.name} removed`));
    else compareSchema(tool.name, asSchema(tool.inputSchema), asSchema(now.inputSchema), out);
  }
  return [...new Set(out)];
}
