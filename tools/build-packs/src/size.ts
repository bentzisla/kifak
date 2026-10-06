import { statSync } from "node:fs";
import { join, resolve } from "node:path";
import { BUNDLE_SCOPES } from "./app-bundle";
import { buildBundle } from "./build";
import { presentClipKeys, readTtsRows, repoRoot, ttsDir } from "./repo";
import { formatSizeReport, measureScope } from "./size-report";

// pnpm --filter build-packs size: bytes the app bundles for APP_BUNDLE=full and APP_BUNDLE=section1, from content/
// and the mp3s on disk (does not need `pnpm build-content` first and writes nothing).
try {
  const bundle = buildBundle(resolve(repoRoot, "content"));
  const ttsRows = readTtsRows();
  if (!ttsRows) throw new Error("tools/tts-azure/manifest.json not found (run pnpm tts:manifest): section1 audio cannot be chosen");
  const present = presentClipKeys();
  const clipSize = (key: string) => statSync(join(ttsDir, `${key}.mp3`)).size;
  console.log(formatSizeReport(BUNDLE_SCOPES.map((scope) => measureScope({ bundle, ttsRows, scope, present, clipSize }))));
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
