import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { CharactersFile, Course, CourseBundle, Lesson, LexiconFile, Unit } from "@app/content-schema";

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
    units.push({ ...unit, lessonsData });
  }

  const result = CourseBundle.safeParse({ version: course.version, course, characters, lexicon, units });
  if (!result.success) {
    const issues = result.error.issues.map((i) => `  ${i.path.join(".")}: ${i.message}`);
    throw new Error(`bundle\n${issues.join("\n")}`);
  }
  return result.data;
}
