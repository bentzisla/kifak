import type { Lesson } from '@app/content-schema';

/*
 * The learner's own voice over time (ADR 0016 §4, §7 answer 4). PURE: which exercise of a unit keeps its recording, and
 * which recordings the device keeps. The files themselves live on the device only (apps/mobile/src/data/voice).
 */

/** The exercise whose recording a unit keeps: its final `speak_respond`. */
export interface VoiceCapture {
  unitId: string;
  lessonId: string;
  /** Index in the authored `lesson.exercises` (`SessionExercise.authoredIndex`). */
  exerciseIndex: number;
}

function lastSpeakRespond(lesson: Lesson): number {
  for (let i = lesson.exercises.length - 1; i >= 0; i--) if (lesson.exercises[i]!.kind === 'speak_respond') return i;
  return -1;
}

/**
 * The unit's final `speak_respond`: the one in its story lesson (ADR 0013/0014, `l6`) where the unit has one, otherwise
 * the last `speak_respond` of its last lesson that has one. Undefined for a unit without any `speak_respond`.
 */
export function voiceCaptureOf(unit: { id: string; lessonsData: readonly Lesson[] }): VoiceCapture | undefined {
  const story = unit.lessonsData.find((l) => l.type === 'story');
  const ordered = story ? [story] : [...unit.lessonsData].reverse();
  for (const lesson of ordered) {
    const i = lastSpeakRespond(lesson);
    if (i >= 0) return { unitId: unit.id, lessonId: lesson.id, exerciseIndex: i };
  }
  return undefined;
}

/** A kept recording. `first` is the unit's first recording (never pruned), `latest` its most recent one. */
export interface VoiceRecording {
  unitId: string;
  slot: 'first' | 'latest';
  /** File name inside the store's recordings folder. */
  file: string;
  /** Size of the file in bytes. */
  bytes: number;
  /** ms epoch. */
  recordedAt: number;
}

/** At most this many files; only `latest` recordings are pruned, oldest first, so a unit's first recording always stays. */
export const VOICE_MAX_FILES = 50;

/**
 * Adds a new recording of `unitId`: the unit's `first` when it has none yet, otherwise its `latest` (replacing the
 * previous latest). Then, above `max` files, the oldest `latest` recordings of other units are dropped. Returns the new
 * list and the files to delete.
 */
export function addVoiceRecording(
  list: readonly VoiceRecording[],
  rec: Omit<VoiceRecording, 'slot'>,
  max: number = VOICE_MAX_FILES,
): { list: VoiceRecording[]; remove: string[] } {
  const hasFirst = list.some((r) => r.unitId === rec.unitId && r.slot === 'first');
  const added: VoiceRecording = { ...rec, slot: hasFirst ? 'latest' : 'first' };
  const remove: string[] = [];
  let next = list.filter((r) => {
    const replaced = added.slot === 'latest' && r.unitId === rec.unitId && r.slot === 'latest';
    if (replaced) remove.push(r.file);
    return !replaced;
  });
  next.push(added);
  const prunable = next.filter((r) => r.slot === 'latest' && r !== added).sort((a, b) => a.recordedAt - b.recordedAt);
  while (next.length > max && prunable.length > 0) {
    const drop = prunable.shift()!;
    remove.push(drop.file);
    next = next.filter((r) => r !== drop);
  }
  return { list: next, remove };
}

/** One unit's recordings: the first one, and the latest when there is a later one. */
export interface UnitVoice {
  unitId: string;
  first: VoiceRecording;
  latest?: VoiceRecording;
}

/**
 * The units with recordings, in course order (`unitOrder`, unit ids; units it does not list go last), and "early vs now":
 * the first recording of the earliest unit next to the newest recording of the latest unit, when they are two units.
 */
export function voiceOverview(
  list: readonly VoiceRecording[],
  unitOrder: readonly string[],
): { units: UnitVoice[]; earlyVsNow?: { early: VoiceRecording; now: VoiceRecording } } {
  const byUnit = new Map<string, UnitVoice>();
  for (const r of list) if (r.slot === 'first') byUnit.set(r.unitId, { unitId: r.unitId, first: r });
  for (const r of list) {
    const u = byUnit.get(r.unitId);
    if (r.slot === 'latest' && u) u.latest = r;
  }
  const rank = (id: string) => {
    const i = unitOrder.indexOf(id);
    return i < 0 ? unitOrder.length : i;
  };
  const units = [...byUnit.values()].sort((a, b) => rank(a.unitId) - rank(b.unitId) || a.first.recordedAt - b.first.recordedAt);
  if (units.length < 2) return { units };
  const last = units[units.length - 1]!;
  return { units, earlyVsNow: { early: units[0]!.first, now: last.latest ?? last.first } };
}
