/*
 * The lesson player tells the report feature what exercise is on screen without the root importing lesson code: the
 * player registers a function that answers "what is on screen now" while it is mounted, and a screen report made
 * inside a lesson asks it (ADR 0011 §3). One player is mounted at a time; a newer registration replaces the older.
 */
import type { ExerciseFacts } from './build';

type Provider = () => ExerciseFacts | null;

let provider: Provider | null = null;

/** Returns the function that removes this registration (only if it is still the current one). */
export function registerLessonContext(next: Provider): () => void {
  provider = next;
  return () => {
    if (provider === next) provider = null;
  };
}

/** What the player shows now, or null outside a lesson (or when it cannot say). Never throws. */
export function currentLessonContext(): ExerciseFacts | null {
  try {
    return provider?.() ?? null;
  } catch {
    return null;
  }
}
