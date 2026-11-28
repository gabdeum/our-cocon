// Spec 077: which files hold words, in which language, and the theme each group of strings is in.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { THEMES } from './themes';

export const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const languages = ['en', 'fr', 'es'] as const;
export type Lang = (typeof languages)[number];

/** A set of files with the same keys, one per language. `theme` is for files that are one theme. */
export interface Source {
  id: string;
  label: string;
  files: Record<Lang, string>;
  theme?: string;
}

const each = (pattern: (lang: Lang) => string) => Object.fromEntries(languages.map((l) => [l, pattern(l)])) as Record<Lang, string>;

export const sources: Source[] = [
  { id: 'app', label: 'App screens', files: each((l) => `apps/app/strings/${l}.ts`) },
  { id: 'calendar', label: 'Calendar words', files: each((l) => `packages/calendar/words.${l}.ts`), theme: 'Dates & units' },
  { id: 'amounts', label: 'Amounts', files: each((l) => `packages/quantity/display.${l}.ts`), theme: 'Dates & units' },
  { id: 'reminders', label: 'Reminder notifications', files: each((l) => `packages/reminders/words.${l}.ts`), theme: 'Notifications' },
];


export function themeOf(source: Source, path: string): string | null {
  if (source.theme) return source.theme;
  const top = path.split('.')[0] ?? '';
  return Object.entries(THEMES).find(([, keys]) => keys.includes(top))?.[0] ?? null;
}

/** Type errors in one file, with the app's settings (FR-005). Empty when it checks. */
export function typeErrors(file: string): string[] {
  const configPath = ts.findConfigFile(dirname(file), ts.sys.fileExists);
  const config = configPath ? ts.parseJsonConfigFileContent(ts.readConfigFile(configPath, ts.sys.readFile).config, ts.sys, dirname(configPath)) : null;
  const program = ts.createProgram([file], { ...(config?.options ?? {}), noEmit: true, skipLibCheck: true });
  const source = program.getSourceFile(file);
  return [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)].map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' '));
}
