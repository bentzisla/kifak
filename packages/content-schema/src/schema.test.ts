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
