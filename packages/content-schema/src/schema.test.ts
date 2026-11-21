import { describe, expect, it } from "vitest";
import { Lesson, LexiconItem } from "./schema";

const t = (ar: string, heTranslit: string) => ({ ar, heTranslit });

const validLesson = {
  id: "u01.l1",
  type: "intro",
  newItems: ["c.marhaba"],
  reviewItems: [],
  exercises: [
    { kind: "intro_card", item: "c.marhaba" },
    { kind: "listen_select", prompt: "c.marhaba", options: ["כן", "שלום"], answer: 1 },
    { kind: "read_select", prompt: t("مرحبا", "מַרְחַבַּא"), options: ["כן", "שלום"], answer: 1 },
  ],
};

describe("Lesson schema", () => {
  it("parses a valid lesson", () => {
    expect(Lesson.safeParse(validLesson).success).toBe(true);
  });

  it("rejects an unknown exercise kind", () => {
    const bad = { ...validLesson, exercises: [{ kind: "juggle", item: "x" }] };
    expect(Lesson.safeParse(bad).success).toBe(false);
  });

  it("rejects an ArText missing heTranslit", () => {
    const bad = {
      ...validLesson,
      exercises: [{ kind: "read_select", prompt: { ar: "مرحبا" }, options: ["a"], answer: 0 }],
    };
    expect(Lesson.safeParse(bad).success).toBe(false);
  });

  it("accepts audio: none on an ArText and no other audio value (ADR 0031 §4)", () => {
    const build = (audio: string) => ({ kind: "tile_build", promptHe: "x", answer: { ...t("مرحبا", "מַרְחַבַּא"), audio }, distractors: [] });
    expect(Lesson.safeParse({ ...validLesson, exercises: [build("none")] }).success).toBe(true);
    expect(Lesson.safeParse({ ...validLesson, exercises: [build("later")] }).success).toBe(false);
  });

  it("accepts a meaningHe on tip_card examples only", () => {
    const tip = { kind: "tip_card", titleHe: "סיומת", bodyHe: "גוף", examples: [{ ...t("اسمي", "אִסְמִי"), meaningHe: "השם שלי" }] };
    expect(Lesson.safeParse({ ...validLesson, exercises: [...validLesson.exercises, tip] }).success).toBe(true);
    const onPrompt = { kind: "read_select", prompt: { ...t("مرحبا", "מַרְחַבַּא"), meaningHe: "שלום" }, options: ["a", "b"], answer: 0 };
    expect(Lesson.safeParse({ ...validLesson, exercises: [onPrompt] }).success).toBe(false);
  });
});

const validItem = {
  id: "w.marhaba",
  kind: "word",
  text: t("مرحبا", "מַרְחַבַּא"),
  he: ["שלום"],
  audio: [],
  introducedIn: "u01.l1",
  reviewStatus: "draft",
};

describe("LexiconItem importance (ADR 0008 §2)", () => {
  it("is optional", () => {
    expect(LexiconItem.safeParse(validItem).success).toBe(true);
  });

  it.each([1, 2, 3, 4, 5])("accepts importance %i", (importance) => {
    const r = LexiconItem.safeParse({ ...validItem, importance });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.importance).toBe(importance);
  });

  it.each([0, 6, 2.5, -1, "2"])("rejects importance %j", (importance) => {
    expect(LexiconItem.safeParse({ ...validItem, importance }).success).toBe(false);
  });
});

describe("LexiconItem heExamples (per-example Hebrew of a ' · ' list)", () => {
  const grammar = { ...validItem, id: "g.past", kind: "grammar", text: t("أ · ب", "א · ב") };

  it("is optional, so old content and old downloaded packs still parse", () => {
    const r = LexiconItem.safeParse(grammar);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.heExamples).toBeUndefined();
  });

  it("accepts one Hebrew string per example, gender markup included", () => {
    const heExamples = ["{הוא|היא} כתב", "אתה/את כתבת"];
    const r = LexiconItem.safeParse({ ...grammar, heExamples });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.heExamples).toEqual(heExamples);
  });

  it.each([["a string", "כתבתי"], ["numbers", [1, 2]], ["null entries", [null]]])("rejects %s", (_label, heExamples) => {
    expect(LexiconItem.safeParse({ ...grammar, heExamples }).success).toBe(false);
  });
});
