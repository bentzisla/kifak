import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildBundle } from "./build";

const [contentDir, outDir] = process.argv.slice(2);
if (!contentDir || !outDir) {
  console.error("usage: tsx src/index.ts <contentDir> <outDir>");
  process.exit(1);
}

try {
  const bundle = buildBundle(resolve(contentDir));
  const json = JSON.stringify(bundle);
  mkdirSync(resolve(outDir), { recursive: true });
  writeFileSync(join(resolve(outDir), "course.json"), json);
  const lessons = bundle.units.reduce((n, u) => n + u.lessonsData.length, 0);
  console.log(
    `course.json: ${bundle.units.length} units, ${lessons} lessons, ${Object.keys(bundle.lexicon).length} lexicon items, ${Buffer.byteLength(json)} bytes`,
  );
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
