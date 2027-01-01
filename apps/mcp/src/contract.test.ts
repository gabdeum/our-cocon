import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { modules } from '../tools/index.js';
import { breakingChanges, buildContract, contractText, type Contract } from './contract.js';

const current = buildContract(modules);
/** A changed copy of the contract, as a pull request would make it. */
const edit = (change: (tools: Contract) => void): Contract => {
  const copy = JSON.parse(JSON.stringify(current)) as Contract;
  change(copy);
  return copy;
};
type Props = Record<string, Record<string, unknown>>;
function schemaOf(tools: Contract, name: string): { properties: Props; required?: string[] } {
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`no ${name}`);
  return tool.inputSchema as { properties: Props; required?: string[] };
}
function prop(props: Props, key: string): Record<string, unknown> {
  const value = props[key];
  if (!value) throw new Error(`no ${key}`);
  return value;
}

describe('the tool contract (spec 091 FR-008)', () => {
  it('is committed and up to date', () => {
    expect(readFileSync(resolve(import.meta.dirname, '../contract.json'), 'utf8')).toBe(contractText(current));
  });

  it('lists every tool once, sorted by name, with its title and hints', () => {
    const names = current.map((t) => t.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
    expect(current.find((t) => t.name === 'search_recipes')).toMatchObject({ title: expect.any(String), annotations: { readOnlyHint: true } });
  });

  it('marks as open world exactly the tools that read outside pages or change a list, which others can see', () => {
    // ChatGPT's review refuses a tool whose hint says otherwise.
    expect(current.filter((t) => t.annotations?.openWorldHint).map((t) => t.name)).toEqual([
      'add_gifts',
      'add_recipes_to_list',
      'add_titles',
      'create_list',
      'create_recipe',
      'mark_watched',
      'remove_gift',
      'remove_recipes_from_list',
      'remove_title',
      'tag_gifts',
      'update_gift',
      'update_list',
      'update_recipe',
    ]);
    expect(current.every((t) => typeof t.annotations?.openWorldHint === 'boolean')).toBe(true);
  });

  it('User Story 4: renaming search_recipes’ query fails, naming the tool and field', () => {
    const renamed = edit((tools) => {
      const schema = schemaOf(tools, 'search_recipes');
      schema.properties.words = prop(schema.properties, 'query');
      delete schema.properties.query;
    });
    expect(breakingChanges(current, renamed)).toEqual([
      'Breaking MCP change: search_recipes.query removed. Add a new optional field instead, or follow docs/mcp-release.md.',
    ]);
  });

  it('fails on a removed tool, a new required field, and a narrowed type or enum', () => {
    const changed = edit((tools) => {
      tools.splice(tools.findIndex((t) => t.name === 'get_day'), 1);
      const search = schemaOf(tools, 'search_recipes');
      prop(search.properties, 'time').enum = ['under_30', '30_60'];
      prop(search.properties, 'query').type = 'integer';
      search.properties.kind = { type: 'string' };
      search.required = ['kind'];
    });
    expect(breakingChanges(current, changed)).toEqual([
      'Breaking MCP change: get_day removed. Add a new optional field instead, or follow docs/mcp-release.md.',
      'Breaking MCP change: search_recipes.query no longer accepts string. Add a new optional field instead, or follow docs/mcp-release.md.',
      'Breaking MCP change: search_recipes.time no longer accepts "over_60". Add a new optional field instead, or follow docs/mcp-release.md.',
      'Breaking MCP change: search_recipes.kind is now required. Add a new optional field instead, or follow docs/mcp-release.md.',
    ]);
  });

  it('looks inside arrays', () => {
    const changed = edit((tools) => {
      prop(schemaOf(tools, 'search_recipes').properties, 'months').items = { type: 'string' };
    });
    expect(breakingChanges(current, changed)).toEqual([
      'Breaking MCP change: search_recipes.months[] no longer accepts integer. Add a new optional field instead, or follow docs/mcp-release.md.',
    ]);
  });

  it('lets additive changes through: a new tool, a new optional field, a wider enum, new wording', () => {
    const changed = edit((tools) => {
      tools.push({ name: 'list_documents', title: 'Documents', description: 'Documents.', inputSchema: { type: 'object', properties: {} } });
      const search = schemaOf(tools, 'search_recipes');
      search.properties.kind = { type: 'string' };
      prop(search.properties, 'time').enum = ['under_30', '30_60', 'over_60', 'over_120'];
      const first = tools[0];
      if (first) first.description = 'Clearer words.';
    });
    expect(breakingChanges(current, changed)).toEqual([]);
  });
});
