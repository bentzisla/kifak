import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBundle } from "./build";
import { buildPacks, packsSummary, writePacks, type TtsManifestRow } from "./packs";

const [contentDir, outDir, packsArg] = process.argv.slice(2);
if (!contentDir || !outDir) {
  console.error("usage: tsx src/index.ts <contentDir> <outDir> [packsDir]   (packsDir defaults to <outDir>/../packs)");
  process.exit(1);
}

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const ttsManifestFile = join(repoRoot, "tools/tts-azure/manifest.json");
const ttsDir = join(repoRoot, "apps/mobile/assets/audio/tts");
const appJsonFile = join(repoRoot, "apps/mobile/app.json");

try {
  const bundle = buildBundle(resolve(contentDir));
  const json = JSON.stringify(bundle);
  mkdirSync(resolve(outDir), { recursive: true });
  writeFileSync(join(resolve(outDir), "course.json"), json);
  const lessons = bundle.units.reduce((n, u) => n + u.lessonsData.length, 0);
  console.log(
    `course.json: ${bundle.units.length} units, ${lessons} lessons, ${Object.keys(bundle.lexicon).length} lexicon items, ${Buffer.byteLength(json)} bytes`,
  );

  const minAppVersion = (JSON.parse(readFileSync(appJsonFile, "utf8")) as { expo?: { version?: string } }).expo?.version;
  if (!minAppVersion) throw new Error(`${appJsonFile}\n  expo.version is missing`);
  let ttsRows: TtsManifestRow[] = [];
  if (existsSync(ttsManifestFile)) ttsRows = JSON.parse(readFileSync(ttsManifestFile, "utf8")) as TtsManifestRow[];
  else console.warn(`warning: ${ttsManifestFile} not found, packs have no audio (run pnpm tts:manifest)`);

  const packsDir = resolve(packsArg ?? join(resolve(outDir), "..", "packs"));
  const built = buildPacks({
    bundle,
    ttsRows,
    minAppVersion,
    readClip: (key) => {
      const file = join(ttsDir, `${key}.mp3`);
      return existsSync(file) ? new Uint8Array(readFileSync(file)) : undefined;
    },
  });
  writePacks(built, packsDir);
  if (built.missing.length > 0) {
    console.warn(
      `warning: ${built.missing.length} TTS manifest clips have no mp3 and are left out of the audio bundles ` +
        `(run pnpm tts:generate): ${built.missing.join(" ")}`,
    );
  }
  if (built.unassigned.length > 0) {
    console.warn(`warning: ${built.unassigned.length} TTS clips belong to no unit with content: ${built.unassigned.join(" ")}`);
  }
  console.log(packsSummary(built));
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
