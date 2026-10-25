import { AcceptInviteResponse, ApiError, CreateInviteResponse, INVITE_CODE_ALPHABET, INVITE_CODE_LENGTH, InviteInfoResponse } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { newInviteCode, parseInviteCode } from "../src/friends/inviteCode";
import { client, clock, makeApp, T0, testEnv } from "./helpers";
import { block, countWhere, follow, followRow, person, type Person } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0;
});

const errorOf = (r: { json: <T>() => T }) => ApiError.parse(r.json()).error;
type C = ReturnType<typeof client>;
const createCode = async (c: C, who: Person) => CreateInviteResponse.parse((await c.send("POST", "/v1/invites", undefined, who.bearer)).json()).code;
const info = (c: C, who: Person, code: string) => c.send("GET", `/v1/invites/${code}`, undefined, who.bearer);
const accept = (c: C, who: Person, code: string) => c.send("POST", `/v1/invites/${code}/accept`, undefined, who.bearer);

describe("invite codes", () => {
  it("are 10 characters of the unambiguous alphabet and do not repeat", { timeout: 30_000 }, () => {
    const seen = new Set<string>();
    const counts = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      const code = newInviteCode();
      expect(code).toHaveLength(INVITE_CODE_LENGTH);
      for (const ch of code) {
        expect(INVITE_CODE_ALPHABET).toContain(ch);
        counts.set(ch, (counts.get(ch) ?? 0) + 1);
      }
      seen.add(code);
    }
    expect(seen.size).toBe(3000);
    // Every symbol is used about equally often (30,000 draws over 31 symbols is about 968 each).
    expect(counts.size).toBe(INVITE_CODE_ALPHABET.length);
    for (const n of counts.values()) expect(n).toBeGreaterThan(968 * 0.75);
    for (const n of counts.values()) expect(n).toBeLessThan(968 * 1.25);
    expect(INVITE_CODE_ALPHABET).not.toMatch(/[01ILO]/);
  });

  it("are read in upper case from ASCII letters and digits only", () => {
    expect(parseInviteCode("abcdefghjk")).toBe("ABCDEFGHJK");
    expect(parseInviteCode("ABCDEFGHJK")).toBe("ABCDEFGHJK");
    for (const bad of ["", "ABCDEFGHJ", "ABCDEFGHJKL", "ABCDEFGHI0", "ABCDEFGHJ ", " ABCDEFGHJ", "ßABCDEFGHJ", "ABCDEFGHJ%", "../../etc/", "ABCDEFGHJא"]) {
      expect(parseInviteCode(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});

describe("POST /v1/invites", () => {
  it("creates the caller's code once and returns the same one afterwards", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const first = await c.send("POST", "/v1/invites", undefined, a.bearer);
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("no-store");
    const body = CreateInviteResponse.parse(first.json());
    expect(body.url.endsWith(`/i/${body.code}`)).toBe(true); // the origin is the repo's APP_ORIGIN (or the request's own); both cases are pinned below
    expect(await createCode(c, a)).toBe(body.code);
    expect(await createCode(c, a)).toBe(body.code);
    const other = await createCode(c, b);
    expect(other).not.toBe(body.code);
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(1);
    expect(await env.DB.prepare("SELECT code, created_at FROM invite_codes WHERE user_id = ?").bind(a.id).first()).toEqual({ code: body.code, created_at: new Date(T0).toISOString() });
  });

  it("gives parallel requests the same code", async () => {
    const c = client();
    const a = await person(c);
    const codes = await Promise.all(Array.from({ length: 6 }, () => createCode(c, a)));
    expect(new Set(codes).size).toBe(1);
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(1);
  });

  it("builds the link on the configured public origin", async () => {
    const c = client(makeApp(), testEnv({ APP_ORIGIN: "https://arabic.example.com/" }));
    const a = await person(c);
    expect(CreateInviteResponse.parse((await c.send("POST", "/v1/invites", undefined, a.bearer)).json()).url).toMatch(/^https:\/\/arabic\.example\.com\/i\/[2-9A-Z]{10}$/);
    // A value that is not an http(s) origin is ignored.
    const odd = client(makeApp(), testEnv({ APP_ORIGIN: "javascript:alert(1)" }));
    const b = await person(odd);
    expect(CreateInviteResponse.parse((await odd.send("POST", "/v1/invites", undefined, b.bearer)).json()).url).toMatch(/^http:\/\/localhost\/i\//);
  });

  it("does not need a handle, only following does", async () => {
    const c = client();
    const nameless = await person(c, { handle: null });
    expect((await c.send("POST", "/v1/invites", undefined, nameless.bearer)).status).toBe(200);
  });
});

describe("DELETE /v1/invites (rotate the code, F10)", () => {
  const drop = (c: C, who: Person) => c.send("DELETE", "/v1/invites", undefined, who.bearer);

  it("drops the caller's code (204), and the next POST mints a different one", async () => {
    const c = client();
    const a = await person(c, { name: "Rotating" });
    const b = await person(c);
    const old = await createCode(c, a);
    const res = await drop(c, a);
    expect([res.status, res.text]).toEqual([204, ""]);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(0);

    const fresh = await createCode(c, a);
    expect(fresh).not.toBe(old);
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(1);
    expect(await createCode(c, a)).toBe(fresh); // permanent again until the next rotation
    // The old link is dead everywhere, the new one works, and each answers as an unknown code does.
    const unknown = await info(c, b, "ABCDEFGHJK");
    for (const res of [await info(c, b, old), await accept(c, b, old)]) {
      expect(res.status).toBe(404);
      expect(res.text).toBe(unknown.text);
    }
    expect((await c.call(`/i/${old}`)).text).not.toContain("Rotating");
    expect((await c.call(`/i/${fresh}`)).text).toContain("Rotating");
    expect((await info(c, b, fresh)).status).toBe(200);
    expect(AcceptInviteResponse.parse((await accept(c, b, fresh)).json())).toEqual({ userId: a.id, relation: "following" });
  });

  it("is idempotent: 204 when there is no code, and again", async () => {
    const c = client();
    const a = await person(c);
    expect((await drop(c, a)).status).toBe(204);
    await createCode(c, a);
    expect((await drop(c, a)).status).toBe(204);
    expect((await drop(c, a)).status).toBe(204);
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(0);
  });

  it("keeps the follows that were made through the old code", async () => {
    const c = client();
    const a = await person(c);
    const friend = await person(c);
    const old = await createCode(c, a);
    await accept(c, friend, old);
    await drop(c, a);
    expect(await followRow(friend.id, a.id)).toEqual({ status: "active" });
  });

  it("only ever drops the caller's own code", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const bCode = await createCode(c, b);
    await createCode(c, a);
    await c.send("DELETE", `/v1/invites/${bCode}`, undefined, a.bearer); // a path code is not an instruction: no such route
    await c.send("DELETE", "/v1/invites", { userId: b.id, code: bCode }, a.bearer);
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(0);
    expect(await countWhere("invite_codes", "user_id = ?", b.id)).toBe(1);
    expect((await info(c, a, bCode)).status).toBe(200);
  });

  it("needs a token", async () => {
    const c = client();
    expect((await c.send("DELETE", "/v1/invites")).status).toBe(401);
  });
});

describe("GET /v1/invites/:code", () => {
  it("says who invited and how the caller stands with them", async () => {
    const c = client();
    const inviter = await person(c, { name: "Dana" });
    const me = await person(c);
    const code = await createCode(c, inviter);
    const res = await info(c, me, code);
    expect(res.status).toBe(200);
    expect(InviteInfoResponse.parse(res.json())).toEqual({ inviter: { id: inviter.id, displayName: "Dana", handle: inviter.user.handle }, relation: "none" });
    // Nothing but the inviter's id, name and handle: no email, no avatar, no stats.
    expect(res.text).not.toContain(inviter.email);
    expect(res.text).not.toContain("avatar");
    expect(Object.keys(res.json<any>().inviter).sort()).toEqual(["displayName", "handle", "id"]);

    expect((await info(c, me, code.toLowerCase())).status).toBe(200); // codes are read in any case
    await follow(c, me, inviter.id);
    expect((await info(c, me, code)).json<any>().relation).toBe("following");
    const fan = await person(c);
    await follow(c, inviter, fan.id);
    expect((await info(c, fan, code)).json<any>().relation).toBe("follows_you"); // the inviter follows the caller
  });

  it("says 'self' for one's own code", async () => {
    const c = client();
    const a = await person(c);
    expect((await info(c, a, await createCode(c, a))).json<any>().relation).toBe("self");
  });

  it("answers the same 404 for an unknown code, a malformed one and an inviter in a block with the caller", async () => {
    const c = client();
    const inviter = await person(c);
    const blocked = await person(c);
    const blocker = await person(c);
    const code = await createCode(c, inviter);
    await block(c, inviter, blocked.id);
    await block(c, blocker, inviter.id);
    const bodies = new Set<string>();
    for (const [viewer, id] of [[blocked, code], [blocker, code], [blocker, "ABCDEFGHJK"], [blocker, "short"], [blocker, "ABCDEFGHJ%20"]] as const) {
      const res = await info(c, viewer, id);
      expect(res.status, id).toBe(404);
      bodies.add(res.text);
    }
    expect(bodies.size).toBe(1);
  });

  it("has a budget of 30 lookups a minute per user", async () => {
    const c = client();
    const a = await person(c);
    for (let i = 0; i < 30; i++) expect((await info(c, a, "ABCDEFGHJK")).status).toBe(404);
    expect((await info(c, a, "ABCDEFGHJK")).status).toBe(429);
  });
});

describe("POST /v1/invites/:code/accept", () => {
  it("follows the inviter", async () => {
    const c = client();
    const inviter = await person(c);
    const me = await person(c);
    const code = await createCode(c, inviter);
    const res = await accept(c, me, code);
    expect(res.status).toBe(200);
    expect(AcceptInviteResponse.parse(res.json())).toEqual({ userId: inviter.id, relation: "following" });
    expect(await followRow(me.id, inviter.id)).toEqual({ status: "active" });
    expect((await accept(c, me, code.toLowerCase())).json<any>()).toEqual({ userId: inviter.id, relation: "following" }); // idempotent
    expect(await countWhere("follows", "follower_id = ?", me.id)).toBe(1);
  });

  // F9: new accounts are private, so without this rule nobody could connect through a link without a second step. Sharing
  // the link is the approval; following the same person by id (or finding them by search) still asks.
  it("follows a private inviter at once: handing out the link is the approval", async () => {
    const c = client();
    const inviter = await person(c, { visibility: "default" }); // exactly as sign-in made it: private
    expect((await c.send("GET", "/v1/me", undefined, inviter.bearer)).json<any>().user.visibility).toBe("private");
    const me = await person(c);
    const byId = await person(c);
    const code = await createCode(c, inviter);

    const res = await accept(c, me, code);
    expect(res.status).toBe(200);
    expect(AcceptInviteResponse.parse(res.json())).toEqual({ userId: inviter.id, relation: "following" });
    expect(await followRow(me.id, inviter.id)).toEqual({ status: "active" });
    // ... and the inviter's summary of the follower and the follower's list agree.
    expect((await c.send("GET", "/v1/following", undefined, me.bearer)).json<any>().following.map((f: any) => f.id)).toEqual([inviter.id]);
    expect((await c.send("GET", "/v1/followers", undefined, inviter.bearer)).json<any>().followers.map((f: any) => f.id)).toEqual([me.id]);

    // The same private account by id, with no link: a request that waits for approval.
    expect((await follow(c, byId, inviter.id)).json<any>()).toEqual({ relation: "requested" });
    expect(await followRow(byId.id, inviter.id)).toEqual({ status: "pending" });
  });

  it("turns a pending request into a follow when the same person then uses the invite link", async () => {
    const c = client();
    const inviter = await person(c, { visibility: "private" });
    const me = await person(c);
    expect((await follow(c, me, inviter.id)).json<any>()).toEqual({ relation: "requested" });
    expect((await accept(c, me, await createCode(c, inviter))).json<any>()).toEqual({ userId: inviter.id, relation: "following" });
    expect(await followRow(me.id, inviter.id)).toEqual({ status: "active" });
    expect(await countWhere("follows", "follower_id = ?", me.id)).toBe(1);
  });

  it("still refuses a blocked caller exactly like an unknown code, even one who has no handle yet (F7)", async () => {
    const c = client();
    const inviter = await person(c);
    const blocked = await person(c);
    const blockedNoHandle = await person(c, { handle: null });
    const code = await createCode(c, inviter);
    await block(c, inviter, blocked.id);
    await block(c, inviter, blockedNoHandle.id);
    const unknown = await accept(c, blocked, "ABCDEFGHJK");
    expect(unknown.status).toBe(404);
    for (const who of [blocked, blockedNoHandle]) {
      const res = await accept(c, who, code);
      expect([res.status, res.text], who.id).toEqual([unknown.status, unknown.text]);
    }
    // The other direction too: the caller blocked the inviter.
    const blocker = await person(c, { handle: null });
    await block(c, blocker, inviter.id);
    const mine = await accept(c, blocker, code);
    expect([mine.status, mine.text]).toEqual([unknown.status, unknown.text]);
    expect(await countWhere("follows", "followee_id = ?", inviter.id)).toBe(0);
    // Only an unblocked caller without a handle hears handle_required.
    const fresh = await person(c, { handle: null });
    expect(errorOf(await accept(c, fresh, code)).code).toBe("handle_required");
  });

  it("answers handle_required after not_found for a follow by id too", async () => {
    const c = client();
    const target = await person(c);
    const nameless = await person(c, { handle: null });
    await block(c, target, nameless.id);
    const blocked = await follow(c, nameless, target.id);
    const unknown = await follow(c, nameless, "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b");
    expect([blocked.status, blocked.text]).toEqual([unknown.status, unknown.text]);
    expect(blocked.status).toBe(404);
    const other = await person(c);
    expect(errorOf(await follow(c, nameless, other.id)).code).toBe("handle_required");
  });

  it("needs a handle", async () => {
    const c = client();
    const inviter = await person(c);
    const nameless = await person(c, { handle: null });
    const res = await accept(c, nameless, await createCode(c, inviter));
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("handle_required");
    expect(await countWhere("follows", "follower_id = ?", nameless.id)).toBe(0);
  });

  it("refuses one's own invite", async () => {
    const c = client();
    const a = await person(c);
    const res = await accept(c, a, await createCode(c, a));
    expect(res.status).toBe(400);
    expect(errorOf(res).code).toBe("self_invite");
  });

  it("is a plain 404 for an unknown or malformed code and when either side has blocked the other", async () => {
    const c = client();
    const inviter = await person(c);
    const blocked = await person(c);
    const blocker = await person(c);
    const code = await createCode(c, inviter);
    await block(c, inviter, blocked.id);
    await block(c, blocker, inviter.id);
    for (const [viewer, id] of [[blocked, code], [blocker, code], [blocked, "ABCDEFGHJK"], [blocked, "nope"]] as const) {
      expect((await accept(c, viewer, id)).status, id).toBe(404);
    }
    expect(await countWhere("follows", "follower_id IN (?, ?)", blocked.id, blocker.id)).toBe(0);
  });

  it("takes the inviter from the code only, never from the body", async () => {
    const c = client();
    const inviter = await person(c);
    const victim = await person(c);
    const me = await person(c);
    await c.send("POST", `/v1/invites/${await createCode(c, inviter)}/accept`, { userId: victim.id, followee: victim.id }, me.bearer);
    expect(await followRow(me.id, inviter.id)).toEqual({ status: "active" });
    expect(await followRow(me.id, victim.id)).toBeNull();
  });
});

describe("GET /i/:code (the public landing page)", () => {
  const page = (c: C, code: string, ip?: string) => c.call(`/i/${code}`, { ip });

  it("shows the inviter's name and handle and the two buttons, with a strict CSP", async () => {
    const c = client();
    const inviter = await person(c, { name: "דנה כהן", handle: "dana_k" });
    const code = await createCode(c, inviter);
    const res = await page(c, code);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.text).toContain('lang="he" dir="rtl"');
    expect(res.text).toContain("דנה כהן");
    expect(res.text).toContain("@dana_k");
    expect(res.text).toContain("<h1>כיפכ</h1>"); // the app's name (2026-10-25)
    expect(res.text).toContain(`href="kifak://add/${code}"`);
    expect(res.text).toContain(`href="/add/${code}"`);
    expect(res.text).toContain("פתיחה באפליקציה");
    expect(res.text).toContain("להמשיך בדפדפן");
    const csp = res.headers.get("content-security-policy")!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).not.toMatch(/script-src|unsafe-eval|https?:/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("set-cookie")).toBeNull();
    // No script, no external resource, and nothing personal beyond the name and handle.
    expect(res.text).not.toMatch(/<script|<img|<iframe|<link|src=|https?:\/\//i);
    expect(res.text).not.toContain(inviter.email);
    expect(res.text).not.toContain(inviter.id);
    expect(res.text).not.toContain("avatar");
    expect((await page(c, code.toLowerCase())).text).toContain("דנה כהן");
  });

  it("works without a token and without any user action", async () => {
    const c = client();
    const inviter = await person(c, { name: "Open" });
    const res = await page(c, await createCode(c, inviter));
    expect(res.status).toBe(200);
    expect(res.text).toContain("Open");
  });

  it("escapes the inviter's name and handle", async () => {
    const c = client();
    const inviter = await person(c, { name: `<script>alert(1)</script>"'&<b>` });
    const res = await page(c, await createCode(c, inviter));
    expect(res.text).not.toContain("<script");
    expect(res.text).not.toContain("<b>");
    expect(res.text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;&lt;b&gt;");
  });

  it("shows the same page without the inviter for an unknown, malformed or deleted code", async () => {
    const c = client();
    const inviter = await person(c, { name: "Soon Gone" });
    const code = await createCode(c, inviter);
    const bodies = [await page(c, "ABCDEFGHJK"), await page(c, "nope"), await page(c, "%3Cscript%3Ealert(1)%3C%2Fscript%3E")];
    for (const res of bodies) {
      expect(res.status).toBe(200);
      expect(res.text).toContain("פתיחה באפליקציה");
      expect(res.text).not.toContain("<script");
      expect(res.text).not.toContain("מזמין/ה");
    }
    expect(bodies[1]!.text).toContain('href="kifak://friends"'); // a malformed code is not put into the links
    expect(bodies[2]!.text).not.toContain("alert");
    expect(bodies[0]!.text).toContain('href="kifak://add/ABCDEFGHJK"');

    expect((await page(c, code)).text).toContain("Soon Gone");
    await c.send("DELETE", "/v1/me", undefined, inviter.bearer);
    const gone = await page(c, code);
    expect(gone.status).toBe(200);
    expect(gone.text).not.toContain("Soon Gone");
  });

  it("limits page views per client IP", async () => {
    const c = client();
    for (let i = 0; i < 60; i++) expect((await page(c, "ABCDEFGHJK", "203.0.113.9")).status).toBe(200);
    const over = await page(c, "ABCDEFGHJK", "203.0.113.9");
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await page(c, "ABCDEFGHJK", "203.0.113.10")).status).toBe(200);
  });
});
