import { ExerciseKindSchema, type CourseBundle } from '@app/content-schema';

import {
  SUPPORTED_PACK_VERSION,
  SUPPORTED_SCHEMA_VERSION,
  type CorePack,
  type CourseUnit,
  type LexiconPack,
  type LoadedPacks,
} from './types';

/*
 * Pure assembly of the course the app runs on: the bundled `CourseBundle` plus the downloaded content packs.
 * No Expo / React Native imports, so it is unit-tested with vitest.
 */

export interface IgnoredPack {
  /** `core`, `lexicon` or `unit:<id>` (`packs` for all of them). */
  pack: string;
  reason: string;
}

export interface AssembleReport {
  bundle: CourseBundle;
  /** Packs that were not used, and why. */
  ignored: IgnoredPack[];
  /** What replaced the bundled content. */
  used: { core: boolean; lexicon: boolean; units: string[] };
}

const isRecord = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** `undefined` when the pack's `packVersion` is usable, otherwise the reason it is not. */
function versionProblem(pack: Record<string, unknown>): string | undefined {
  const v = pack.packVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return 'it has no valid packVersion';
  if (v > SUPPORTED_PACK_VERSION) return `its packVersion ${v} is newer than this app understands (${SUPPORTED_PACK_VERSION})`;
  return undefined;
}

function coreProblem(pack: unknown): string | undefined {
  if (!isRecord(pack)) return 'it is not an object';
  return (
    versionProblem(pack) ??
    (!isRecord(pack.course) || !Array.isArray(pack.course.sections)
      ? 'it has no course with sections'
      : !Array.isArray(pack.characters)
        ? 'it has no characters list'
        : typeof pack.version !== 'string'
          ? 'it has no version'
          : undefined)
  );
}

function lexiconProblem(pack: unknown): string | undefined {
  if (!isRecord(pack)) return 'it is not an object';
  return versionProblem(pack) ?? (isRecord(pack.lexicon) ? undefined : 'it has no lexicon object');
}

function unitProblem(pack: unknown): string | undefined {
  if (!isRecord(pack)) return 'it is not an object';
  const problem = versionProblem(pack);
  if (problem) return problem;
  const unit = pack.unit;
  if (!isRecord(unit) || typeof unit.id !== 'string' || unit.id === '') return 'it has no unit with an id';
  if (!Array.isArray(unit.lessonsData)) return 'its unit has no lessonsData';
  // Packs built by a newer app can use exercise kinds this app has no player for: the whole unit is left out and the
  // bundled one is used (a half-playable unit is worse than the older one).
  // Extension lessons (ADR 0035 §3) are played from the unit too, so they are held to the same rule.
  const extras = Array.isArray(unit.extrasData) ? (unit.extrasData as unknown[]) : [];
  for (const lesson of [...(unit.lessonsData as unknown[]), ...extras]) {
    const exercises = isRecord(lesson) ? lesson.exercises : undefined;
    if (!Array.isArray(exercises)) continue;
    for (const ex of exercises as unknown[]) {
      const kind = isRecord(ex) ? ex.kind : undefined;
      if (!ExerciseKindSchema.safeParse(kind).success) return `it has an exercise kind this app does not know (${String(kind)})`;
    }
  }
  return undefined;
}

/** Course order: the unit ids of `course.sections`, each once. */
function courseOrder(course: CourseBundle['course']): string[] {
  const seen = new Set<string>();
  for (const section of course.sections) for (const cu of section.units) seen.add(cu.id);
  return [...seen];
}

/**
 * The downloaded lexicon, plus every bundled item it does not have. A downloaded lexicon can be OLDER than the
 * bundle (the app was updated before the server was, or the device has been offline since): lessons that came with
 * the app would then point at items the downloaded lexicon never had, and the player would show "missing item".
 * Where both have an item the downloaded one wins, as before.
 */
function withBundledItems(downloaded: CourseBundle['lexicon'], bundled: CourseBundle['lexicon']): CourseBundle['lexicon'] {
  for (const id in bundled) if (!(id in downloaded)) return { ...bundled, ...downloaded };
  return downloaded;
}

