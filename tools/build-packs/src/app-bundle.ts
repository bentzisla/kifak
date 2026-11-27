import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import type { CourseBundle } from "@app/content-schema";
import { unitOfSource, type TtsManifestRow } from "./packs";

/**
 * What the app binary bundles (ADR 0007 §4, docs/plans/2026-10-next-level.md BUG-19 / C-07), chosen by the env var
 * `APP_BUNDLE` of `pnpm build-content`:
 *
 *   full      (default) every unit and every mp3, exactly as before content packs. Needs no backend.
 *   section1  Section 0 and 1 (U00-U08) plus the whole lexicon and the course meta; every later unit and its audio
 *             arrive as downloaded packs. Needs `extra.apiBaseUrl` in apps/mobile/app.json, or those units are lost.
 *
 * `generated/content/course.json` and the packs are always the FULL course (core tests, tools and the backend read
 * them). The app reads the files this module writes next to them:
 *
 *   app-course.json      the course the iOS / Android app imports (apps/mobile/src/data/bundledCourse.ts)
 *   web-course.json      the course the web app imports (bundledCourse.web.ts): always the `section1` scope, whatever
 *                        APP_BUNDLE says. The web app fetches every later unit from the packs it is deployed with
 *                        (packs/store.web.ts), so its entry JS does not carry the whole course.
 *   app-tts-assets.ts    one static `require` per bundled mp3 (re-exported by apps/mobile/src/features/audio/ttsAssets.ts)
 */
export type BundleScope = "full" | "section1";

export const BUNDLE_SCOPES: readonly BundleScope[] = ["full", "section1"];

/** A `section1` build bundles the units of the sections with an id up to this one: Section 0 and Section 1. */
export const SECTION1_MAX_SECTION_ID = 1;

export const APP_COURSE_FILE = "app-course.json";
export const WEB_COURSE_FILE = "web-course.json";
export const APP_TTS_ASSETS_FILE = "app-tts-assets.ts";

/** The scope named by `APP_BUNDLE` (unset or empty = `full`). Anything else is an error: a typo must not widen or shrink the app. */
export function parseBundleScope(value: string | undefined): BundleScope {
  const v = (value ?? "").trim();
  if (v === "" || v === "full") return "full";
  if (v === "section1") return "section1";
  throw new Error(`APP_BUNDLE must be "full" or "section1", got "${value}"`);
}

/** A slim app without a backend could never fetch the units it leaves out, so that build is refused. */
export function assertBackendConfigured(scope: BundleScope, apiBaseUrl: unknown): void {
  if (scope === "full") return;
  if (typeof apiBaseUrl === "string" && apiBaseUrl.trim() !== "") return;
  throw new Error(
    `APP_BUNDLE=${scope} needs extra.apiBaseUrl in apps/mobile/app.json: this build leaves out units U09 and later and ` +
      `gets them as content packs from the backend, so without a backend the learner would lose them.\n` +
      `  Set apiBaseUrl (apps/mobile/AUTH-SETUP.md), or build with APP_BUNDLE=full (the default).`,
  );
}

/** Ids of the units the course index lists under Section 0 and 1, also those that have no content yet. */
export function section1UnitIds(course: CourseBundle["course"]): Set<string> {
  return new Set(course.sections.filter((s) => s.id <= SECTION1_MAX_SECTION_ID).flatMap((s) => s.units.map((u) => u.id)));
}

/** The course the app imports: all of it for `full`; for `section1` only the units of Section 0 and 1 (lexicon, course meta and characters stay whole). */
export function appCourse(bundle: CourseBundle, scope: BundleScope): CourseBundle {
  if (scope === "full") return bundle;
  const ids = section1UnitIds(bundle.course);
  return { ...bundle, units: bundle.units.filter((u) => ids.has(u.id)) };
}

export interface AppClipsInput {
  bundle: CourseBundle;
  ttsRows: readonly TtsManifestRow[];
  scope: BundleScope;
  /** Keys of the mp3 files that exist, in any order. */
  present: readonly string[];
}

