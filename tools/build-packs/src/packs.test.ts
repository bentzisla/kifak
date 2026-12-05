import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { decodeAudioBundle } from "./audio-bundle";
import { buildBundle } from "./build";
import { CONTENT_SCHEMA_VERSION, buildPacks, unitOfSource, writePacks, type BuildPacksInput, type PackManifest, type TtsManifestRow } from "./packs";

const bundle = buildBundle(resolve(__dirname, "../../../content"));
/** Exactly what `pnpm build-content` writes to generated/content/course.json. */
const courseJson = JSON.parse(JSON.stringify(bundle)) as typeof bundle;

const itemIn = (unit: string) => {
  const item = Object.values(bundle.lexicon).find((i) => i.introducedIn.startsWith(`${unit}.`));
  if (!item) throw new Error(`no lexicon item introduced in ${unit}`);
  return item.id;
};
const itemU01 = itemIn("u01");
const itemU03 = itemIn("u03");

const K = (n: number) => n.toString(16).padStart(16, "0");
const fakeClip = (key: string) => Uint8Array.from([...Buffer.from(key, "utf8"), 0xff, 0xfb, 0x90]);

/** Fake tts rows and mp3s: the keys in `without` have no mp3. */
function input(rows: TtsManifestRow[], without: string[] = []): BuildPacksInput {
  return {
    bundle,
    ttsRows: rows,
    minAppVersion: "9.8.7",
    readClip: (key) => (without.includes(key) ? undefined : fakeClip(key)),
  };
}

const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const json = (b: Uint8Array | undefined) => JSON.parse(Buffer.from(b!).toString("utf8"));

describe("unitOfSource", () => {
  it("reads the unit from lesson, checkpoint, tip and checkpoint-style sources", () => {
    expect(unitOfSource("u12.l2#10:tile_build", bundle.lexicon)).toBe("u12");
    expect(unitOfSource("u08:checkpoint", bundle.lexicon)).toBe("u08");
    expect(unitOfSource("u07:grammarTip", bundle.lexicon)).toBe("u07");
    expect(unitOfSource("checkpoint:u05", bundle.lexicon)).toBe("u05");
    expect(unitOfSource("something else", bundle.lexicon)).toBeUndefined();
  });

  it("maps lexicon sources to the unit of the item's introducedIn", () => {
    expect(unitOfSource(`lexicon:${itemU01}`, bundle.lexicon)).toBe("u01");
    expect(unitOfSource(`lexicon:${itemU03}`, bundle.lexicon)).toBe("u03");
    expect(unitOfSource("lexicon:w.no_such_item", bundle.lexicon)).toBeUndefined();
  });
});

