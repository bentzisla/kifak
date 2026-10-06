import { ApiError, MeResponse } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { isBlockedHandle } from "../src/friends/handleBlocklist";
import { client, clock, T0 } from "./helpers";
import { follow, followRow, freshHandle, getMe, person } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0;
});

const errorOf = (r: { json: <T>() => T }) => ApiError.parse(r.json()).error;
const storedHandle = async (userId: string) => (await env.DB.prepare("SELECT handle FROM users WHERE id = ?").bind(userId).first<{ handle: string | null }>())?.handle;

describe("PATCH /v1/me handle", () => {
  it("stores a Latin handle lower-case and answers with it", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.send("PATCH", "/v1/me", { handle: "  Dana_K  " }, a.bearer);
    expect(res.status).toBe(200);
    expect(MeResponse.parse(res.json()).user.handle).toBe("dana_k");
    expect(await storedHandle(a.user.id)).toBe("dana_k");
    expect((await getMe(c, { ...a, id: a.user.id, email: "" })).user.handle).toBe("dana_k");
  });

  it("stores a Hebrew-only handle as it is", async () => {
    const c = client();
    const a = await c.signIn();
    const handle = `שלומי${"ה".repeat(3)}`;
    expect((await c.send("PATCH", "/v1/me", { handle }, a.bearer)).json<any>().user.handle).toBe(handle);
  });

  it("accepts the shortest and the longest handles", async () => {
    const c = client();
    const a = await c.signIn();
    const short = `a${freshHandle().slice(1, 3)}`;
    expect((await c.send("PATCH", "/v1/me", { handle: short }, a.bearer)).status).toBe(200);
    expect((await c.send("PATCH", "/v1/me", { handle: `z${freshHandle().slice(0, 12)}_7_abcd` }, a.bearer)).status).toBe(200); // 20 characters
    expect((await c.send("PATCH", "/v1/me", { handle: "ש".repeat(20) }, a.bearer)).status).toBe(200);
  });

  it.each([
    ["too short", "ab"],
    ["empty", ""],
    ["too long", "a".repeat(21)],
    ["a space", "dana k"],
    ["a dash", "dana-k"],
    ["an at sign", "dana@k"],
    ["a leading digit", "1dana"],
    ["a leading underscore", "_dana"],
    ["niqqud", "דנהַ"],
    ["an accent", "danaé"],
    ["full-width letters", "ｄａｎａｋ"],
    ["an emoji", "dana😀"],
    ["mixed scripts", "דנהdana"],
    ["Hebrew with digits", "דנה_1"],
    ["a control character", "dana\u0007k"],
    ["a bidi override", "dana\u202ek"],
  ])("refuses %s with 400 handle_invalid", async (_name, handle) => {
    const c = client();
    const a = await c.signIn();
    const res = await c.send("PATCH", "/v1/me", { handle }, a.bearer);
    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("handle_invalid");
    expect(await storedHandle(a.user.id)).toBeNull();
    // The message never repeats what was typed.
    if (handle.length > 3) expect(res.text).not.toContain(handle);
  });

  it("refuses a handle that is not a string with a plain 400", async () => {
    const c = client();
    const a = await c.signIn();
    for (const handle of [5, null, ["a"], { x: 1 }, "x".repeat(65)]) {
      const res = await c.send("PATCH", "/v1/me", { handle }, a.bearer);
      expect(res.status, JSON.stringify(handle)).toBe(400);
    }
  });

  it("refuses reserved and offensive handles, however they are dressed up", async () => {
    const c = client();
    const a = await c.signIn();
    for (const handle of ["admin", "Admin_01", "adm1n", "support", "moderator", "fuck_you", "xxshitxx", "n1gg3r", "אדמין", "תמיכה", "מניאק", "זין"]) {
      const res = await c.send("PATCH", "/v1/me", { handle }, a.bearer);
      expect(res.status, handle).toBe(400);
      expect(errorOf(res).code, handle).toBe("handle_invalid");
    }
    expect(await storedHandle(a.user.id)).toBeNull();
  });

  it("blocks words but not innocent names that contain them", () => {
    for (const ok of ["badminton", "assaf", "class_1", "nazim", "nazia", "dana_k", "analyst", "sussex", "cockpit", "dickens", "shiitake", "niger_fan", "דנה", "שרה"]) {
      expect(isBlockedHandle(ok), ok).toBe(false);
    }
    for (const bad of ["admin", "admin123", "ADMIN", "a_d_m_i_n", "ass", "sex", "bitchy", "זונה", "זין", "מזדיין_"]) {
      expect(isBlockedHandle(bad.toLowerCase()), bad).toBe(true);
    }
  });

  it("is unique, case-insensitively, in both scripts", async () => {
    const c = client();
    const a = await person(c, { handle: "unique_one" });
    const b = await c.signIn();
    for (const handle of ["unique_one", "UNIQUE_ONE", "Unique_One"]) {
      const res = await c.send("PATCH", "/v1/me", { handle }, b.bearer);
      expect(res.status, handle).toBe(409);
      expect(errorOf(res).code).toBe("handle_taken");
    }
    expect(await storedHandle(b.user.id)).toBeNull();

    const hebrewOwner = await person(c, { handle: "יחידהיחידה" });
    expect((await c.send("PATCH", "/v1/me", { handle: "יחידהיחידה" }, b.bearer)).status).toBe(409);
    void hebrewOwner;

    // Keeping one's own handle (in any case) is fine, and changing it frees the old one.
    expect((await c.send("PATCH", "/v1/me", { handle: "UNIQUE_ONE" }, a.bearer)).status).toBe(200);
    expect((await c.send("PATCH", "/v1/me", { handle: "unique_two" }, a.bearer)).status).toBe(200);
    expect((await c.send("PATCH", "/v1/me", { handle: "unique_one" }, b.bearer)).status).toBe(200);
  });

  it("is also unique in the database itself, whatever the code stores", async () => {
    const c = client();
    await person(c, { handle: "dbunique" });
    const b = await c.signIn();
    await expect(env.DB.prepare("UPDATE users SET handle = 'DBUNIQUE' WHERE id = ?").bind(b.user.id).run()).rejects.toThrow(/UNIQUE/i);
    await expect(env.DB.prepare("UPDATE users SET handle = 'dbunique' WHERE id = ?").bind(b.user.id).run()).rejects.toThrow(/UNIQUE/i);
    // Many users without a handle are fine.
    expect(await storedHandle(b.user.id)).toBeNull();
  });

  it("does not change anyone else's handle, whatever the body names", async () => {
    const c = client();
    const a = await person(c, { handle: "mine_a" });
    const b = await person(c, { handle: "mine_b" });
    await c.send("PATCH", "/v1/me", { handle: "changed_a", userId: b.id, id: b.id }, a.bearer);
    expect(await storedHandle(b.id)).toBe("mine_b");
    expect(await storedHandle(a.id)).toBe("changed_a");
  });

  it("keeps existing follows when the handle changes", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    await follow(c, a, b.id);
    await c.send("PATCH", "/v1/me", { handle: "brand_new_b" }, b.bearer);
    expect(await followRow(a.id, b.id)).toEqual({ status: "active" });
  });
});

