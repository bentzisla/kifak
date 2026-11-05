import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildBundle } from "./build";
import { appClipKeys, appCourse } from "./app-bundle";
import type { TtsManifestRow } from "./packs";
import { INSTALL_TARGET_BYTES, formatSizeReport, measureScope, type ScopeSize } from "./size-report";

const bundle = buildBundle(resolve(__dirname, "../../../content"));
const rows: TtsManifestRow[] = [
  { key: "0000000000000001", sources: ["u01.l1#0:intro_card"] },
  { key: "0000000000000002", sources: ["u12.l2#3:tile_build"] },
];
const present = rows.map((r) => r.key);
const clipSize = (key: string) => (key.endsWith("1") ? 1000 : 5000);

describe("measureScope", () => {
  const full = measureScope({ bundle, ttsRows: rows, scope: "full", present, clipSize });
  const slim = measureScope({ bundle, ttsRows: rows, scope: "section1", present, clipSize });

  it("adds up the parts and describes app-course.json exactly", () => {
    for (const [s, scope] of [[full, "full"], [slim, "section1"]] as const) {
      expect(s.unitsBytes + s.lexiconBytes + s.metaBytes).toBe(Buffer.byteLength(JSON.stringify(appCourse(bundle, scope))));
      expect(s.totalBytes).toBe(s.unitsBytes + s.lexiconBytes + s.metaBytes + s.clipsBytes);
    }
  });

  it("counts the units and clips of its scope", () => {
    expect(full.units).toBe(bundle.units.length);
    expect(slim.units).toBe(11); // u00, r01 and r02 (Section 0) and u01-u08
    expect(full.clips).toBe(2);
    expect(full.clipsBytes).toBe(6000);
    expect(slim.clips).toBe(appClipKeys({ bundle, ttsRows: rows, scope: "section1", present }).length);
    expect(slim.clips).toBe(1);
    expect(slim.clipsBytes).toBe(1000);
  });

  it("section1 is smaller in units, JSON and clips, with the same lexicon", () => {
    expect(slim.unitsBytes).toBeLessThan(full.unitsBytes);
    expect(slim.totalBytes).toBeLessThan(full.totalBytes);
    expect(slim.lexiconBytes).toBe(full.lexiconBytes);
  });
});

describe("formatSizeReport", () => {
  const size = (scope: ScopeSize["scope"], totalBytes: number): ScopeSize => ({
    scope,
    units: 8,
    unitsBytes: 1,
    lexiconBytes: 2,
    metaBytes: 3,
    clips: 4,
    clipsBytes: totalBytes - 6,
    totalBytes,
  });

  it("states the 80 MB target and prints both scopes", () => {
    const text = formatSizeReport([size("full", 30_000_000), size("section1", 10_000_000)]);
    expect(text).toContain("80 MB");
    expect(text).toContain("docs/02-architecture.md");
    expect(text).toContain("APP_BUNDLE=full");
    expect(text).toContain("APP_BUNDLE=section1");
    expect(text).toContain("30.00 MB (30,000,000 B)");
    expect(text).toContain("fits, 70.00 MB left");
  });

  it("says when a scope is over the target", () => {
    expect(INSTALL_TARGET_BYTES).toBe(80_000_000);
    expect(formatSizeReport([size("full", 90_000_000)])).toContain("over, 10.00 MB over");
  });
});
