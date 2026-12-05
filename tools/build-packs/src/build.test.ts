import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { lessonOrder } from "@app/content-schema";
import { buildBundle, readLevelVocab, readSpeakingGoals } from "./build";

const bundle = buildBundle(resolve(__dirname, "../../../content"));

describe("buildBundle (real content)", () => {
  it("has u01 with its 5 lessons and the catch-up lessons l6-l8 (ADR 0023)", () => {
    const u01 = bundle.units.find((u) => u.id === "u01");
    expect(u01?.lessonsData.map((l) => l.id)).toEqual(["u01.l1", "u01.l2", "u01.l3", "u01.l4", "u01.l5", "u01.l6", "u01.l7", "u01.l8"]);
  });

  it("orders lessons from u00.l1 (Section 0), then the reading units, then u01.l1", () => {
    expect(lessonOrder(bundle).slice(0, 28)).toEqual(["u00.l1", "u00.l2", "u00.l3", "r01.l1", "r01.l2", "r01.l3", "r01.l4", "r02.l1", "r02.l2", "r02.l3", "r02.l4", "r03.l1", "r03.l2", "r03.l3", "r03.l4", "r04.l1", "r04.l2", "r04.l3", "r04.l4", "r05.l1", "r05.l2", "r05.l3", "r05.l4", "r06.l1", "r06.l2", "r06.l3", "r06.l4", "u01.l1"]);
  });

  it("every lesson has exercises", () => {
    for (const u of bundle.units) for (const l of u.lessonsData) expect(l.exercises.length).toBeGreaterThan(0);
  });

  it("passes heExamples through (one Hebrew meaning per example)", () => {
    const item = bundle.lexicon["g.feel_agree"]!;
    expect(item.heExamples).toHaveLength(item.text.ar.split(" · ").length);
  });
});

describe("readLevelVocab", () => {
  it("leaves extension words out, so a level is proven on its core words (ADR 0035 §4)", () => {
    const dir = mkdtempSync(join(tmpdir(), "level-vocab-"));
    try {
      mkdirSync(join(dir, "reference"));
      writeFileSync(
        join(dir, "reference", "level-vocab.yaml"),
        [
          "verifiable: [A1]",
          "words:",
          "  - { level: A1, ar: السلام, he: שלום, items: [w.salam] }",
          "  - { level: A1, ar: هدول, he: אלה, catchUp: u01 }",
          "  - { level: A1, ar: جوز, he: אגוזים, items: [w.joz], extra: true }",
          "  - { level: A1, ar: متحف, he: מוזיאון, extra: true }",
          "",
        ].join("\n"),
      );
      expect(readLevelVocab(dir)).toEqual({
        verifiable: ["A1"],
        words: [
          { level: "A1", items: ["w.salam"] },
          { level: "A1", items: [] },
        ],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("extension lessons and speaking goals (ADR 0035 §3, ADR 0036)", () => {
  it("compiles a unit's extras into extrasData, off the path, and reads the goals file", () => {
    const dir = mkdtempSync(join(tmpdir(), "extras-"));
    try {
      cpSync(resolve(__dirname, "../../../content"), dir, { recursive: true });
      const unitFile = join(dir, "units", "u01-greetings", "unit.yaml");
      writeFileSync(unitFile, readFileSync(unitFile, "utf8").replace("- l8\ncheckpoint:", "extras:\n- l8\ncheckpoint:"));
      writeFileSync(
        join(dir, "reference", "speaking-goals.yaml"),
        ["goals:", "  - { id: a1.greet, level: A1, he: לברך ולשאול מה שלום, units: [u01], checkpoint: u01, say: [c.kifak] }", ""].join("\n"),
      );
      const built = buildBundle(dir);
      const u01 = built.units.find((u) => u.id === "u01")!;
      expect(u01.lessonsData.map((l) => l.id)).not.toContain("u01.l8");
      expect(u01.extrasData?.map((l) => l.id)).toEqual(["u01.l8"]);
      expect(lessonOrder(built)).not.toContain("u01.l8");
      expect(built.speakingGoals).toEqual([{ id: "a1.greet", level: "A1", he: "לברך ולשאול מה שלום", units: ["u01"], checkpoint: "u01", say: ["c.kifak"] }]);
      expect(readSpeakingGoals(dir)).toEqual(built.speakingGoals);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("leaves extrasData and speakingGoals out when there are none", () => {
    const dir = mkdtempSync(join(tmpdir(), "no-goals-"));
    try {
      expect(readSpeakingGoals(dir)).toBeUndefined();
      expect(bundle.units.every((u) => u.extrasData === undefined || u.extrasData.length > 0)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
