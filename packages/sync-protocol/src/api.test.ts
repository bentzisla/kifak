import { describe, expect, it } from "vitest";
import {
  ApiError,
  AuthResponse,
  ClientStats,
  GoogleAuthRequest,
  MAX_PULL_EVENTS,
  MAX_PUSH_EVENTS,
  MAX_SESSIONS_PER_DAY,
  MeResponse,
  PublicUser,
  RefreshRequest,
  SYNC_SCHEMA_VERSION,
  SyncRequest,
  SyncRequestEnvelope,
  SyncResponse,
  UpdateMeRequest,
  UserStats,
} from "./index";
import { AT, baseline, ID_A, prefs, session, stats } from "./fixtures";

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => schema.safeParse(v).success;

const user = { id: "u_1", displayName: "Dana", handle: "dana", avatarUrl: null, createdAt: AT };

describe("constants", () => {
  it("keeps the agreed limits", () => {
    expect(SYNC_SCHEMA_VERSION).toBe(1);
    expect(MAX_PUSH_EVENTS).toBe(200);
    expect(MAX_PULL_EVENTS).toBe(500);
    expect(MAX_SESSIONS_PER_DAY).toBe(40);
  });
});

describe("SyncRequest", () => {
  const req = { deviceId: "dev-1", schemaVersion: 1, cursor: null, push: [session, baseline, prefs] };

  it("parses a request with mixed events and a cursor", () => {
    expect(ok(SyncRequest, req)).toBe(true);
    expect(ok(SyncRequest, { ...req, cursor: "123", push: [] })).toBe(true);
  });

  it("caps push at 200 and deviceId at 64 characters", () => {
    expect(ok(SyncRequest, { ...req, push: Array.from({ length: 200 }, () => session) })).toBe(true);
    expect(ok(SyncRequest, { ...req, push: Array.from({ length: 201 }, () => session) })).toBe(false);
    expect(ok(SyncRequest, { ...req, deviceId: "d".repeat(65) })).toBe(false);
    expect(ok(SyncRequest, { ...req, deviceId: "" })).toBe(false);
  });

  it("rejects an invalid event inside push", () => {
    expect(ok(SyncRequest, { ...req, push: [{ ...session, xp: 51 }] })).toBe(false);
    expect(ok(SyncRequest, { ...req, cursor: undefined })).toBe(false);
  });

  it("takes optional clientStats and rejects out-of-range ones", () => {
    const cs = { learnedItems: 14, strengthenedWeek: 6, currentStepId: "lesson:u01.l2" };
    expect(ok(SyncRequest, req)).toBe(true); // an older client omits it
    expect(SyncRequest.parse({ ...req, clientStats: cs }).clientStats).toEqual(cs);
    expect(SyncRequestEnvelope.parse({ ...req, clientStats: cs }).clientStats).toEqual(cs);
    expect(ok(ClientStats, { ...cs, currentStepId: null })).toBe(true);
    for (const bad of [
      { ...cs, learnedItems: -1 },
      { ...cs, learnedItems: 1.5 },
      { ...cs, strengthenedWeek: 100_001 },
      { ...cs, currentStepId: "unit-1" },
      { learnedItems: 1, strengthenedWeek: 1 },
    ]) {
      expect(ok(ClientStats, bad)).toBe(false);
      expect(ok(SyncRequest, { ...req, clientStats: bad })).toBe(false);
    }
  });

  it("envelope accepts a bad event so the server can reject it individually", () => {
    const bad = { ...session, xp: 51 };
    const parsed = SyncRequestEnvelope.parse({ ...req, push: [session, bad] });
    expect(parsed.push).toHaveLength(2);
    expect(ok(SyncRequestEnvelope, { ...req, push: Array.from({ length: 201 }, () => bad) })).toBe(false);
  });
});