describe("buildPacks", () => {
  const built = buildPacks(input([]));
  const { manifest, files } = built;

  it("has a manifest in course order with one entry per unit that has content", () => {
    expect(manifest.order).toEqual(bundle.units.map((u) => u.id));
    expect(Object.keys(manifest.units)).toEqual(manifest.order);
    expect(manifest).toMatchObject({ packVersion: 1, schemaVersion: CONTENT_SCHEMA_VERSION, minAppVersion: "9.8.7" });
    expect(manifest.contentVersion).toMatch(/^[0-9a-f]{16}$/);
  });

  it("names every file by the first 16 hex of its SHA-256 and describes it correctly in the manifest", () => {
    const entries = [manifest.core, manifest.lexicon, ...Object.values(manifest.units)];
    for (const e of entries) {
      const bytes = files.get(e.file)!;
      expect(bytes).toBeDefined();
      expect(e.size).toBe(bytes.length);
      expect(e.sha256).toBe(sha(bytes));
      expect(e.file).toContain(`.${e.sha256.slice(0, 16)}.json`);
    }
    expect([...files.keys()].sort()).toEqual(
      ["manifest.json", manifest.core.file, manifest.lexicon.file, ...Object.values(manifest.units).map((u) => u.file)].sort(),
    );
  });

  it("puts the course structure, characters and version into core.<hash>.json", () => {
    expect(manifest.core.file).toMatch(/^core\.[0-9a-f]{16}\.json$/);
    const pack = json(files.get(manifest.core.file));
    const goals = courseJson.speakingGoals ? { speakingGoals: courseJson.speakingGoals } : {};
    expect(pack).toEqual({ packVersion: 1, course: courseJson.course, characters: courseJson.characters, version: courseJson.version, ...goals });
    // Together with the lexicon and the unit packs it is the whole bundle, except the level word list, which only the
    // app's own build carries (ADR 0027 §2): nothing else of course.json is left out. The speaking goals (ADR 0036 §2)
    // ride in the core pack.
    expect(Object.keys(pack)).toEqual(["packVersion", "course", "characters", "version", ...Object.keys(goals)]);
    const rebuilt = {
      version: pack.version,
      course: pack.course,
      characters: pack.characters,
      lexicon: json(files.get(manifest.lexicon.file)).lexicon,
      units: manifest.order.map((id) => json(files.get(manifest.units[id]!.file)).unit),
      ...(pack.speakingGoals ? { speakingGoals: pack.speakingGoals } : {}),
    };
    const { levelVocab, ...packed } = courseJson as typeof courseJson & { levelVocab?: unknown };
    expect(levelVocab).toBeDefined();
    expect(rebuilt).toEqual(packed);
  });

  it("carries the speaking goals in the core pack (ADR 0036 §2)", () => {
    const speakingGoals = [{ id: "a1.greet", level: "A1" as const, he: "לברך", units: ["u01"], say: [itemU01] }];
    const built = buildPacks({ ...input([]), bundle: { ...bundle, speakingGoals } });
    expect(json(built.files.get(built.manifest.core.file)).speakingGoals).toEqual(speakingGoals);
  });

  it("puts each unit exactly as in course.json into units/<unitId>.<hash>.json", () => {
    courseJson.units.forEach((unit) => {
      const entry = manifest.units[unit.id]!;
      expect(entry.file).toMatch(new RegExp(`^units/${unit.id}\\.[0-9a-f]{16}\\.json$`));
      expect(json(files.get(entry.file))).toEqual({ packVersion: 1, unit });
    });
  });

  it("puts the course.json lexicon into lexicon.<hash>.json, key order included", () => {
    expect(manifest.lexicon.file).toMatch(/^lexicon\.[0-9a-f]{16}\.json$/);
    const pack = json(files.get(manifest.lexicon.file));
    expect(pack).toEqual({ packVersion: 1, lexicon: courseJson.lexicon });
    expect(Object.keys(pack.lexicon)).toEqual(Object.keys(courseJson.lexicon));
  });

  it("carries heExamples of grammar items in the lexicon pack", () => {
    const pack = json(files.get(manifest.lexicon.file));
    expect(pack.lexicon["g.feel_agree"].heExamples).toEqual(courseJson.lexicon["g.feel_agree"]!.heExamples);
    expect(pack.lexicon["g.feel_agree"].heExamples.length).toBeGreaterThan(1);
  });

  it("is deterministic: two runs give an identical manifest and identical files", () => {
    const rows: TtsManifestRow[] = [
      { key: K(1), sources: [`lexicon:${itemU01}`] },
      { key: K(2), sources: ["u03.l1#2:tile_build"] },
    ];
    const a = buildPacks(input(rows));
    const b = buildPacks(input([...rows].reverse()));
    expect(JSON.stringify(b.manifest)).toBe(JSON.stringify(a.manifest));
    expect(Buffer.from(b.files.get("manifest.json")!).equals(Buffer.from(a.files.get("manifest.json")!))).toBe(true);
    expect([...b.files.keys()].sort()).toEqual([...a.files.keys()].sort());
    for (const [path, bytes] of a.files) expect(Buffer.from(b.files.get(path)!).equals(Buffer.from(bytes))).toBe(true);
  });

  it("changes contentVersion when only the core pack changes", () => {
    const a = buildPacks(input([]));
    const b = buildPacks({ ...input([]), bundle: { ...bundle, version: `${bundle.version}-next` } });
    expect(b.manifest.core.sha256).not.toBe(a.manifest.core.sha256);
    expect(b.manifest.lexicon.sha256).toBe(a.manifest.lexicon.sha256);
    expect(b.manifest.units.u01!.sha256).toBe(a.manifest.units.u01!.sha256);
    expect(b.manifest.contentVersion).not.toBe(a.manifest.contentVersion);
  });

  it("changes contentVersion when a clip changes", () => {
    const rows = [{ key: K(1), sources: ["u01.l1#1:tile_build"] }];
    const a = buildPacks(input(rows));
    const b = buildPacks({ ...input(rows), readClip: () => Uint8Array.of(1, 2, 3) });
    expect(b.manifest.contentVersion).not.toBe(a.manifest.contentVersion);
    expect(b.manifest.units.u01!.file).toBe(a.manifest.units.u01!.file);
  });

  describe("audio membership", () => {
    const rows: TtsManifestRow[] = [
      { key: K(1), sources: [`lexicon:${itemU01}`] }, // lexicon source -> introducedIn unit u01
      { key: K(2), sources: ["u12.l2#10:tile_build", `lexicon:${itemU01}`] }, // used by u12 and introduced in u01
      { key: K(3), sources: [`lexicon:${itemU03}`, "u05.l1#3:dialogue", "u05.l2#4:what_would_you_say"] }, // u03 and u05
      { key: K(4), sources: ["u08:checkpoint"] },
      { key: K(5), sources: ["u07:grammarTip"] },
      { key: K(6), sources: ["lexicon:w.no_such_item"] }, // unknown item: no unit
      { key: K(7), sources: ["u99.l1#1:tile_build"] }, // unit without content
      { key: K(8), sources: ["u01.l1#1:tile_build"] }, // no mp3
      { key: K(1), sources: [`lexicon:${itemU01}`] }, // duplicate row
    ];
    const r = buildPacks(input(rows, [K(8)]));
    const clipsOf = (unit: string) => {
      const audio = r.manifest.units[unit]!.audio;
      return audio ? decodeAudioBundle(r.files.get(audio.file)!) : null;
    };

    it("puts a lexicon-sourced clip into the unit that introduced the item", () => {
      expect([...clipsOf("u01")!.keys()].sort()).toEqual([K(1), K(2)]);
      expect([...clipsOf("u03")!.keys()]).toEqual([K(3)]);
    });

    it("puts a clip used by several units into each of them, byte for byte", () => {
      expect([...clipsOf("u12")!.keys()]).toEqual([K(2)]);
      expect([...clipsOf("u05")!.keys()]).toEqual([K(3)]);
      expect(Array.from(clipsOf("u01")!.get(K(2))!)).toEqual(Array.from(fakeClip(K(2))));
      expect(Array.from(clipsOf("u12")!.get(K(2))!)).toEqual(Array.from(fakeClip(K(2))));
    });

    it("handles checkpoint and grammar tip sources", () => {
      expect([...clipsOf("u08")!.keys()]).toEqual([K(4)]);
      expect([...clipsOf("u07")!.keys()]).toEqual([K(5)]);
    });

    it("has audio: null for a unit without clips, and counts clips", () => {
      expect(r.manifest.units.u02!.audio).toBeNull();
      expect(r.manifest.units.u01!.audio!.clips).toBe(2);
      expect(r.manifest.units.u01!.audio!.file).toMatch(/^audio\/u01\.[0-9a-f]{16}\.bin$/);
      expect(r.manifest.units.u01!.audio!.sha256).toBe(sha(r.files.get(r.manifest.units.u01!.audio!.file)!));
    });

    it("lists clips without an mp3 as missing, and clips of no unit as unassigned, without failing", () => {
      expect(r.missing).toEqual([K(8)]);
      expect(r.unassigned).toEqual([K(6), K(7)]);
      for (const unit of r.manifest.order) {
        for (const key of clipsOf(unit)?.keys() ?? []) expect([K(6), K(7), K(8)]).not.toContain(key);
      }
    });
  });
});

