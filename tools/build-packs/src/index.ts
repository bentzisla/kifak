import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { appBundleSummary, assertBackendConfigured, parseBundleScope, writeAppBundle } from "./app-bundle";
import { buildBundle, readMsaForms } from "./build";
import { buildPacks, packsSummary, writePacks } from "./packs";
import { presentClipKeys, readAppConfig, readTtsRows, ttsDir, ttsManifestFile } from "./repo";

const [contentDir, outDir, packsArg] = process.argv.slice(2);
if (!contentDir || !outDir) {
  console.error("usage: tsx src/index.ts <contentDir> <outDir> [packsDir]   (packsDir defaults to <outDir>/../packs)");
  console.error("env: APP_BUNDLE=full|section1 (default full) picks what the app bundles; see src/app-bundle.ts");
  process.exit(1);
}

try {
  // Checked first, so a refused build leaves generated/ as it was.
  const scope = parseBundleScope(process.env.APP_BUNDLE);
  const appConfig = readAppConfig();
  assertBackendConfigured(scope, appConfig.apiBaseUrl);

  const bundle = buildBundle(resolve(contentDir));
  const json = JSON.stringify(bundle);
  mkdirSync(resolve(outDir), { recursive: true });
  writeFileSync(join(resolve(outDir), "course.json"), json);
  const lessons = bundle.units.reduce((n, u) => n + u.lessonsData.length, 0);
  console.log(
    `course.json: ${bundle.units.length} units, ${lessons} lessons, ${Object.keys(bundle.lexicon).length} lexicon items, ${Buffer.byteLength(json)} bytes`,
  );

  const ttsRows = readTtsRows();
  if (!ttsRows) {
    const why = `${ttsManifestFile} not found (run pnpm tts:manifest)`;
    if (scope !== "full") throw new Error(`APP_BUNDLE=${scope} picks its audio from the tts manifest, but ${why}`);
    console.warn(`warning: ${why}, packs have no audio`);
  }

  // What the app imports: app-course.json and app-tts-assets.ts (apps/mobile re-exports them), next to course.json.
  const app = writeAppBundle({
    bundle,
    courseJson: json,
    scope,
    ttsRows: ttsRows ?? [],
    present: presentClipKeys(),
    outDir,
    ttsDir,
  });
  console.log(appBundleSummary(app));
  // ADR 0018 §2: what the app's mistake classifier looks for as `msa` (apps/mobile/src/data/content.ts imports it).
  const msaForms = readMsaForms(resolve(contentDir));
  writeFileSync(join(resolve(outDir), "app-msa-forms.json"), JSON.stringify(msaForms));
  console.log(`app-msa-forms.json: ${msaForms.length} forms`);

  const packsDir = resolve(packsArg ?? join(resolve(outDir), "..", "packs"));
  const built = buildPacks({
    bundle,
    ttsRows: ttsRows ?? [],
    minAppVersion: appConfig.version,
    readClip: (key) => {
      try {
        return new Uint8Array(readFileSync(join(ttsDir, `${key}.mp3`)));
      } catch {
        return undefined;
      }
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