describe("UserStats and SyncResponse", () => {
  it("parses stats, including a brand-new learner", () => {
    expect(UserStats.parse(stats)).toEqual(stats);
    expect(ok(UserStats, { ...stats, lastActiveDay: null, currentStepId: null })).toBe(true);
  });

  it("rejects negative counters and bad days", () => {
    expect(ok(UserStats, { ...stats, totalXp: -1 })).toBe(false);
    expect(ok(UserStats, { ...stats, weekStart: "Monday" })).toBe(false);
    expect(ok(UserStats, { ...stats, currentStepId: "unit-1" })).toBe(false);
  });

  const res = { accepted: [ID_A], rejected: [{ id: "x", reason: "xp over the cap" }], pull: [session, prefs], cursor: "42", hasMore: false, stats };

  it("parses a response and rejects a malformed one", () => {
    expect(SyncResponse.parse(res)).toEqual(res);
    expect(ok(SyncResponse, { ...res, hasMore: "no" })).toBe(false);
    expect(ok(SyncResponse, { ...res, accepted: ["not-a-uuid"] })).toBe(false);
    expect(ok(SyncResponse, { ...res, pull: [{ type: "session" }] })).toBe(false);
  });
});

describe("auth shapes", () => {
  it("parses the Google auth request", () => {
    expect(ok(GoogleAuthRequest, { idToken: "a.b.c" })).toBe(true);
    expect(ok(GoogleAuthRequest, { idToken: "a.b.c", deviceLabel: "Pixel 8" })).toBe(true);
    expect(ok(GoogleAuthRequest, { idToken: "" })).toBe(false);
    expect(ok(GoogleAuthRequest, {})).toBe(false);
  });

  it("parses the auth response and the refresh request", () => {
    const auth = { accessToken: "jwt", accessTokenExpiresAt: AT, refreshToken: "r", user };
    expect(AuthResponse.parse(auth)).toEqual(auth);
    expect(ok(AuthResponse, { ...auth, accessTokenExpiresAt: "in an hour" })).toBe(false);
    expect(ok(RefreshRequest, { refreshToken: "r" })).toBe(true);
    expect(ok(RefreshRequest, {})).toBe(false);
  });

  it("keeps the email out of PublicUser", () => {
    expect(ok(PublicUser, user)).toBe(true);
    expect("email" in PublicUser.parse({ ...user, email: "a@b.c" })).toBe(false);
    expect(ok(PublicUser, { ...user, handle: undefined })).toBe(false); // null, not missing
  });

  it("requires the private fields on MeResponse", () => {
    const me = { user: { ...user, email: "dana@example.com", visibility: "followers", searchable: true } };
    expect(MeResponse.parse(me)).toEqual(me);
    expect(ok(MeResponse, { user: { ...me.user, visibility: "public" } })).toBe(false);
    expect(ok(MeResponse, { user })).toBe(false);
  });

  it("trims and bounds the display name on PATCH /v1/me", () => {
    expect(UpdateMeRequest.parse({ displayName: "  Dana  " })).toEqual({ displayName: "Dana" });
    expect(UpdateMeRequest.parse({})).toEqual({});
    expect(UpdateMeRequest.parse({ displayName: "x".repeat(40) }).displayName).toHaveLength(40);
    expect(ok(UpdateMeRequest, { displayName: "x".repeat(41) })).toBe(false);
    expect(ok(UpdateMeRequest, { displayName: "   " })).toBe(false);
    expect(ok(UpdateMeRequest, { displayName: 5 })).toBe(false);
    // unknown keys are stripped, so a body cannot set the id or the email (the handle and the privacy switches are fields now)
    expect(UpdateMeRequest.parse({ displayName: "Dana", id: "x", email: "a@b.c", handle: "dana" })).toEqual({ displayName: "Dana", handle: "dana" });
    expect(UpdateMeRequest.parse({ displayName: "Dana", id: "x", email: "a@b.c" })).toEqual({ displayName: "Dana" });
  });

  it("parses the error body", () => {
    expect(ok(ApiError, { error: { code: "not_found", message: "Not found" } })).toBe(true);
    expect(ok(ApiError, { error: "boom" })).toBe(false);
  });
});
