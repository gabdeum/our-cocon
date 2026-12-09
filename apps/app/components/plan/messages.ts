import type { ToastRequest } from '@cocon/ui';
import type { RestoreResult } from '../../lib/store';
import { strings } from '../../strings';

const p = strings.paywall;

/** What Restore purchases says, on the paywall and in Settings › Plan. */
export function restoreMessage(result: RestoreResult): ToastRequest {
  if (result === 'found') return { text: p.restored };
  return { text: result === 'otherAccount' ? p.otherAccount : p.nothingToRestore, tone: 'warn' };
}
