import { describe, expect, it } from "vitest";
import {
  AcceptInviteResponse,
  BlocksResponse,
  ClientStats,
  CreateInviteResponse,
  FollowersResponse,
  FollowingResponse,
  FollowResponse,
  FriendRow,
  INVITE_CODE_ALPHABET,
  INVITE_CODE_LENGTH,
  InviteCode,
  InviteInfoResponse,
  normalizeHandle,
  ReportRequest,
  SearchResponse,
  UpdateMeRequest,
  UserId,
  UserSummary,
  validateHandle,
} from "./index";

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => schema.safeParse(v).success;
const ID = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";

const friend = {
  id: ID,
  displayName: "דנה",
  handle: "dana_k",
  avatarUrl: null,
  streakCurrent: 12,
  lastActiveDay: "2026-10-14",
  weekDaysMask: 0b0001011,
  weekStart: "2026-10-11",
  strengthenedWeek: 7,
  currentStepId: "lesson:u07.l3",
  completedLessons: 41,
};

describe("validateHandle", () => {
  it("accepts Latin handles and stores them lower-case", () => {
    expect(validateHandle("dana_k")).toEqual({ ok: true, handle: "dana_k" });
    expect(validateHandle("  Dana_K  ")).toEqual({ ok: true, handle: "dana_k" });
    expect(validateHandle("a1_")).toEqual({ ok: true, handle: "a1_" });
    expect(validateHandle("a".repeat(20))).toEqual({ ok: true, handle: "a".repeat(20) });
  });

  it("accepts Hebrew-only handles as they are", () => {
    expect(validateHandle("דנה")).toEqual({ ok: true, handle: "דנה" });
    expect(validateHandle("ש".repeat(20))).toEqual({ ok: true, handle: "ש".repeat(20) });
  });

  it("explains what is wrong", () => {
    const reason = (s: string) => {
      const r = validateHandle(s);
      return r.ok ? "ok" : r.reason;
    };
    expect(reason("ab")).toBe("short");
    expect(reason("")).toBe("short");
    expect(reason("דנ")).toBe("short");
    expect(reason("a".repeat(21))).toBe("long");
    expect(reason("ש".repeat(21))).toBe("long");
    expect(reason("dana k")).toBe("chars");
    expect(reason("dana-k")).toBe("chars");
    expect(reason("dana@k")).toBe("chars");
    expect(reason("1dana")).toBe("chars"); // must start with a letter
    expect(reason("_dana")).toBe("chars");
    expect(reason("דנהַ")).toBe("chars"); // niqqud
    expect(reason("danaé")).toBe("chars");
    expect(reason("ｄａｎａ")).toBe("chars"); // full-width letters are not Latin letters here
    expect(reason("😀dana")).toBe("chars");
    expect(reason("דנהdana")).toBe("mixed");
    expect(reason("דנה_1")).toBe("mixed");
  });

  it("lower-cases only through the one normalisation, so the Kelvin sign cannot spoof a name", () => {
    // U+212A lower-cases to an ordinary k, and the stored result is the plain ASCII one.
    expect(validateHandle("Kim")).toEqual({ ok: true, handle: "kim" });
    expect(normalizeHandle("  DANA ")).toBe("dana");
  });
});

describe("ids and codes", () => {
  it("only accepts UUID-shaped user ids", () => {
    expect(ok(UserId, ID)).toBe(true);
    // F11: new accounts get random (v4) ids, older ones have v7 ids; both are user ids, whatever the version nibble.
    expect(ok(UserId, "6a12cef5-5a67-4ba9-8693-8f07e9b9d828")).toBe(true);
    for (const version of "1234567") expect(ok(UserId, `6a12cef5-5a67-${version}ba9-8693-8f07e9b9d828`), version).toBe(true);
    for (const bad of ["", "u1", "../etc", ID.toUpperCase(), `${ID} `, "x".repeat(200)]) expect(ok(UserId, bad)).toBe(false);
  });

  it("has an unambiguous invite alphabet", () => {
    expect(INVITE_CODE_ALPHABET).not.toMatch(/[01ILO]/);
    expect(new Set(INVITE_CODE_ALPHABET).size).toBe(INVITE_CODE_ALPHABET.length);
    expect(ok(InviteCode, "A".repeat(INVITE_CODE_LENGTH))).toBe(true);
    for (const bad of ["a".repeat(10), "A".repeat(9), "A".repeat(11), "0".repeat(10), "AAAAAAAAA!"]) expect(ok(InviteCode, bad)).toBe(false);
  });
});