/**
 * Keys of the mp3s the app bundles, sorted.
 *  - `full`: every mp3 present that the manifest lists. An mp3 with no manifest row is an orphan (its line was re-keyed by a
 *    content fix) that nothing can play: it stays out (audit AUD-03, 4.4 MB on 2026-10-25).
 *  - `section1`: the mp3s present whose manifest row has a source in Section 0 or 1: a lesson, checkpoint or tip of
 *    one of its units, or a lexicon item one of its units introduces (`unitOfSource`, the rule the audio packs use).
 *    A clip shared with a later unit stays, since the earlier unit needs it; one only later units need goes.
 */
export function appClipKeys({ bundle, ttsRows, scope, present }: AppClipsInput): string[] {
  if (scope === "full") {
    const listed = new Set(ttsRows.map((r) => r.key));
    return present.filter((key) => listed.has(key)).sort();
  }
  const bundled = section1UnitIds(bundle.course);
  const wanted = new Set<string>();
  for (const row of ttsRows) {
    for (const source of row.sources) {
      const unit = unitOfSource(source, bundle.lexicon);
      if (unit !== undefined && bundled.has(unit)) {
        wanted.add(row.key);
        break;
      }
    }
  }
  return present.filter((key) => wanted.has(key)).sort();
}

/** `app-tts-assets.ts`: Metro needs one static `require` per asset. `requireDir` is the mp3 directory as seen from the file. */
export function ttsAssetsModule(keys: readonly string[], scope: BundleScope, requireDir: string): string {
  for (const key of keys) if (!/^[0-9a-f]{16}$/.test(key)) throw new Error(`not a clip key: ${key}`);
  const rows = keys.map((k) => `  '${k}': require('${requireDir}/${k}.mp3'),`);
  return `// GENERATED by \`pnpm build-content\` (tools/build-packs, APP_BUNDLE=${scope}). Not committed, do not edit by hand.
// One static require per mp3 bundled in the app (Metro cannot do dynamic requires): ${keys.length} clips.
// A clip that is not here comes from a downloaded pack, or the line stays silent (the device voice reads Arabic as MSA).
export const ttsAssets: Record<string, number> = {${rows.length ? "\n" + rows.join("\n") + "\n" : ""}};
`;
}

export interface WriteAppBundleInput extends AppClipsInput {
  /** `JSON.stringify(bundle)`: what course.json holds, reused as app-course.json for `full`. */
  courseJson: string;
  outDir: string;
  /** apps/mobile/assets/audio/tts */
  ttsDir: string;
}

export interface AppBundleSummary {
  scope: BundleScope;
  unitIds: string[];
  clips: number;
}

/** Writes app-course.json, web-course.json and app-tts-assets.ts into `outDir`. */
export function writeAppBundle(input: WriteAppBundleInput): AppBundleSummary {
  const { bundle, courseJson, scope } = input;
  const outDir = resolve(input.outDir);
  const course = appCourse(bundle, scope);
  const keys = appClipKeys(input);
  const requireDir = relative(outDir, resolve(input.ttsDir)).split(sep).join("/");
  mkdirSync(outDir, { recursive: true });
  const section1Json = JSON.stringify(appCourse(bundle, "section1"));
  writeFileSync(join(outDir, APP_COURSE_FILE), scope === "full" ? courseJson : section1Json);
  writeFileSync(join(outDir, WEB_COURSE_FILE), section1Json);
  writeFileSync(join(outDir, APP_TTS_ASSETS_FILE), ttsAssetsModule(keys, scope, requireDir));
  return { scope, unitIds: course.units.map((u) => u.id), clips: keys.length };
}

/** One line for the build log. */
export function appBundleSummary(s: AppBundleSummary): string {
  const range = s.unitIds.length > 0 ? `${s.unitIds[0]}-${s.unitIds[s.unitIds.length - 1]}` : "no units";
  return `app bundle (APP_BUNDLE=${s.scope}): ${s.unitIds.length} units (${range}), ${s.clips} clips`;
}
