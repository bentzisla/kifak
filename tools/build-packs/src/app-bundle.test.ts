import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { CourseBundle } from "@app/content-schema";
import { ttsClipFor, type TtsGender } from "../../../packages/core/src/tts/ttsKey";
import {
  APP_COURSE_FILE,
  WEB_COURSE_FILE,
  APP_TTS_ASSETS_FILE,
  appBundleSummary,
  appClipKeys,
  appCourse,
  assertBackendConfigured,
  parseBundleScope,
  section1UnitIds,
  ttsAssetsModule,
  writeAppBundle,
} from "./app-bundle";
import { buildBundle } from "./build";
import type { TtsManifestRow } from "./packs";

const bundle = buildBundle(resolve(__dirname, "../../../content"));
const realRows = JSON.parse(readFileSync(resolve(__dirname, "../../tts-azure/manifest.json"), "utf8")) as TtsManifestRow[];

const SECTION1_UNITS = ["u00", "r01", "r02", "r03", "r04", "r05", "r06", "u01", "u02", "u03", "u04", "u05", "u06", "u07", "u08"];
const unitIdsOf = (b: CourseBundle) => b.units.map((u) => u.id);

describe("parseBundleScope", () => {
  it("defaults to full and reads section1", () => {
    expect(parseBundleScope(undefined)).toBe("full");
    expect(parseBundleScope("")).toBe("full");
    expect(parseBundleScope("full")).toBe("full");
    expect(parseBundleScope("section1")).toBe("section1");
    expect(parseBundleScope(" section1 ")).toBe("section1");
  });

  it("refuses anything else instead of guessing", () => {
    expect(() => parseBundleScope("slim")).toThrow(/APP_BUNDLE must be "full" or "section1", got "slim"/);
    expect(() => parseBundleScope("Section1")).toThrow(/APP_BUNDLE/);
  });
});

describe("assertBackendConfigured", () => {
  it("lets a full build through without a backend", () => {
    expect(() => assertBackendConfigured("full", "")).not.toThrow();
    expect(() => assertBackendConfigured("full", undefined)).not.toThrow();
  });

  it("refuses a section1 build whose extra.apiBaseUrl is empty, blank, missing or not a string, and says what to do", () => {
    for (const bad of ["", "   ", undefined, null, 5]) {
      expect(() => assertBackendConfigured("section1", bad)).toThrow(/extra\.apiBaseUrl in apps\/mobile\/app\.json/);
    }
    expect(() => assertBackendConfigured("section1", "")).toThrow(/APP_BUNDLE=full/);
  });

  it("accepts a section1 build with an apiBaseUrl", () => {
    expect(() => assertBackendConfigured("section1", "https://example.invalid")).not.toThrow();
  });
});

describe("appCourse (real content)", () => {
  const full = appCourse(bundle, "full");
  const slim = appCourse(bundle, "section1");

  it("full is the whole course, untouched", () => {
    expect(full).toBe(bundle);
    expect(unitIdsOf(full)).toEqual(unitIdsOf(bundle));
    expect(unitIdsOf(bundle).length).toBeGreaterThan(SECTION1_UNITS.length); // otherwise the drop below proves nothing
  });

  it("section1 keeps every unit of Section 0 and 1 that has content, in course order, and drops all others", () => {
    const inSection1 = section1UnitIds(bundle.course);
    expect(unitIdsOf(slim)).toEqual(unitIdsOf(bundle).filter((id) => inSection1.has(id)));
    expect(unitIdsOf(slim)).toEqual(SECTION1_UNITS);
    for (const later of unitIdsOf(bundle).filter((id) => !SECTION1_UNITS.includes(id))) expect(unitIdsOf(slim)).not.toContain(later);
  });

  it("section1 keeps the units themselves as they are", () => {
    for (const unit of slim.units) expect(unit).toBe(bundle.units.find((u) => u.id === unit.id));
  });

  it("section1 keeps the whole lexicon, the course meta (all sections), the characters and the version", () => {
    expect(slim.lexicon).toEqual(bundle.lexicon);
    expect(slim.course).toEqual(bundle.course);
    expect(slim.course.sections.length).toBeGreaterThan(2);
    expect(slim.characters).toEqual(bundle.characters);
    expect(slim.version).toBe(bundle.version);
    expect(Object.keys(slim)).toEqual(Object.keys(bundle));
  });
});

