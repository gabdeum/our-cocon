// Spec 077: reads and writes the language files by parsing them (never running them). Each file has
// one `export const x = { … }`; every leaf is an entry with a path ("menu.title", "months.0").
import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';

export type EntryKind = 'text' | 'code';

export interface Entry {
  path: string;
  kind: EntryKind;
  /** The words for `text`, the source for `code` ("(n: number) => …"). */
  value: string;
  /** The comment above it in the file, or above its group. */
  note: string | null;
  start: number;
  end: number;
}

const unwrap = (node: ts.Expression): ts.Expression =>
  ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node;

/** The object the file exports. */
function exported(source: ts.SourceFile): ts.ObjectLiteralExpression {
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement) || !statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const d of statement.declarationList.declarations) {
      const init = d.initializer && unwrap(d.initializer);
      if (init && ts.isObjectLiteralExpression(init)) return init;
    }
  }
  throw new Error(`${source.fileName} exports no object`);
}

function noteOf(node: ts.Node, text: string): string | null {
  const ranges = ts.getLeadingCommentRanges(text, node.getFullStart()) ?? [];
  const lines = ranges.map((r) =>
    text
      .slice(r.pos, r.end)
      .replace(/^\/\*\*?|\*\/$/g, '')
      .split('\n')
      .map((l) => l.replace(/^\s*(\/\/|\*)\s?/, '').trim())
      .join(' ')
      .trim(),
  );
  return lines.filter(Boolean).join(' ') || null;
}

const keyOf = (name: ts.PropertyName) => (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name) ? name.text : name.getText());

export function parse(text: string, fileName = 'file.ts'): Entry[] {
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const out: Entry[] = [];
  const visit = (node: ts.Expression, path: string, note: string | null) => {
    const value = unwrap(node);
    if (ts.isObjectLiteralExpression(value)) {
      for (const p of value.properties) {
        // Without its own comment, an entry shows its group's ("design/ui/TabBar.md").
        if (ts.isPropertyAssignment(p)) visit(p.initializer, path ? `${path}.${keyOf(p.name)}` : keyOf(p.name), noteOf(p, text) ?? note);
      }
    } else if (ts.isArrayLiteralExpression(value)) {
      value.elements.forEach((e, i) => visit(e, `${path}.${i}`, note));
    } else if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
      out.push({ path, kind: 'text', value: value.text, note, start: value.getStart(), end: value.getEnd() });
    } else if (!ts.isNumericLiteral(value) && !ts.isIdentifier(value)) {
      out.push({ path, kind: 'code', value: value.getText(), note, start: value.getStart(), end: value.getEnd() });
    }
  };
  visit(exported(source), '', null);
  return out;
}

/** "it’s" → 'it’s'; a straight apostrophe or a line break is escaped. */
export function literal(text: string): string {
  return `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
}

/** Syntax errors in a file's text, in plain words; empty when it parses. */
export function syntaxErrors(text: string, fileName = 'file.ts'): string[] {
  const out = ts.transpileModule(text, { fileName, reportDiagnostics: true, compilerOptions: { target: ts.ScriptTarget.ESNext } });
  return (out.diagnostics ?? []).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

/** How many parameters a code entry's function takes, or null when it isn't one. */
export function arity(code: string): number | null {
  const source = ts.createSourceFile('x.ts', `const x = ${code};`, ts.ScriptTarget.Latest, true);
  const init = (source.statements[0] as ts.VariableStatement | undefined)?.declarationList.declarations[0]?.initializer;
  return init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? init.parameters.length : null;
}

/**
 * Replaces one entry's value in the file. Only that value's characters change; refused (file left
 * as it was) when the result wouldn't parse, or a function would take other arguments.
 */
export function replaceEntry(file: string, path: string, value: string): { ok: true } | { ok: false; error: string } {
  const text = readFileSync(file, 'utf8');
  const entry = parse(text, file).find((e) => e.path === path);
  if (!entry) return { ok: false, error: `No “${path}” in this file.` };
  if (entry.kind === 'code') {
    const before = arity(entry.value);
    const after = arity(value);
    if (before !== null && after !== before) return { ok: false, error: `This must stay a function of ${before} argument${before === 1 ? '' : 's'}, like the English one.` };
  }
  const next = text.slice(0, entry.start) + (entry.kind === 'text' ? literal(value) : value) + text.slice(entry.end);
  const errors = syntaxErrors(next, file);
  if (errors.length) return { ok: false, error: errors[0] as string };
  writeFileSync(file, next);
  return { ok: true };
}
