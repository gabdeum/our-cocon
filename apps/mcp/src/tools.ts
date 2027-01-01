import { z } from 'zod';
import type { CallToolResult, Tool as McpTool } from '@modelcontextprotocol/sdk/types.js';
import { QuantityError } from '@cocon/quantity';
import type { Db } from '@cocon/data';
import { isReadOnlyError, type AiPermission, type Tracker } from '@cocon/schemas';
import { errorDetails, type ErrorDetails } from './analytics.js';

/**
 * What a tool does to the family's data. Sets the MCP hints assistants show before running it.
 * What it may do lives in the database (the cocon_assistant role, and spec 024's per-person
 * permissions, checked on every assistant write): an assistant's token works on Supabase's API
 * directly too. callTool asks the same question first (`needs`), so the assistant gets a plain
 * refusal, and it's tracked.
 */
export type Access = 'read' | 'write' | 'delete';

/** One call, acting as the member who connected the assistant. */
export interface ToolContext {
  /** Supabase with the member's token: RLS decides what they see and change. */
  db: Db;
  userId: string;
  familyId: string;
  /** 'claude', 'chatgpt', 'gemini', or 'mcp' for any other assistant. */
  assistant: string;
  /** The web app, for links. */
  appUrl: string;
  tracker: Tracker;
  /** 'local', 'staging' or 'prod', for the call's log line (spec 091 FR-002). */
  env?: string;
  /** PostHog error tracking for an unexpected failure: its class and code only (spec 091 FR-003). */
  onError?: (details: ErrorDetails) => void;
  /** Where the call's log line goes (stdout unless a test captures it). */
  log?: (line: string) => void;
}

/** A failure the assistant can fix: its message is the one plain sentence it reads. */
export class ToolError extends Error {
  override readonly name = 'ToolError';
}

/** Spec 024 Warnings and errors: what each permission lets an assistant do, as a refusal says it. */
const permissionWords: Record<AiPermission, string> = {
  recipes_edit: 'create or edit recipes',
  groceries: 'change the grocery list',
  events: 'change the calendar',
  reminders: 'change reminders',
  lists: 'read or change lists',
  recipes_delete: 'delete recipes',
};

/** "This member hasn’t allowed AI to change the grocery list. They can change it in Menu › AI assistants." */
export const notAllowedSentence = (permission: AiPermission) =>
  `This member hasn’t allowed AI to ${permissionWords[permission]}. They can change it in Menu › AI assistants.`;

/** The database's refusal (migration ai_permissions_groceries): the permission's key, hinted `ai_not_allowed`. */
function refusedPermission(error: unknown): AiPermission | null {
  const e = error as { code?: unknown; hint?: unknown; message?: unknown } | null;
  if (e?.code !== '42501' || e.hint !== 'ai_not_allowed') return null;
  return typeof e.message === 'string' && e.message in permissionWords ? (e.message as AiPermission) : null;
}

/** Spec 095 Warnings and errors: the family's free period has ended (the database's `read_only` refusal). */
export const READ_ONLY_SENTENCE = "Your Cocon's free period has ended. Subscribe in the Our Cocon iPhone app to keep adding things.";

/** Specs 112, 115: a followed list is its maker's. */
export const LIST_FOLLOWED =
  'The family follows this list: its name and what’s in it change only when its maker changes them. Use another list, or ask the member to tap “Make it ours” in its List settings first. You can still mark a followed movie list’s titles watched.';

/** What the database refuses about a list, as the assistant can act on it (spec 112, build plan NC-25). */
const listRefusals: Record<string, string> = {
  list_followed: LIST_FOLLOWED,
  recipe_followed: 'This recipe comes with another family’s list this one follows. The member saves it first, with “Save” on its page in the app, then it can be changed.',
  blocked_words: 'This list is public and that name isn’t allowed. Ask the member for other words.',
};
const listRefusal = (error: unknown): string | null => listRefusals[String((error as { message?: unknown } | null)?.message)] ?? null;

export interface Tool {
  name: string;
  title: string;
  description: string;
  access: Access;
  /** The member's permission it needs (spec 024 FR-002); none for reads. */
  needs?: AiPermission;
  /** It reads something outside Our Cocon (a shop page, a picture, the film database), or changes a list, which people outside the family may see (its link, or public). */
  openWorld?: boolean;
  input: z.ZodType<Record<string, unknown>>;
  run(input: Record<string, unknown>, ctx: ToolContext): Promise<unknown>;
}

/** A module's tool (apps/mcp/tools/<module>). Names read `<verb>_<thing>`: search_recipes, list_events. */
export function defineTool<S extends z.ZodObject>(tool: {
  name: string;
  title: string;
  description: string;
  access: Access;
  needs?: AiPermission;
  openWorld?: boolean;
  input: S;
  run(input: z.output<S>, ctx: ToolContext): Promise<unknown>;
}): Tool {
  return tool as unknown as Tool;
}

