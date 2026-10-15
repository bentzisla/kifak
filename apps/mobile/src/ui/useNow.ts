import { useEffect, useState } from 'react';

/** `Date.now()` that re-renders every `everyMs`, for "updated 2 minutes ago" lines and the day boundary. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}
