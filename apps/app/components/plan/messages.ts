import type { RestoreResult } from '../../lib/store';
import { strings } from '../../strings';

const p = strings.paywall;

/** A toast's text and tone. */
export type Message = { text: string; tone?: 'warn' };

/** What Restore purchases says, on the paywall and in Settings › Plan. */
export function restoreMessage(result: RestoreResult): Message {
  if (result === 'found') return { text: p.restored };
  return { text: result === 'otherAccount' ? p.otherAccount : p.nothingToRestore, tone: 'warn' };
}