/** A module plugged into the server: its tools and what assistants should know about it. */
export interface Module {
  name: string;
  /** One paragraph for the server's instructions. */
  instructions: string;
  tools: readonly Tool[];
}

/** tools/list: each tool's input as JSON Schema, and hints from its access and openWorld. */
export function listing(tools: readonly Tool[]): McpTool[] {
  return tools.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input, { io: 'input', unrepresentable: 'any' }) as McpTool['inputSchema'],
    annotations: {
      title: tool.title,
      readOnlyHint: tool.access === 'read',
      destructiveHint: tool.access === 'delete',
      idempotentHint: tool.access === 'read',
      openWorldHint: tool.openWorld ?? false,
    },
  }));
}

function fieldName(path: readonly PropertyKey[]): string {
  return path.map((part) => (typeof part === 'number' ? `#${part + 1}` : String(part))).join(' › ');
}

/** One plain sentence for the first thing wrong with the input, saying where. */
export function inputSentence(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Something in the input is wrong. Check it and try again.';
  const where = fieldName(issue.path);
  if (issue.code === 'invalid_type' && issue.input === undefined) return where ? `${where} is missing. Add it and try again.` : 'The input is missing.';
  if (issue.code === 'unrecognized_keys') return `Remove ${issue.keys.join(', ')}${where ? ` from ${where}` : ''}: it isn't something Our Cocon stores.`;
  const message = issue.message.replace(/\.$/, '');
  return where ? `${where}: ${message}.` : `${message}.`;
}

/** What the assistant reads when a call fails. Never internals: only what it can act on. */
export function errorSentence(error: unknown): string {
  if (error instanceof ToolError) return error.message;
  if (error instanceof z.ZodError) return inputSentence(error);
  if (error instanceof QuantityError) return `${error.message.replace(/\.$/, '')}. Check the amounts and units and try again.`;
  const refused = refusedPermission(error);
  if (refused) return notAllowedSentence(refused);
  if (isReadOnlyError(error)) return READ_ONLY_SENTENCE;
  const list = listRefusal(error);
  if (list) return list;
  return "Something went wrong on Our Cocon's side. Try again in a moment.";
}

/** One tool call, as its log line says it (spec 091 FR-002). Ids and codes only: never input, results or messages. */
export interface CallLog {
  env: string;
  user: string;
  family: string | null;
  assistant: string;
  tool: string;
  duration_ms: number;
  ok: boolean;
  code?: string;
}

/** One JSON line on stdout per tool call, which `docker logs` keeps. */
export function logCall(entry: CallLog, write: (line: string) => void = (line) => console.log(line)): void {
  write(JSON.stringify({ time: new Date().toISOString(), ...entry }));
}

/** A failure the assistant reads as its own to fix, or a refusal: not one to track as an error. */
function expected(error: unknown): boolean {
  return error instanceof ToolError || error instanceof z.ZodError || error instanceof QuantityError || refusedPermission(error) !== null || isReadOnlyError(error) || listRefusal(error) !== null;
}

/** tools/call: validate, run, answer with JSON, and record that it was called (never its input). */
export async function callTool(tool: Tool, args: unknown, ctx: ToolContext): Promise<CallToolResult> {
  const started = performance.now();
  let failure: ErrorDetails | null = null;
  try {
    const parsed = tool.input.safeParse(args ?? {});
    if (!parsed.success) throw parsed.error;
    if (tool.needs) {
      const allowed = await ctx.db.rpc('ai_allowed', { permission: tool.needs });
      if (allowed.error) throw allowed.error;
      if (!allowed.data) throw new ToolError(notAllowedSentence(tool.needs));
    }
    const result = await tool.run(parsed.data, ctx);
    return {
      content: [{ type: 'text', text: JSON.stringify(result) }],
      structuredContent: result as Record<string, unknown>,
    };
  } catch (error) {
    // Codes only: a database error's details can quote the row, and so the family's recipe text.
    failure = errorDetails(tool.name, error);
    if (!expected(error)) ctx.onError?.(failure);
    // Spec 095 FR-006: an assistant refused because the free period ended, counted as a paywall shown.
    if (isReadOnlyError(error)) ctx.tracker.track('paywall_viewed', { source: 'assistant' });
    return { content: [{ type: 'text', text: errorSentence(error) }], isError: true };
  } finally {
    const duration_ms = Math.round(performance.now() - started);
    const ok = failure === null;
    ctx.tracker.track('mcp_tool_called', { tool: tool.name, assistant: ctx.assistant, ok, duration_ms });
    logCall({
      env: ctx.env ?? 'local',
      user: ctx.userId,
      family: ctx.familyId,
      assistant: ctx.assistant,
      tool: tool.name,
      duration_ms,
      ok,
      ...(failure ? { code: failure.code ?? failure.name } : {}),
    }, ctx.log);
  }
}
