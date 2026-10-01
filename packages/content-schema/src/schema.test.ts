import { describe, expect, it } from "vitest";
import { Lesson } from "./schema";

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