describe("PATCH /v1/me visibility and searchable", () => {
  it("starts a new account private (follow requests need approval) and searchable, and changes both", async () => {
    const c = client();
    const a = await c.signIn();
    expect((await c.send("GET", "/v1/me", undefined, a.bearer)).json<any>().user).toMatchObject({ visibility: "private", searchable: true });
    const res = await c.send("PATCH", "/v1/me", { visibility: "followers", searchable: false }, a.bearer);
    expect(MeResponse.parse(res.json()).user).toMatchObject({ visibility: "followers", searchable: false });
    expect(await env.DB.prepare("SELECT visibility, searchable FROM users WHERE id = ?").bind(a.user.id).first()).toEqual({ visibility: "followers", searchable: 0 });
    expect((await c.send("PATCH", "/v1/me", { searchable: true }, a.bearer)).json<any>().user).toMatchObject({ visibility: "followers", searchable: true });
  });

  it("does not make an existing account private when it signs in again, and keeps a visibility the user chose", async () => {
    const c = client();
    const a = await c.signIn();
    await c.send("PATCH", "/v1/me", { visibility: "followers" }, a.bearer);
    const again = await c.signInAgain(a);
    expect((await c.send("GET", "/v1/me", undefined, again.bearer)).json<any>().user.visibility).toBe("followers");
    // An account made before the default changed has the old column default and is left as it is (nothing migrates it).
    await env.DB.prepare("INSERT INTO users (id, email, display_name, google_sub, created_at) VALUES ('legacy-user', 'l@example.com', 'L', 'legacy-sub', 'x')").run();
    expect(await env.DB.prepare("SELECT visibility FROM users WHERE id = 'legacy-user'").first()).toEqual({ visibility: "followers" });
  });

  it("refuses values outside the allowed ones and writes nothing", async () => {
    const c = client();
    const a = await c.signIn();
    for (const body of [{ visibility: "public" }, { visibility: 1 }, { searchable: "yes" }, { searchable: 0 }, { visibility: "private", searchable: "no" }]) {
      expect((await c.send("PATCH", "/v1/me", body, a.bearer)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await env.DB.prepare("SELECT visibility, searchable FROM users WHERE id = ?").bind(a.user.id).first()).toEqual({ visibility: "private", searchable: 1 });
  });

  it("changes several fields in one request, atomically (a bad handle changes nothing else)", async () => {
    const c = client();
    const a = await c.signIn({ name: "Before" });
    const bad = await c.send("PATCH", "/v1/me", { displayName: "After", handle: "ab", visibility: "followers" }, a.bearer);
    expect(bad.status).toBe(400);
    expect(await env.DB.prepare("SELECT display_name, visibility FROM users WHERE id = ?").bind(a.user.id).first()).toEqual({ display_name: "Before", visibility: "private" });
    const good = await c.send("PATCH", "/v1/me", { displayName: "After", handle: "after_ok", visibility: "followers" }, a.bearer);
    expect(good.json<any>().user).toMatchObject({ displayName: "After", handle: "after_ok", visibility: "followers" });
  });

  it("an existing follower stays when the account turns private, and a new follower has to ask", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const later = await person(c);
    await follow(c, a, b.id);
    await c.send("PATCH", "/v1/me", { visibility: "private" }, b.bearer);
    expect(await followRow(a.id, b.id)).toEqual({ status: "active" });
    expect((await follow(c, later, b.id)).json<any>()).toEqual({ relation: "requested" });
  });
});
