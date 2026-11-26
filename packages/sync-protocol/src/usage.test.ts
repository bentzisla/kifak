import { describe, expect, it } from "vitest";
import { MAX_USAGE_BODY_BYTES, MAX_USAGE_DAYS, MAX_USAGE_KINDS_PER_DAY, MAX_USAGE_LESSONS_PER_DAY, UsageBatch } from "./index";

const day = {
  day: "2026-11-21",
  lessons: [
    { lessonId: "u03.l2", completed: true, activeSeconds: 312, firstTryShare: 0.85 },
    { lessonId: "r01.l2", completed: false, leftAt: 4 },
  ],
  kinds: [{ kind: "tile_build", count: 6, medianSeconds: 8.4, skipped: 0 }, { kind: "speak", count: 0, skipped: 3 }],
  lessonsDone: 1,
  reviews: 2,
  goalMet: true,
};
const batch = { analyticsId: "0123456789abcdef0123456789abcdef", appVersion: "1.10.65", platform: "android", contentSchemaVersion: 6, days: [day] };
const ok = (v: unknown) => UsageBatch.safeParse(v).success;

describe("UsageBatch", () => {
  it("accepts a usual batch and an empty day", () => {
    expect(ok(batch)).toBe(true);
    expect(ok({ ...batch, days: [{ ...day, lessons: [], kinds: [] }] })).toBe(true);
  });

  it("has no room for anything personal: unknown fields are refused at every level", () => {
    expect(ok({ ...batch, userId: "u1" })).toBe(false);
    expect(ok({ ...batch, email: "a@example.com" })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, note: "hi" }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, lessons: [{ ...day.lessons[0], answer: "مرحبا" }] }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, kinds: [{ ...day.kinds[0], deviceId: "x" }] }] })).toBe(false);
  });

  it("takes only closed patterns in its strings, so free text cannot travel in one", () => {
    expect(ok({ ...batch, analyticsId: "0123456789ABCDEF0123456789abcdef" })).toBe(false);
    expect(ok({ ...batch, analyticsId: "018f6b3e-7c1a-7b2d-9e4f-0123456789ab" })).toBe(false);
    expect(ok({ ...batch, appVersion: "1.10.65 (Dana's phone)" })).toBe(false);
    expect(ok({ ...batch, platform: "windows" })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, lessons: [{ lessonId: "my name is Dana", completed: true }] }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, kinds: [{ kind: "שלום", count: 1, skipped: 0 }] }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, day: "2026-02-30" }] })).toBe(false);
  });

  it("bounds every number and list", () => {
    expect(ok({ ...batch, days: [] })).toBe(false);
    expect(ok({ ...batch, days: Array.from({ length: MAX_USAGE_DAYS + 1 }, () => day) })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, lessons: Array.from({ length: MAX_USAGE_LESSONS_PER_DAY + 1 }, () => day.lessons[0]) }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, kinds: Array.from({ length: MAX_USAGE_KINDS_PER_DAY + 1 }, () => day.kinds[0]) }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, lessons: [{ lessonId: "u01.l1", completed: true, activeSeconds: 14_401 }] }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, lessons: [{ lessonId: "u01.l1", completed: true, firstTryShare: 1.2 }] }] })).toBe(false);
    expect(ok({ ...batch, days: [{ ...day, reviews: -1 }] })).toBe(false);
  });

  it("a maximal batch fits the body limit", () => {
    const full = {
      ...batch,
      days: Array.from({ length: MAX_USAGE_DAYS }, () => ({
        ...day,
        lessons: Array.from({ length: MAX_USAGE_LESSONS_PER_DAY }, () => ({ lessonId: "u100.abcdefghijklmnopqrstuvwx", completed: false, leftAt: 200, activeSeconds: 14_400 })),
        kinds: Array.from({ length: MAX_USAGE_KINDS_PER_DAY }, () => ({ kind: "a".repeat(32), count: 10_000, medianSeconds: 3599.9, skipped: 10_000 })),
      })),
    };
    expect(ok(full)).toBe(true);
    expect(JSON.stringify(full).length).toBeLessThan(MAX_USAGE_BODY_BYTES);
  });
});
