import { useEffect, useState } from 'react';

/**
 * The time now, re-rendering every 30 s: "Eva is shopping" ends 10 minutes after the last tick
 * (spec 020), "Edited 2 h ago" moves on (spec 105). `fixed`: a test's clock.
 */
export function useClock(fixed?: number): number {
  const [now, setNow] = useState(() => fixed ?? Date.now());
  useEffect(() => {
    if (fixed !== undefined) return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [fixed]);
  return fixed ?? now;
}
