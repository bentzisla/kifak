import { z } from "zod";
import { Character, Course, DeepChapter, Lesson, LexiconItem, Unit } from "./schema";

// `deepChapters` (ADR 0026): the unit's deep.yaml; absent when it has none. Older apps ignore it.
export const CourseUnitBundle = Unit.extend({ lessonsData: z.array(Lesson), deepChapters: z.array(DeepChapter).optional() });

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
});
export type CourseBundle = z.infer<typeof CourseBundle>;

/** Lesson ids ("u01.l1", ...) in course order (section order, then unit order, then unit.lessons order). */
export function lessonOrder(bundle: CourseBundle): string[] {
  const byId = new Map(bundle.units.map((u) => [u.id, u]));
  return bundle.course.sections
    .flatMap((s) => s.units)
    .flatMap((cu) => byId.get(cu.id)?.lessonsData.map((l) => l.id) ?? []);
}

/** Shapes of the YAML files that wrap a list. */
export const CharactersFile = z.strictObject({ characters: z.array(Character) });
export const LexiconFile = z.strictObject({ items: z.array(LexiconItem) });
export const DeepFile = z.strictObject({ chapters: z.array(DeepChapter) });
