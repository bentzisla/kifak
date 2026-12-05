import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { lessonOrder } from "@app/content-schema";
import { buildBundle, readLevelVocab } from "./build";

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
