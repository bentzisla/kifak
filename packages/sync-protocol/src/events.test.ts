import { describe, expect, it } from "vitest";
import {
  AccountPrefs,
  BaselineEvent,
  CardJson,
  EventId,
  LocalDay,
  MAX_XP_PER_SESSION,
  PrefsEvent,
  ReviewEntry,
  SessionEvent,
  StepId,
  SyncEvent,
} from "./index";
import { baseline, card, ID_A, prefs, session } from "./fixtures";

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => schema.safeParse(v).success;

describe("primitives", () => {
  it("accepts a lowercase UUIDv7 and rejects other ids", () => {
    expect(ok(EventId, ID_A)).toBe(true);
    expect(ok(EventId, ID_A.toUpperCase())).toBe(false);
    expect(ok(EventId, "0199a1b2-c3d4-4e5f-8a6b-1c2d3e4f5a6b")).toBe(false); // v4
    expect(ok(EventId, "not-a-uuid")).toBe(false);
  });

  it("accepts only real calendar days", () => {
    expect(ok(LocalDay, "2026-10-05")).toBe(true);
    expect(ok(LocalDay, "2028-02-29")).toBe(true);
    expect(ok(LocalDay, "2026-02-30")).toBe(false);
    expect(ok(LocalDay, "2026-13-01")).toBe(false);
    expect(ok(LocalDay, "2026-1-5")).toBe(false);
    expect(ok(LocalDay, "2026-10-05T00:00:00Z")).toBe(false);
  });

  it("accepts lesson, checkpoint and unittest step ids only", () => {
    for (const s of ["lesson:u01.l1", "checkpoint:u05", "unittest:u08"]) expect(ok(StepId, s)).toBe(true);
    for (const s of ["lesson:U01.l1", "lesson:", "step:u01", "lesson:u01 l1", "u01.l1", "lesson:u01.l1\n"]) {
      expect(ok(StepId, s)).toBe(false);
    }
  });
});

describe("ReviewEntry", () => {
  it("accepts the optional fields and rejects bad ones", () => {
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "again", at: "2026-10-05T08:30:00Z" })).toBe(true);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "meh", at: "2026-10-05T08:30:00Z" })).toBe(false);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "hard", at: "2026-10-05T08:30:00Z", recognitionOnly: true })).toBe(true);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "hard", at: "2026-10-05T08:30:00Z", recognitionOnly: false })).toBe(false);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "good", at: "yesterday" })).toBe(false);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "good", at: "2026-10-05T08:30:00+02:00" })).toBe(false); // UTC only
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "good", at: "2026-10-05T08:30:00Z", latencyMs: -1 })).toBe(false);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "good", at: "2026-10-05T08:30:00Z", latencyMs: 1.5 })).toBe(false);
    expect(ok(ReviewEntry, { itemId: "w.x", grade: "good", at: "2026-10-05T08:30:00Z", skill: "dancing" })).toBe(false);
  });
});

describe("SessionEvent", () => {
  it("parses a valid session and a minimal one", () => {
    expect(SessionEvent.parse(session)).toEqual(session);
    const { stepId, newItems, ...minimal } = session;
    void stepId;
    void newItems;
    expect(ok(SessionEvent, { ...minimal, sessionKind: "review", completedStep: false, reviews: [] })).toBe(true);
  });

  it("rejects xp above the per-session cap", () => {
    expect(ok(SessionEvent, { ...session, xp: MAX_XP_PER_SESSION })).toBe(true);
    expect(ok(SessionEvent, { ...session, xp: MAX_XP_PER_SESSION + 1 })).toBe(false);
    expect(ok(SessionEvent, { ...session, xp: -1 })).toBe(false);
    expect(ok(SessionEvent, { ...session, xp: 10.5 })).toBe(false);
  });

  it("rejects accuracy outside 0..1", () => {
    expect(ok(SessionEvent, { ...session, accuracy: 0 })).toBe(true);
    expect(ok(SessionEvent, { ...session, accuracy: 1.01 })).toBe(false);
    expect(ok(SessionEvent, { ...session, accuracy: -0.1 })).toBe(false);
  });

  it("rejects a bad stepId, localDay, id or sessionKind", () => {
    expect(ok(SessionEvent, { ...session, stepId: "lesson:U01" })).toBe(false);
    expect(ok(SessionEvent, { ...session, localDay: "05/10/2026" })).toBe(false);
    expect(ok(SessionEvent, { ...session, id: "abc" })).toBe(false);
    expect(ok(SessionEvent, { ...session, sessionKind: "exam" })).toBe(false);
  });

  it("caps the reviews at 300", () => {
    const review = session.reviews[0]!;
    expect(ok(SessionEvent, { ...session, reviews: Array.from({ length: 300 }, () => review) })).toBe(true);
    expect(ok(SessionEvent, { ...session, reviews: Array.from({ length: 301 }, () => review) })).toBe(false);
  });

  it("strips unknown keys instead of storing them", () => {
    const parsed = SessionEvent.parse({ ...session, surprise: "x" });
    expect("surprise" in parsed).toBe(false);
  });
});