/**
 * The bundled course with the downloaded packs on top:
 *  - a valid core replaces `course`, `characters` and `version`;
 *  - a valid lexicon replaces the lexicon, except that bundled items it lacks are kept (`withBundledItems`);
 *  - each valid unit pack replaces the unit with that id or adds it;
 *  - units come out in course order (`course.sections` of the resulting course); units the course does not list
 *    follow in the order they were found.
 * A pack that is not usable (a `packVersion` newer than `SUPPORTED_PACK_VERSION`, a wrong shape, a unit with an exercise kind this app does not know), or all packs when
 * `packs.schemaVersion` is newer than `SUPPORTED_SCHEMA_VERSION`, is left out and named in `ignored`.
 * Nothing is mutated; with no usable pack the result is `bundled` itself.
 */
export function assembleCourseWithReport(bundled: CourseBundle, packs: LoadedPacks): AssembleReport {
  const ignored: IgnoredPack[] = [];
  const used: AssembleReport['used'] = { core: false, lexicon: false, units: [] };
  const unchanged = (): AssembleReport => ({ bundle: bundled, ignored, used });

  if (packs.schemaVersion !== undefined && packs.schemaVersion > SUPPORTED_SCHEMA_VERSION) {
    ignored.push({
      pack: 'packs',
      reason: `schemaVersion ${packs.schemaVersion} is newer than this app understands (${SUPPORTED_SCHEMA_VERSION})`,
    });
    return unchanged();
  }

  let core: CorePack | undefined;
  if (packs.core !== undefined) {
    const problem = coreProblem(packs.core);
    if (problem) ignored.push({ pack: 'core', reason: problem });
    else core = packs.core;
  }
  let lexicon: LexiconPack | undefined;
  if (packs.lexicon !== undefined) {
    const problem = lexiconProblem(packs.lexicon);
    if (problem) ignored.push({ pack: 'lexicon', reason: problem });
    else lexicon = packs.lexicon;
  }
  const downloaded = new Map<string, CourseUnit>();
  for (const pack of packs.units) {
    const problem = unitProblem(pack);
    if (problem) {
      const id = isRecord(pack) && isRecord(pack.unit) && typeof pack.unit.id === 'string' ? pack.unit.id : '?';
      ignored.push({ pack: `unit:${id}`, reason: problem });
    } else {
      downloaded.set(pack.unit.id, pack.unit);
    }
  }

  if (!core && !lexicon && downloaded.size === 0) return unchanged();

  const course = core ? core.course : bundled.course;
  const byId = new Map<string, CourseUnit>();
  for (const unit of bundled.units) byId.set(unit.id, unit);
  for (const [id, unit] of downloaded) byId.set(id, unit);

  const units: CourseUnit[] = [];
  const placed = new Set<string>();
  for (const id of courseOrder(course)) {
    const unit = byId.get(id);
    if (unit) {
      units.push(unit);
      placed.add(id);
    }
  }
  for (const [id, unit] of byId) if (!placed.has(id)) units.push(unit);

  const goals = core && Array.isArray(core.speakingGoals) ? core.speakingGoals : bundled.speakingGoals;
  used.core = core !== undefined;
  used.lexicon = lexicon !== undefined;
  used.units = [...downloaded.keys()];
  return {
    bundle: {
      version: core ? core.version : bundled.version,
      course,
      characters: core ? core.characters : bundled.characters,
      lexicon: lexicon ? withBundledItems(lexicon.lexicon, bundled.lexicon) : bundled.lexicon,
      units,
      // ADR 0027 §2: the level word list comes only with the app's own build; packs do not carry it.
      ...(bundled.levelVocab ? { levelVocab: bundled.levelVocab } : {}),
      // ADR 0036 §2: the goals of a downloaded core (so a unit that arrives as a pack brings its goal), else the bundled ones.
      ...(goals ? { speakingGoals: goals } : {}),
    },
    ignored,
    used,
  };
}

/** `assembleCourseWithReport(...).bundle`. */
export function assembleCourse(bundled: CourseBundle, packs: LoadedPacks): CourseBundle {
  return assembleCourseWithReport(bundled, packs).bundle;
}
