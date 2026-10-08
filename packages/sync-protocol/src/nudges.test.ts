import { describe, expect, it } from "vitest";
import {
  CreateNudgeResponse,
  MAX_NUDGE_TEXT,
  NUDGE_TEMPLATE_IDS,
  NudgeRequest,
  NudgeRow,
  NudgesResponse,
  NudgesSeenRequest,
  NudgeTemplate,
} from "./index";

const ok = (schema: { safeParse(v: unknown): { success: boolean } }, v: unknown) => schema.safeParse(v).success;
const ID = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";
const base = { userId: ID, template: "wake_up", today: "2026-10-14" };

describe("NudgeRequest", () => {
  it("accepts each of the six templates without text", () => {
    expect(NUDGE_TEMPLATE_IDS).toHaveLength(6);
    for (const template of NUDGE_TEMPLATE_IDS) expect(ok(NudgeRequest, { ...base, template }), template).toBe(true);
  });

  it("is custom if and only if there is text", () => {
    expect(ok(NudgeRequest, { ...base, template: "custom", text: "יאללה" })).toBe(true);
    expect(ok(NudgeRequest, { ...base, template: "custom" })).toBe(false);
    expect(ok(NudgeRequest, { ...base, template: "wake_up", text: "יאללה" })).toBe(false);
  });

  it("limits the text to one non-empty line of at most 80 characters", () => {
    const custom = (text: string) => ({ ...base, template: "custom", text });
    expect(ok(NudgeRequest, custom("x".repeat(MAX_NUDGE_TEXT)))).toBe(true);
    expect(ok(NudgeRequest, custom("x".repeat(MAX_NUDGE_TEXT + 1)))).toBe(false);
    expect(ok(NudgeRequest, custom(""))).toBe(false);
    expect(ok(NudgeRequest, custom("a\nb"))).toBe(false);
    expect(ok(NudgeRequest, custom("a\rb"))).toBe(false);
  });

  it("needs a user id, a known template and a local day", () => {
    expect(ok(NudgeRequest, { ...base, userId: "u1" })).toBe(false);
    expect(ok(NudgeRequest, { ...base, template: "hello" })).toBe(false);
    expect(ok(NudgeRequest, { ...base, today: "14/10/2026" })).toBe(false);
    expect(ok(NudgeRequest, { userId: ID, template: "wake_up" })).toBe(false);
  });
});

describe("nudge responses", () => {
  const from = { id: ID, displayName: "דנה", handle: "dana_k", avatarUrl: null };
  const row = { id: "n1", from, template: "coffee", text: null, createdAt: "2026-10-14T09:00:00.000Z" };

  it("parses the create response, a row and the list", () => {
    expect(ok(CreateNudgeResponse, { id: "n1" })).toBe(true);
    expect(ok(CreateNudgeResponse, { id: "" })).toBe(false);
    expect(ok(NudgeRow, row)).toBe(true);
    expect(ok(NudgeRow, { ...row, template: "custom", text: "יאללה" })).toBe(true);
    expect(ok(NudgesResponse, { nudges: [row] })).toBe(true);
    expect(ok(NudgesResponse, { nudges: [] })).toBe(true);
    expect(ok(NudgeTemplate, "custom")).toBe(true);
    expect(ok(NudgeTemplate, "other")).toBe(false);
  });

  it("carries no XP anywhere", () => {
    expect(Object.keys(NudgeRow.shape).filter((k) => /xp/i.test(k))).toEqual([]);
  });

  it("validates the seen request: 1 to 50 ids", () => {
    expect(ok(NudgesSeenRequest, { ids: ["a"] })).toBe(true);
    expect(ok(NudgesSeenRequest, { ids: [] })).toBe(false);
    expect(ok(NudgesSeenRequest, { ids: Array.from({ length: 50 }, (_, i) => `n${i}`) })).toBe(true);
    expect(ok(NudgesSeenRequest, { ids: Array.from({ length: 51 }, (_, i) => `n${i}`) })).toBe(false);
    expect(ok(NudgesSeenRequest, { ids: [""] })).toBe(false);
    expect(ok(NudgesSeenRequest, { ids: ["x".repeat(64)] })).toBe(true);
    expect(ok(NudgesSeenRequest, { ids: ["x".repeat(65)] })).toBe(false);
  });
});
