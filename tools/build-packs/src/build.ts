import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { CharactersFile, Course, CourseBundle, DeepFile, Lesson, LexiconFile, SpeakingGoalsFile, Unit } from "@app/content-schema";

/**
 * The `msa` forms of `content/lint/msa-blocklist.yaml` (`replacements[].msa`), for the app's `msa` mistake type
 * (ADR 0018 §2). The regex `patterns` stay validator-only. Empty when the file is missing.
 */
export function readMsaForms(contentDir: string): string[] {
  const file = join(contentDir, "lint", "msa-blocklist.yaml");
  if (!existsSync(file)) return [];
  const raw = parse(readFileSync(file, "utf-8")) as { replacements?: { msa?: unknown }[] } | null;
  const forms = (raw?.replacements ?? []).map((r) => r?.msa).filter((m): m is string => typeof m === "string" && m.trim() !== "");
  return [...new Set(forms)];
}

/**
 * ADR 0027 §2: `content/reference/level-vocab.yaml` reduced to what the app proves a learner against: each core word's
 * level and items (none for a `catchUp` or `plan` word), and the `verifiable` levels. An extension word (`extra: true`)
 * is left out: a level is proven on its core words only (ADR 0035 §4). Undefined when the file is missing. The validator
 * checks the file; this only copies it.
 */
export function readLevelVocab(contentDir: string): CourseBundle["levelVocab"] {
  const file = join(contentDir, "reference", "level-vocab.yaml");
  if (!existsSync(file)) return undefined;
  const raw = parse(readFileSync(file, "utf-8")) as { verifiable?: unknown; words?: { level?: unknown; items?: unknown; extra?: unknown }[] } | null;
  const verifiable = Array.isArray(raw?.verifiable) ? raw.verifiable.filter((l): l is string => typeof l === "string") : [];
  const words = (raw?.words ?? [])
    .filter((w) => typeof w?.level === "string" && w.extra !== true)
    .map((w) => ({ level: w.level as string, items: Array.isArray(w.items) ? w.items.filter((i): i is string => typeof i === "string") : [] }));
  return { verifiable, words };
}

/** ADR 0036 §2: the speaking goals (`content/reference/speaking-goals.yaml`), or undefined when the file is missing. */
export function readSpeakingGoals(contentDir: string): CourseBundle["speakingGoals"] {
  const file = join(contentDir, "reference", "speaking-goals.yaml");
  return existsSync(file) ? load(file, SpeakingGoalsFile).goals : undefined;
}

interface Schema<T> {
  safeParse(data: unknown):
    | { success: true; data: T }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

function load<T>(file: string, schema: Schema<T>): T {
  const result = schema.safeParse(parse(readFileSync(file, "utf8")));
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`${file}\n${issues.join("\n")}`);
  }
  return result.data;
}

export function buildBundle(contentDir: string): CourseBundle {
  const course = load(join(contentDir, "course.yaml"), Course);
  const characters = load(join(contentDir, "characters.yaml"), CharactersFile).characters;

  const lexicon: CourseBundle["lexicon"] = {};
  const lexDir = join(contentDir, "lexicon");
  const lexFiles = readdirSync(lexDir).filter((f) => /^items.*\.yaml$/.test(f)).sort();
  for (const f of lexFiles) {
    const { items } = load(join(lexDir, f), LexiconFile);
    for (const item of items) {
      if (lexicon[item.id]) throw new Error(`${join(lexDir, f)}\n  duplicate lexicon id ${item.id}`);
      lexicon[item.id] = item;
    }
  }

  const units: CourseBundle["units"] = [];
  for (const cu of course.sections.flatMap((s) => s.units)) {
    if (!cu.dir) continue;
    const dir = join(contentDir, "units", cu.dir);
    if (!existsSync(dir)) throw new Error(`course.yaml lists unit ${cu.id} with dir "${cu.dir}" but ${dir} does not exist`);
    const unit = load(join(dir, "unit.yaml"), Unit);
    const lessonsData = unit.lessons.map((l) => load(join(dir, `${l}.yaml`), Lesson));
    // ADR 0035 §3: extension lessons go to `extrasData`, never `lessonsData` (the path).
    const extrasData = unit.extras?.length ? unit.extras.map((l) => load(join(dir, `${l}.yaml`), Lesson)) : undefined;
    const deepFile = join(dir, "deep.yaml");
    const deepChapters = existsSync(deepFile) ? load(deepFile, DeepFile).chapters : undefined;
    units.push({ ...unit, lessonsData, ...(extrasData ? { extrasData } : {}), ...(deepChapters ? { deepChapters } : {}) });
  }

  const levelVocab = readLevelVocab(contentDir);
  const speakingGoals = readSpeakingGoals(contentDir);
  const result = CourseBundle.safeParse({
    version: course.version,
    course,
    characters,
    lexicon,
    units,
    ...(levelVocab ? { levelVocab } : {}),
    ...(speakingGoals ? { speakingGoals } : {}),
  });
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`bundle\n${issues.join("\n")}`);
  }
  return result.data;
}