describe("writePacks", () => {
  const root = mkdtempSync(join(tmpdir(), "build-packs-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("writes every file, removes stale files, and leaves no temp directories", () => {
    const out = join(root, "packs");
    mkdirSync(join(out, "units"), { recursive: true });
    writeFileSync(join(out, "units", "u01.0000000000000000.json"), "stale");
    writeFileSync(join(out, "old-file.txt"), "stale");

    const built = buildPacks(input([{ key: K(1), sources: ["u01.l1#1:tile_build"] }]));
    writePacks(built, out);

    expect(existsSync(join(out, "old-file.txt"))).toBe(false);
    expect(existsSync(join(out, "units", "u01.0000000000000000.json"))).toBe(false);
    for (const [path, bytes] of built.files) expect(Buffer.from(readFileSync(join(out, path))).equals(Buffer.from(bytes))).toBe(true);
    expect(readdirSync(root)).toEqual(["packs"]);
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8")) as PackManifest;
    expect(manifest.order).toEqual(built.manifest.order);
  });

  it("gives byte-identical output directories for two runs", () => {
    const rows = [{ key: K(1), sources: ["u01.l1#1:tile_build"] }];
    writePacks(buildPacks(input(rows)), join(root, "run1"));
    writePacks(buildPacks(input(rows)), join(root, "run2"));
    expect(readFileSync(join(root, "run1", "manifest.json"))).toEqual(readFileSync(join(root, "run2", "manifest.json")));
  });
});
