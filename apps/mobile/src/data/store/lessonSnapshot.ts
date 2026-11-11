import { readSnapshot, type SessionSnapshot } from '@app/core';

import { getLesson } from '../content';
import { getRepo } from './helpers';

/*
 * The lesson in progress, kept on the device so a lesson the app lost (killed, a crash, a closed tab) can be resumed
 * (open item I36). One snapshot per store: the lesson the learner played last; starting to answer another lesson
 * replaces it. Device-only, never synced. Core decides what a usable snapshot is (`readSnapshot`).
 */
const SNAPSHOT_KEY = 'lesson_snapshot';

/** Writes run one after the other, so an older state never lands after a newer one. */
let writes: Promise<unknown> = Promise.resolve();
function queue(task: () => Promise<void>): Promise<void> {
  const run = writes.then(task, task);
  writes = run.catch((e) => console.warn('[lessonSnapshot] write failed', e));
  return run.catch(() => undefined);
}

export function saveLessonSnapshot(snapshot: SessionSnapshot): Promise<void> {
  const text = JSON.stringify(snapshot);
  return queue(() => getRepo().setKv(SNAPSHOT_KEY, text));
}

/** Drops the stored snapshot if it is `lessonId`'s (another lesson's, left earlier, stays on offer). */
export function clearLessonSnapshot(lessonId: string): Promise<void> {
  return queue(async () => {
    const r = getRepo();
    const raw = await r.getKv(SNAPSHOT_KEY);
    if (raw && storedLessonId(raw) === lessonId) await r.setKv(SNAPSHOT_KEY, '');
  });
}

function storedLessonId(raw: string): string | undefined {
  try {
    const parsed: unknown = JSON.parse(raw);
    const id = typeof parsed === 'object' && parsed !== null ? (parsed as { lessonId?: unknown }).lessonId : undefined;
    return typeof id === 'string' ? id : undefined;
  } catch {
    return undefined;
  }
}

/** The snapshot to offer now: still fresh, and of a lesson whose content has not changed since. Never rejects. */
export async function loadLessonSnapshot(now: Date): Promise<SessionSnapshot | undefined> {
  try {
    await writes;
    const raw = await getRepo().getKv(SNAPSHOT_KEY);
    if (!raw) return undefined;
    const lessonId = storedLessonId(raw);
    const lesson = lessonId ? getLesson(lessonId) : undefined;
    return lesson ? readSnapshot(JSON.parse(raw), { now, lesson }) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The snapshot the learner chose to resume ("להמשיך" on Today), handed to the lesson route that opens next. Taken once:
 * a reload of that route starts the lesson over (the snapshot itself is still stored, and Today offers it again).
 */
let chosen: SessionSnapshot | undefined;
export function chooseLessonSnapshot(snapshot: SessionSnapshot): void {
  chosen = snapshot;
}
export function takeChosenLessonSnapshot(lessonId: string): SessionSnapshot | undefined {
  const s = chosen;
  chosen = undefined;
  return s?.lessonId === lessonId ? s : undefined;
}