describe("friend payloads", () => {
  it("a friend row has no XP field of any kind", () => {
    expect(FriendRow.parse(friend)).toEqual(friend);
    expect(Object.keys(FriendRow.shape).filter((k) => /xp/i.test(k))).toEqual([]);
  });

  it("rejects an out-of-range week mask", () => {
    expect(ok(FriendRow, { ...friend, weekDaysMask: 128 })).toBe(false);
    expect(ok(FriendRow, { ...friend, weekDaysMask: -1 })).toBe(false);
    expect(ok(FriendRow, { ...friend, weekDaysMask: 127 })).toBe(true);
  });

  it("parses every response shape", () => {
    expect(ok(FollowingResponse, { following: [friend], requests: [{ id: ID, displayName: "שרה", handle: null }], followersCount: 3 })).toBe(true);
    expect(ok(FollowersResponse, { followers: [{ id: ID, displayName: "x", handle: "xyz", avatarUrl: null }] })).toBe(true);
    expect(ok(BlocksResponse, { blocked: [] })).toBe(true);
    expect(ok(SearchResponse, { users: [{ id: ID, displayName: "x", handle: "xyz", relation: "follows_you", private: false }] })).toBe(true);
    expect(ok(SearchResponse, { users: [{ id: ID, displayName: "x", handle: "xyz", relation: "self", private: false }] })).toBe(false);
    expect(ok(FollowResponse, { relation: "requested" })).toBe(true);
    expect(ok(FollowResponse, { relation: "none" })).toBe(false);
    expect(ok(CreateInviteResponse, { code: "ABCDEFGHJK", url: "https://x.test/i/ABCDEFGHJK" })).toBe(true);
    expect(ok(InviteInfoResponse, { inviter: { id: ID, displayName: "x", handle: null }, relation: "self" })).toBe(true);
    expect(ok(AcceptInviteResponse, { userId: ID, relation: "following" })).toBe(true);
  });

  it("tells a full summary from a locked one by `locked`", () => {
    const full = { ...friend, relation: "following", locked: false, private: false, streakLongest: 30, totalXp: 4210 };
    const locked = { id: ID, displayName: "x", handle: "xyz", relation: "requested", locked: true, private: true };
    expect(UserSummary.parse(full)).toMatchObject({ locked: false, totalXp: 4210 });
    expect(UserSummary.parse(locked)).toEqual(locked);
    expect(ok(UserSummary, { ...locked, locked: false })).toBe(false); // a locked body cannot pose as a full one
    expect(ok(UserSummary, { ...full, relation: "self" })).toBe(true);
    expect(ok(UserSummary, { ...locked, relation: "self" })).toBe(false);
  });

  it("carries the 30-day activity as local days, optional so an older server still parses", () => {
    const full = { ...friend, relation: "following", locked: false, private: false, streakLongest: 30, totalXp: 4210 };
    expect(UserSummary.parse(full)).not.toHaveProperty("activity30"); // an older server leaves it out
    expect(UserSummary.parse({ ...full, activity30: [] })).toMatchObject({ activity30: [] });
    const days = ["2026-09-15", "2026-10-12", "2026-10-14"];
    expect(UserSummary.parse({ ...full, activity30: days })).toMatchObject({ activity30: days });
    expect(ok(UserSummary, { ...full, activity30: ["2026-9-15"] })).toBe(false); // not a local day
    expect(ok(UserSummary, { ...full, activity30: ["2026-10-14", 5] })).toBe(false);
    expect(ok(UserSummary, { ...full, activity30: Array.from({ length: 31 }, (_, i) => `2026-09-${String((i % 28) + 1).padStart(2, "0")}`) })).toBe(false); // 30 days at most
    // A locked summary has no stats at all, the chart included: an unknown key is dropped, not exposed.
    const locked = { id: ID, displayName: "x", handle: "xyz", relation: "requested", locked: true, private: true };
    expect(UserSummary.parse({ ...locked, activity30: days })).not.toHaveProperty("activity30");
  });

  it("carries the last seven days with XP and session counts, optional, at most 7", () => {
    const full = { ...friend, relation: "following", locked: false, private: false, streakLongest: 30, totalXp: 4210 };
    expect(UserSummary.parse(full)).not.toHaveProperty("recentDays"); // an older server leaves it out
    const recent = [{ d: "2026-10-13", xp: 20, n: 1 }, { d: "2026-10-14", xp: 35, n: 3 }];
    expect(UserSummary.parse({ ...full, recentDays: recent })).toMatchObject({ recentDays: recent });
    expect(UserSummary.parse({ ...full, recentDays: [] })).toMatchObject({ recentDays: [] });
    expect(ok(UserSummary, { ...full, recentDays: [{ d: "2026-10-13", xp: -1, n: 1 }] })).toBe(false);
    expect(ok(UserSummary, { ...full, recentDays: [{ d: "2026-10-13", xp: 1 }] })).toBe(false);
    expect(ok(UserSummary, { ...full, recentDays: [{ d: "13/10", xp: 1, n: 1 }] })).toBe(false);
    expect(ok(UserSummary, { ...full, recentDays: Array.from({ length: 8 }, (_, i) => ({ d: `2026-10-0${i + 1}`, xp: 1, n: 1 })) })).toBe(false);
    const locked = { id: ID, displayName: "x", handle: "xyz", relation: "requested", locked: true, private: true };
    expect(UserSummary.parse({ ...locked, recentDays: recent })).not.toHaveProperty("recentDays");
  });

  it("marks a mutual friend row, optional so an older server still parses", () => {
    expect(FriendRow.parse(friend)).not.toHaveProperty("mutual");
    expect(FriendRow.parse({ ...friend, mutual: true })).toMatchObject({ mutual: true });
    expect(ok(FriendRow, { ...friend, mutual: "yes" })).toBe(false);
  });
});