/** Independent of the manifest's `sources`: every clip key the content of some units plays, by walking the ArTexts like tools/tts-azure/manifest.mjs. */
function keysNeededBy(unitIds: Set<string>): Set<string> {
  const genderOf = new Map(bundle.characters.filter((c) => c.gender === "m" || c.gender === "f").map((c) => [c.id, c.gender as TtsGender]));
  const keys = new Set<string>();
  const isArText = (o: unknown): o is { ar: string; heTranslit: string } =>
    !!o && typeof o === "object" && typeof (o as { ar?: unknown }).ar === "string" && typeof (o as { heTranslit?: unknown }).heTranslit === "string";
  const add = (text: Parameters<typeof ttsClipFor>[0], speaker?: TtsGender) => {
    for (const learner of ["m", "f"] as const) {
      const clip = ttsClipFor(text, learner, speaker);
      if (clip.ttsText.trim()) keys.add(clip.key);
    }
  };
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== "object") return;
    // An ArText may carry its own speaker (speak_respond's questionAudio), whose voice is in the key.
    if (isArText(node)) {
      const speaker = (node as { speaker?: unknown }).speaker;
      return add(node, typeof speaker === "string" ? genderOf.get(speaker) : undefined);
    }
    const o = node as Record<string, unknown>;
    if (typeof o.speaker === "string" && isArText(o.text)) {
      add(o.text, genderOf.get(o.speaker));
      for (const [k, v] of Object.entries(o)) if (k !== "text" && k !== "speaker") walk(v);
      return;
    }
    for (const [k, v] of Object.entries(o)) if (k !== "alsoAccept") walk(v);
  };
  for (const item of Object.values(bundle.lexicon)) if (unitIds.has(item.introducedIn.split(".")[0]!)) walk(item.text);
  for (const unit of bundle.units) {
    if (!unitIds.has(unit.id)) continue;
    walk(unit.grammarTip);
    walk(unit.checkpoint);
    for (const lesson of unit.lessonsData) walk(lesson.exercises);
  }
  return keys;
}

describe("appClipKeys (real content and real tts manifest)", () => {
  const present = realRows.map((r) => r.key); // as if every manifest clip had its mp3
  const section1 = new Set(SECTION1_UNITS);
  const later = new Set(unitIdsOf(bundle).filter((id) => !section1.has(id)));
  const needSection1 = keysNeededBy(section1);
  const onlyLater = [...keysNeededBy(later)].filter((k) => !needSection1.has(k));
  const manifestKeys = new Set(present);
  const selected = new Set(appClipKeys({ bundle, ttsRows: realRows, scope: "section1", present }));

  it("has something to prove: Section 1 and later units both play clips, and some belong to later units only", () => {
    expect(needSection1.size).toBeGreaterThan(100);
    expect(onlyLater.length).toBeGreaterThan(100);
  });

  it("includes every clip a Section 1 lesson, checkpoint, tip or introduced lexicon item plays", () => {
    const missed = [...needSection1].filter((k) => manifestKeys.has(k) && !selected.has(k));
    expect(missed).toEqual([]);
  });

  it("includes none that only later units need", () => {
    expect(onlyLater.filter((k) => selected.has(k))).toEqual([]);
  });

  it("is smaller than the full set, and full is every mp3 present that the manifest lists", () => {
    expect(selected.size).toBeLessThan(present.length);
    expect(appClipKeys({ bundle, ttsRows: realRows, scope: "full", present })).toEqual([...present].sort());
  });
});

describe("appClipKeys (synthetic manifest)", () => {
  const itemIn = (unit: string) => {
    const item = Object.values(bundle.lexicon).find((i) => i.introducedIn.startsWith(`${unit}.`));
    if (!item) throw new Error(`no lexicon item introduced in ${unit}`);
    return item.id;
  };
  const K = (n: number) => n.toString(16).padStart(16, "0");
  const rows: TtsManifestRow[] = [
    { key: K(1), sources: ["u01.l1#0:intro_card"] }, // Section 1 lesson
    { key: K(2), sources: [`lexicon:${itemIn("u03")}`] }, // item a Section 1 unit introduces
    { key: K(3), sources: ["u12.l2#3:tile_build"] }, // later unit only
    { key: K(4), sources: [`lexicon:${itemIn("u12")}`] }, // item a later unit introduces
    { key: K(5), sources: ["u12.l2#3:tile_build", "u05.l1#1:listen_select"] }, // shared: u05 still needs it
    { key: K(6), sources: ["u08:checkpoint"] }, // last unit of Section 1
    { key: K(7), sources: ["u09:checkpoint"] }, // first unit of Section 2
    { key: K(8), sources: ["u01.l1#0:intro_card"] }, // Section 1, but no mp3 on disk
    { key: K(9), sources: ["something else"] }, // no unit at all
    { key: K(11), sources: ["u00.l1#0:intro_card"] }, // Section 0 (no content yet, but part of the scope)
    { key: K(12), sources: [`lexicon:${itemIn("u01")}`, "u15.l1#0:tile_build"] }, // introduced in u01, reused later
  ];
  const present = [K(12), K(11), K(10), K(9), K(7), K(6), K(5), K(4), K(3), K(2), K(1)]; // K(10) is an mp3 with no manifest row

  it("section1 = present clips with a source in Section 0/1 (shared ones stay, later-only ones go, absent ones are not listed)", () => {
    expect(appClipKeys({ bundle, ttsRows: rows, scope: "section1", present })).toEqual([K(1), K(2), K(5), K(6), K(11), K(12)]);
  });

  it("full = every mp3 present with a manifest row, sorted (an orphan mp3 such as K(10) stays out: audit AUD-03)", () => {
    expect(appClipKeys({ bundle, ttsRows: rows, scope: "full", present })).toEqual([...present].filter((k) => k !== K(10)).sort());
  });
});