describe("CardJson", () => {
  it("accepts a scheduler card and a never-reviewed one", () => {
    expect(ok(CardJson, card)).toBe(true);
    expect(ok(CardJson, { ...card, state: 0, reps: 0, last_review: null })).toBe(true);
  });

  it("rejects a bad state, a missing field or a bad date", () => {
    expect(ok(CardJson, { ...card, state: 4 })).toBe(false);
    expect(ok(CardJson, { ...card, due: "tomorrow" })).toBe(false);
    expect(ok(CardJson, { ...card, reps: -1 })).toBe(false);
    const { stability, ...missing } = card;
    void stability;
    expect(ok(CardJson, missing)).toBe(false);
    expect(ok(CardJson, { ...card, difficulty: Number.NaN })).toBe(false);
  });
});

describe("BaselineEvent", () => {
  it("parses a full baseline and one with only the required fields", () => {
    expect(BaselineEvent.parse(baseline)).toEqual(baseline);
    const { lessonBest, streak, ...required } = baseline;
    void lessonBest;
    void streak;
    expect(ok(BaselineEvent, required)).toBe(true);
  });

  it("rejects a bad card, step id, day key or negative xp", () => {
    expect(ok(BaselineEvent, { ...baseline, cards: { "w.x": { ...card, state: 9 } } })).toBe(false);
    expect(ok(BaselineEvent, { ...baseline, completedSteps: ["lesson:U1"] })).toBe(false);
    expect(ok(BaselineEvent, { ...baseline, xpByDay: { "5 Oct": 10 } })).toBe(false);
    expect(ok(BaselineEvent, { ...baseline, xpByDay: { "2026-10-05": -5 } })).toBe(false);
    expect(ok(BaselineEvent, { ...baseline, streak: { current: 1, longest: 2, lastDay: "soon" } })).toBe(false);
    expect(ok(BaselineEvent, { ...baseline, streak: { current: 0, longest: 0, lastDay: null } })).toBe(true);
    expect(ok(BaselineEvent, { ...baseline, lessonBest: { "u01.l1": { bestAccuracy: 2, completedAt: "2026-10-05T08:30:00Z" } } })).toBe(false);
  });
});

describe("AccountPrefs and PrefsEvent", () => {
  const full = { addressGender: "m", includeSection0: true, dailyGoalMinutes: 10, translit: null, speechCheck: false };

  it("accepts the full prefs, with and without the optional fields", () => {
    expect(ok(AccountPrefs, full)).toBe(true);
    expect(ok(AccountPrefs, { ...full, name: "בן", challenge: "adaptive", translit: true })).toBe(true);
  });

  it("rejects an off-list goal, a long name, a bad gender or challenge", () => {
    expect(ok(AccountPrefs, { ...full, dailyGoalMinutes: 7 })).toBe(false);
    expect(ok(AccountPrefs, { ...full, name: "x".repeat(41) })).toBe(false);
    expect(ok(AccountPrefs, { ...full, addressGender: "x" })).toBe(false);
    expect(ok(AccountPrefs, { ...full, challenge: "brutal" })).toBe(false);
  });

  it("lets a prefs event carry only the changed fields", () => {
    expect(PrefsEvent.parse(prefs)).toEqual(prefs);
    expect(ok(PrefsEvent, { ...prefs, values: {} })).toBe(true);
    expect(ok(PrefsEvent, { ...prefs, values: { dailyGoalMinutes: 99 } })).toBe(false);
    expect(ok(PrefsEvent, { ...prefs, updatedAt: undefined })).toBe(false);
  });
});

describe("SyncEvent union", () => {
  it("discriminates on type", () => {
    expect(SyncEvent.parse(session).type).toBe("session");
    expect(SyncEvent.parse(baseline).type).toBe("baseline");
    expect(SyncEvent.parse(prefs).type).toBe("prefs");
  });

  it("rejects an unknown or missing type, and fields from the wrong variant", () => {
    expect(ok(SyncEvent, { ...session, type: "friend" })).toBe(false);
    const { type, ...noType } = session;
    void type;
    expect(ok(SyncEvent, noType)).toBe(false);
    expect(ok(SyncEvent, { ...session, type: "prefs" })).toBe(false); // session fields, no updatedAt/values
    expect(ok(SyncEvent, { ...session, xp: 51 })).toBe(false);
  });
});