describe("requests", () => {
  it("bounds a report", () => {
    expect(ok(ReportRequest, { userId: ID, reason: "handle" })).toBe(true);
    expect(ok(ReportRequest, { userId: ID, reason: "other", note: "x".repeat(300) })).toBe(true);
    expect(ok(ReportRequest, { userId: ID, reason: "other", note: "x".repeat(301) })).toBe(false);
    expect(ok(ReportRequest, { userId: ID, reason: "spam" })).toBe(false);
    expect(ok(ReportRequest, { userId: "u1", reason: "name" })).toBe(false);
  });

  it("PATCH /v1/me takes the profile switches and nothing else matters", () => {
    expect(UpdateMeRequest.parse({ handle: "Dana_K", visibility: "private", searchable: false, isAdmin: true })).toEqual({
      handle: "Dana_K",
      visibility: "private",
      searchable: false,
    });
    expect(ok(UpdateMeRequest, { visibility: "public" })).toBe(false);
    expect(ok(UpdateMeRequest, { searchable: "yes" })).toBe(false);
    expect(ok(UpdateMeRequest, { handle: "x".repeat(65) })).toBe(false);
    expect(ok(UpdateMeRequest, {})).toBe(true);
  });

  it("clientStats takes an optional completedLessons (additive)", () => {
    const cs = { learnedItems: 14, strengthenedWeek: 6, currentStepId: "lesson:u01.l2" };
    expect(ClientStats.parse(cs)).toEqual(cs);
    expect(ClientStats.parse({ ...cs, completedLessons: 12 }).completedLessons).toBe(12);
    for (const bad of [-1, 1.5, 10_001]) expect(ok(ClientStats, { ...cs, completedLessons: bad })).toBe(false);
  });
});