describe("ttsAssetsModule", () => {
  const dir = "../../apps/mobile/assets/audio/tts";
  const evaluate = (text: string) =>
    new Function("require", text.replace("export const ttsAssets: Record<string, number> =", "return"))((p: string) => p) as Record<string, string>;

  it("is a map with one static require per key", () => {
    const keys = ["00077a3d4c775788", "ff2f830bf39a9750"];
    const text = ttsAssetsModule(keys, "section1", dir);
    expect(text).toContain("APP_BUNDLE=section1");
    expect(evaluate(text)).toEqual({ [keys[0]!]: `${dir}/${keys[0]}.mp3`, [keys[1]!]: `${dir}/${keys[1]}.mp3` });
    expect(text.match(/require\(/g)).toHaveLength(2);
  });

  it("is still a valid, empty map for no clips", () => {
    expect(evaluate(ttsAssetsModule([], "section1", dir))).toEqual({});
  });

  it("refuses anything that is not a clip key (it ends up in source code)", () => {
    expect(() => ttsAssetsModule(["x'); evil('"], "full", dir)).toThrow(/not a clip key/);
  });
});

describe("writeAppBundle", () => {
  const tmp = mkdtempSync(join(tmpdir(), "app-bundle-"));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const courseJson = JSON.stringify(bundle);
  const present = realRows.map((r) => r.key);
  const run = (scope: "full" | "section1") => {
    // a fake repo per scope: <tmp>/<scope>/generated/content next to <tmp>/<scope>/apps/mobile/assets/audio/tts
    const outDir = join(tmp, scope, "generated/content");
    const ttsDir = join(tmp, scope, "apps/mobile/assets/audio/tts");
    const summary = writeAppBundle({ bundle, courseJson, scope, ttsRows: realRows, present, outDir, ttsDir });
    return { outDir, summary };
  };

  it("full: app-course.json is course.json byte for byte, and every mp3 is required", () => {
    const { outDir, summary } = run("full");
    expect(readFileSync(join(outDir, APP_COURSE_FILE), "utf8")).toBe(courseJson);
    expect(summary).toEqual({ scope: "full", unitIds: unitIdsOf(bundle), clips: present.length });
    const ids = unitIdsOf(bundle);
    expect(appBundleSummary(summary)).toBe(
      `app bundle (APP_BUNDLE=full): ${ids.length} units (${ids[0]}-${ids[ids.length - 1]}), ${present.length} clips`,
    );
  });

  it("web-course.json holds Section 0/1 only, whatever the scope (the web app fetches the rest from the packs)", () => {
    for (const scope of ["full", "section1"] as const) {
      const { outDir } = run(scope);
      const web = JSON.parse(readFileSync(join(outDir, WEB_COURSE_FILE), "utf8")) as CourseBundle;
      expect(unitIdsOf(web)).toEqual(SECTION1_UNITS);
      expect(web.lexicon).toEqual(bundle.lexicon);
      expect(web.course).toEqual(bundle.course);
      expect(web.levelVocab).toEqual(bundle.levelVocab);
    }
  });

  it("section1: app-course.json holds only Section 0/1 units, and the asset map only their clips, with a require path that resolves from the file", () => {
    const { outDir, summary } = run("section1");
    const written = JSON.parse(readFileSync(join(outDir, APP_COURSE_FILE), "utf8")) as CourseBundle;
    expect(unitIdsOf(written)).toEqual(SECTION1_UNITS);
    expect(written.lexicon).toEqual(bundle.lexicon);
    expect(written.course).toEqual(bundle.course);
    const keys = appClipKeys({ bundle, ttsRows: realRows, scope: "section1", present });
    expect(summary).toEqual({ scope: "section1", unitIds: SECTION1_UNITS, clips: keys.length });
    const text = readFileSync(join(outDir, APP_TTS_ASSETS_FILE), "utf8");
    const map = new Function("require", text.replace("export const ttsAssets: Record<string, number> =", "return"))((p: string) => p) as Record<string, string>;
    expect(Object.keys(map)).toEqual(keys);
    // generated/content -> ../../apps/mobile/assets/audio/tts, the directory next to it in this fake repo
    expect(map[keys[0]!]).toBe(`../../apps/mobile/assets/audio/tts/${keys[0]}.mp3`);
    expect(resolve(outDir, map[keys[0]!]!)).toBe(join(tmp, "section1", "apps/mobile/assets/audio/tts", `${keys[0]}.mp3`));
  });
});
