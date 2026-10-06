import type { CourseBundle } from "@app/content-schema";
import { appClipKeys, appCourse, type BundleScope } from "./app-bundle";
import type { TtsManifestRow } from "./packs";

/** docs/02-architecture.md §6: "App size | < 80MB install with Section 0-1 content and audio bundled". */
export const INSTALL_TARGET_BYTES = 80_000_000;

export interface ScopeSize {
  scope: BundleScope;
  units: number;
  unitsBytes: number;
  lexiconBytes: number;
  /** The rest of app-course.json: course index, characters, version. */
  metaBytes: number;
  clips: number;
  clipsBytes: number;
  totalBytes: number;
}

export interface MeasureInput {
  bundle: CourseBundle;
  ttsRows: readonly TtsManifestRow[];
  scope: BundleScope;
  /** Keys of the mp3 files that exist. */
  present: readonly string[];
  /** Size in bytes of one mp3. */
  clipSize: (key: string) => number;
}

const bytes = (s: string): number => Buffer.byteLength(s);

/** What `scope` puts into the app: unit JSON, lexicon, course meta and mp3s. */
export function measureScope({ bundle, ttsRows, scope, present, clipSize }: MeasureInput): ScopeSize {
  const course = appCourse(bundle, scope);
  const unitsBytes = course.units.reduce((n, u) => n + bytes(JSON.stringify(u)), 0);
  const lexiconBytes = bytes(JSON.stringify(course.lexicon));
  const metaBytes = bytes(JSON.stringify(course)) - unitsBytes - lexiconBytes;
  const keys = appClipKeys({ bundle, ttsRows, scope, present });
  const clipsBytes = keys.reduce((n, k) => n + clipSize(k), 0);
  return {
    scope,
    units: course.units.length,
    unitsBytes,
    lexiconBytes,
    metaBytes,
    clips: keys.length,
    clipsBytes,
    totalBytes: unitsBytes + lexiconBytes + metaBytes + clipsBytes,
  };
}

const mb = (n: number): string => `${(n / 1e6).toFixed(2)} MB`;
const withBytes = (n: number): string => `${mb(n)} (${n.toLocaleString("en-US")} B)`;

/** The report `pnpm --filter build-packs size` prints: one block per scope and the 80 MB target. */
export function formatSizeReport(sizes: readonly ScopeSize[]): string {
  const lines: string[] = [
    "Content bundled in the app, per APP_BUNDLE scope (1 MB = 1,000,000 bytes)",
    "Target (docs/02-architecture.md section 6): app size < 80 MB install with Section 0-1 content and audio bundled.",
    "The figures below are the content only (JSON and mp3); the JS bundle, native libraries, fonts and images come on top.",
  ];
  const row = (label: string, value: string) => `  ${label.padEnd(24)}${value}`;
  for (const s of sizes) {
    const fits = s.totalBytes <= INSTALL_TARGET_BYTES;
    lines.push(
      "",
      `APP_BUNDLE=${s.scope}`,
      row(`unit JSON (${s.units} units)`, withBytes(s.unitsBytes)),
      row("lexicon JSON", withBytes(s.lexiconBytes)),
      row("course meta JSON", withBytes(s.metaBytes)),
      row(`mp3 clips (${s.clips})`, withBytes(s.clipsBytes)),
      row("total", withBytes(s.totalBytes)),
      row("vs the 80 MB target", `${fits ? "fits" : "over"}, ${mb(Math.abs(INSTALL_TARGET_BYTES - s.totalBytes))} ${fits ? "left" : "over"} (content only)`),
    );
  }
  return lines.join("\n");
}
