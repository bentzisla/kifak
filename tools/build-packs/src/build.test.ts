import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { lessonOrder } from "@app/content-schema";
import { buildBundle } from "./build";

const bundle = buildBundle(resolve(__dirname, "../../../content"));

describe("buildBundle (real content)", () => {
  it("has u01 with 5 lessons", () => {
    const u01 = bundle.units.find((u) => u.id === "u01");
    expect(u01?.lessonsData).toHaveLength(5);
  });

  it("orders lessons from u01.l1", () => {
    expect(lessonOrder(bundle)[0]).toBe("u01.l1");
  });

  it("every lesson has exercises", () => {
    for (const u of bundle.units) for (const l of u.lessonsData) expect(l.exercises.length).toBeGreaterThan(0);
  });

  it("passes heExamples through (one Hebrew meaning per example)", () => {
    const item = bundle.lexicon["g.feel_agree"]!;
    expect(item.heExamples).toHaveLength(item.text.ar.split(" · ").length);
  });
});
