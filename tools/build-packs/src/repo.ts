import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { TtsManifestRow } from "./packs";

/** Repository locations shared by `pnpm build-content` (index.ts) and `pnpm --filter build-packs size` (size.ts). */
export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
export const ttsManifestFile = join(repoRoot, "tools/tts-azure/manifest.json");
export const ttsDir = join(repoRoot, "apps/mobile/assets/audio/tts");
export const appJsonFile = join(repoRoot, "apps/mobile/app.json");

/** The tts manifest, or undefined when it does not exist. */
export function readTtsRows(): TtsManifestRow[] | undefined {
  return existsSync(ttsManifestFile) ? (JSON.parse(readFileSync(ttsManifestFile, "utf8")) as TtsManifestRow[]) : undefined;
}

/** Keys of the mp3 files in the tts directory, sorted. */
export function presentClipKeys(): string[] {
  if (!existsSync(ttsDir)) return [];
  return readdirSync(ttsDir)
    .filter((n) => /^[0-9a-f]{16}\.mp3$/.test(n))
    .map((n) => n.slice(0, -4))
    .sort();
}

export interface AppConfig {
  version: string;
  apiBaseUrl: unknown;
}

/** `expo.version` and `expo.extra.apiBaseUrl` of apps/mobile/app.json. */
export function readAppConfig(): AppConfig {
  const expo = (JSON.parse(readFileSync(appJsonFile, "utf8")) as { expo?: { version?: string; extra?: { apiBaseUrl?: unknown } } }).expo;
  if (!expo?.version) throw new Error(`${appJsonFile}\n  expo.version is missing`);
  return { version: expo.version, apiBaseUrl: expo.extra?.apiBaseUrl };
}
