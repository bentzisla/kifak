import { z } from "zod";
import { Character, Course, DeepChapter, Lesson, LexiconItem, SpeakingGoal, Unit } from "./schema";

// `deepChapters` (ADR 0026): the unit's deep.yaml; absent when it has none. Older apps ignore it.
// `extrasData` (ADR 0035 §3): the unit's extension lessons (`extras`), in that order; absent when it has none. They are
// kept apart from `lessonsData`, which is the path (`lessonOrder`), so an older app never sees them.
export const CourseUnitBundle = Unit.extend({
  lessonsData: z.array(Lesson),
  extrasData: z.array(Lesson).optional(),
  deepChapters: z.array(DeepChapter).optional(),
});

/**
 * ADR 0027 §2: the level word list (`content/reference/level-vocab.yaml`) as the app proves a learner against it: each
 * word's level and the lexicon items that teach it (empty while it waits for a catch-up lesson or a later unit), and the
 * levels whose list is complete (`verifiable`). Only in the bundled course; content packs do not carry it.
 */
export const LevelVocab = z.strictObject({
  verifiable: z.array(z.string()),
  words: z.array(z.strictObject({ level: z.string(), items: z.array(z.string()) })),
});
export type LevelVocab = z.infer<typeof LevelVocab>;

export const CourseBundle = z.strictObject({
  version: z.string(),
  course: Course,
  characters: z.array(Character),
  lexicon: z.record(z.string(), LexiconItem),
  units: z.array(CourseUnitBundle), // only units that have content on disk
  levelVocab: LevelVocab.optional(),
  /** ADR 0036 §2: `content/reference/speaking-goals.yaml`, in path order. The core pack carries it too; older apps ignore it. */
  speakingGoals: z.array(SpeakingGoal).optional(),
});
export type CourseBundle = z.infer<typeof CourseBundle>;

/** Lesson ids ("u01.l1", ...) in course order (section order, then unit order, then unit.lessons order). */
export function lessonOrder(bundle: CourseBundle): string[] {
  const byId = new Map(bundle.units.map((u) => [u.id, u]));
  return bundle.course.sections
    .flatMap((s) => s.units)
    .flatMap((cu) => byId.get(cu.id)?.lessonsData.map((l) => l.id) ?? []);
}

/**
 * Extension lesson ids (ADR 0035 §3, a unit's `extras`) in course order: section order, then unit order, then the order of
 * `extras`. They are not on the path (`lessonOrder`), and neither are the items they introduce.
 */
export function extraLessonOrder(bundle: CourseBundle): string[] {
  const byId = new Map(bundle.units.map((u) => [u.id, u]));
  return bundle.course.sections
    .flatMap((s) => s.units)
    .flatMap((cu) => byId.get(cu.id)?.extrasData?.map((l) => l.id) ?? []);
}

/** Shapes of the YAML files that wrap a list. */
export const CharactersFile = z.strictObject({ characters: z.array(Character) });
export const LexiconFile = z.strictObject({ items: z.array(LexiconItem) });
export const DeepFile = z.strictObject({ chapters: z.array(DeepChapter) });
export const SpeakingGoalsFile = z.strictObject({ goals: z.array(SpeakingGoal) });
