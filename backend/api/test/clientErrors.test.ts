import { ClientErrorReport, MAX_CLIENT_ERROR_BODY_BYTES, type ClientErrorReport as Report } from "@app/sync-protocol";
import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { AppEnv } from "../src/env";
import { onError } from "../src/http";
import { CLIENT_ERRORS_PER_IP_PER_MINUTE, CLIENT_ERRORS_PER_MINUTE } from "../src/routes/clientErrors";
import { client, clock, makeApp, T0, testEnv } from "./helpers";

const report: Report = {
  appVersion: "1.2.13",
  platform: "android",
  kind: "render",
  name: "TypeError",
  message: "Cannot read properties of undefined (reading 'map')",
  stack: "TypeError: Cannot read properties of undefined\n    at Lesson (address at index.android.bundle:1:1583029)",
  route: "/lesson/u01.l1",
  at: "2026-10-14T09:00:00.000Z",
};

/** A D1 binding that fails the test the moment anything touches it. */
const forbiddenDb = (): D1Database =>
  new Proxy({} as D1Database, {
    get(_t, p) {
      throw new Error(`D1 was touched: ${String(p)}`);
    },
  });

let errorLog: MockInstance<typeof console.error>;
beforeEach(() => {
  clock.ms = T0;
  errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => errorLog.mockRestore());

const logged = () => errorLog.mock.calls.map((args) => String(args[0]));

/** A client whose D1 binding throws on any use, with its own app (and so its own limiter). */
const noDbClient = () => client(makeApp(), testEnv({ DB: forbiddenDb() }));

describe("POST /v1/client-errors", () => {
  it("answers 204 with no body and writes exactly one log line", async () => {
    const c = noDbClient();
    const res = await c.send("POST", "/v1/client-errors", report);
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");

    expect(logged()).toHaveLength(1);
    const line = JSON.parse(logged()[0]!);
    expect(line).toEqual({ type: "client_error", ...report, requestId: res.headers.get("x-request-id") });
    expect(line.requestId).toBeTruthy();
  });

  it("needs no sign-in, and a bad or stolen Authorization header is ignored: not decoded, not logged, not a 401", async () => {
    const c = noDbClient();
    const secret = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyLXNlY3JldCJ9.c2lnbmF0dXJlLXNlY3JldC12YWx1ZQ";
    for (const authorization of [undefined, `Bearer ${secret}`, "Bearer not-a-token", "Basic dXNlcjpwYXNz"]) {
      errorLog.mockClear();
      const res = await c.call("/v1/client-errors", {
        method: "POST",
        headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
        body: JSON.stringify(report),
      });
      expect(res.status, String(authorization)).toBe(204);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(logged()).toHaveLength(1);
      expect(logged()[0]).not.toMatch(/secret|authorization|bearer|Basic|dXNlcjpwYXNz/i);
    }
  });

  it("never touches D1: the whole route runs against a binding that throws on any use", async () => {
    const c = noDbClient();
    expect((await c.send("POST", "/v1/client-errors", report)).status).toBe(204);
    // Rejected requests (bad body, too large, rate limited) do not reach it either.
    expect((await c.send("POST", "/v1/client-errors", { ...report, kind: "nope" })).status).toBe(400);
    expect((await c.call("/v1/client-errors", { method: "POST", body: "x".repeat(MAX_CLIENT_ERROR_BODY_BYTES + 1) })).status).toBe(413);
  });

  it("logs nothing but the request id and the report: no header, IP or URL", async () => {
    const c = noDbClient();
    await c.call("/v1/client-errors?invite=ABCDEFGHJK&token=zzz", {
      method: "POST",
      ip: "203.0.113.77",
      headers: { "content-type": "application/json", "user-agent": "SecretAgent/9", cookie: "sid=cookie-secret", "x-forwarded-for": "198.51.100.9" },
      body: JSON.stringify(report),
    });
    const text = logged().join("\n");
    for (const leak of ["203.0.113.77", "198.51.100.9", "SecretAgent", "cookie-secret", "ABCDEFGHJK", "zzz", "invite", "/v1/client-errors"]) {
      expect(text, leak).not.toContain(leak);
    }
    expect(Object.keys(JSON.parse(logged()[0]!)).sort()).toEqual(["appVersion", "at", "kind", "message", "name", "platform", "requestId", "route", "stack", "type"]);
  });

  it("scrubs again on the server, so an old or modified client cannot log personal data", async () => {
    const c = noDbClient();
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.c2ln";
    const res = await c.send("POST", "/v1/client-errors", {
      ...report,
      message: `failed for dana@example.com ${jwt} Bearer abc.def code 0501234567 uuid 0198f0a2-1b3c-7def-8123-456789abcdef`,
      stack: "Error: dana@example.com\n    at f (https://x.dev/i/ABCDEFGHJK?token=zzz:1:2)",
      route: "/add/ABCDEFGHJK?x=1",
      appVersion: "dana@example.com",
    });
    expect(res.status).toBe(204);
    const line = JSON.parse(logged()[0]!);
    expect(line.message).toBe("failed for [email] [token] Bearer [token] code [num] uuid [id]");
    expect(line.route).toBe("/add/:param");
    expect(line.appVersion).toBe("[email]");
    const text = logged()[0]!;
    for (const leak of ["dana", "ABCDEFGHJK", "zzz", "0501234567", "0198f0a2", "eyJ"]) expect(text, leak).not.toContain(leak);
    // What is logged is still a valid report.
    const { type: _type, requestId: _id, ...logReport } = line;
    expect(ClientErrorReport.safeParse(logReport).success).toBe(true);
  });

  it("scrubs @handles and Hebrew or Arabic text before logging (library errors can carry both)", async () => {
    const c = noDbClient();
    const res = await c.send("POST", "/v1/client-errors", {
      ...report,
      name: "Error",
      message: "follow failed for @dana_cohen (דנה כהן), answer مرحبا, module @app/core",
      stack: "Error: no user @dana_cohen named שלום\n    at f (address at index.android.bundle:1:2)",
    });
    expect(res.status).toBe(204);
    const line = JSON.parse(logged()[0]!);
    expect(line.message).toBe("follow failed for @:handle (:text :text), answer :text, module @app/core");
    expect(line.stack).toBe("Error: no user @:handle named :text\n    at f (address at index.android.bundle:1:2)");
    expect(logged()[0]).not.toMatch(/dana|[\u0590-\u06FF]/);
  });

  it("omits the optional fields when the report has none", async () => {
    const { stack: _s, route: _r, ...bare } = report;
    expect((await noDbClient().send("POST", "/v1/client-errors", bare)).status).toBe(204);
    expect(JSON.parse(logged()[0]!)).toEqual({ type: "client_error", ...bare, requestId: expect.any(String) });
  });

  it("answers 400 for an invalid body and logs nothing", async () => {
    const c = noDbClient();
    const bad: unknown[] = [
      {},
      [],
      null,
      "text",
      { ...report, userId: "u-1" },
      { ...report, deviceId: "d-1" },
      { ...report, email: "a@b.co" },
      { ...report, platform: "windows" },
      { ...report, kind: "fatal" },
      { ...report, appVersion: "v".repeat(33) },
      { ...report, name: "" },
      { ...report, name: "n".repeat(81) },
      { ...report, message: "m".repeat(301) },
      { ...report, stack: "s".repeat(2001) },
      { ...report, route: "r".repeat(121) },
      { ...report, at: "yesterday" },
      { ...report, stack: null },
    ];
    for (const body of bad) {
      const res = await c.send("POST", "/v1/client-errors", body);
      expect(res.status, JSON.stringify(body).slice(0, 60)).toBe(400);
      expect(res.json<any>().error.code).toBe("bad_request");
    }
    expect((await c.call("/v1/client-errors", { method: "POST", body: "{nope" })).status).toBe(400);
    expect((await c.call("/v1/client-errors", { method: "POST" })).status).toBe(400);
    expect(logged()).toEqual([]);
  });

  it("refuses a body over 8 KB with 413, by header and by counting the stream", async () => {
    const c = noDbClient();
    const stream = await c.call("/v1/client-errors", { method: "POST", body: "x".repeat(MAX_CLIENT_ERROR_BODY_BYTES + 1) });
    expect(stream.status).toBe(413);
    const declared = await c.call("/v1/client-errors", { method: "POST", body: "{}", headers: { "content-length": String(MAX_CLIENT_ERROR_BODY_BYTES + 1) } });
    expect(declared.status).toBe(413);
    expect(logged()).toEqual([]);
  });

  it("accepts the largest valid report", async () => {
    const biggest = { ...report, appVersion: "a".repeat(32), name: "n".repeat(80), message: "ש".repeat(300), stack: "ש".repeat(2000), route: "/" + "r".repeat(119) };
    expect((await noDbClient().send("POST", "/v1/client-errors", biggest)).status).toBe(204);
  });

  it("answers 429 beyond 30 reports a minute per isolate, without logging, and recovers", async () => {
    const c = noDbClient();
    for (let i = 0; i < CLIENT_ERRORS_PER_MINUTE; i++) {
      expect((await c.send("POST", "/v1/client-errors", report)).status, `report ${i + 1}`).toBe(204);
    }
    expect(logged()).toHaveLength(CLIENT_ERRORS_PER_MINUTE);

    const limited = await c.send("POST", "/v1/client-errors", report);
    expect(limited.status).toBe(429);
    expect(limited.json<any>().error.code).toBe("rate_limited");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    // Not logged, and refused before the body was even read (an invalid body is a 429 too, not a 400).
    expect((await c.send("POST", "/v1/client-errors", { nope: true })).status).toBe(429);
    expect(logged()).toHaveLength(CLIENT_ERRORS_PER_MINUTE);

    clock.ms += 61_000;
    expect((await c.send("POST", "/v1/client-errors", report)).status).toBe(204);
    expect(logged()).toHaveLength(CLIENT_ERRORS_PER_MINUTE + 1);
  });

  it("gives each client IP its own budget, so one looping client cannot use up everybody's", async () => {
    const c = noDbClient();
    const looper = "203.0.113.7";
    for (let i = 0; i < CLIENT_ERRORS_PER_IP_PER_MINUTE; i++) {
      expect((await c.send("POST", "/v1/client-errors", report, undefined, looper)).status, `report ${i + 1}`).toBe(204);
    }
    const limited = await c.send("POST", "/v1/client-errors", report, undefined, looper);
    expect(limited.status).toBe(429);
    expect(logged()).toHaveLength(CLIENT_ERRORS_PER_IP_PER_MINUTE);
    // Refused reports do not count against the shared budget: other clients still get through up to the shared limit.
    for (let i = 0; i < 100; i++) await c.send("POST", "/v1/client-errors", report, undefined, looper);
    for (let i = 0; i < CLIENT_ERRORS_PER_MINUTE - CLIENT_ERRORS_PER_IP_PER_MINUTE; i++) {
      expect((await c.send("POST", "/v1/client-errors", report, undefined, `198.51.100.${i}`)).status, `other ${i + 1}`).toBe(204);
    }
    // The looper's window passes and it may report again.
    clock.ms += 61_000;
    expect((await c.send("POST", "/v1/client-errors", report, undefined, looper)).status).toBe(204);
  });

  it("counts every caller together too: the shared limit is per isolate", async () => {
    const c = noDbClient();
    for (let i = 0; i < CLIENT_ERRORS_PER_MINUTE; i++) await c.send("POST", "/v1/client-errors", report, undefined, `10.1.1.${i}`);
    expect((await c.send("POST", "/v1/client-errors", report, undefined, "10.2.2.2")).status).toBe(429);
  });

  it("is POST only: other methods fall through to the signed-in /v1 router", async () => {
    const c = client();
    const get = await c.call("/v1/client-errors");
    expect(get.status).toBe(401);
    expect(logged()).toEqual([]);
  });
});

describe("the error handler's log line (ADR 0007 §7)", () => {
  it("has the method, route pattern, status and error class, and nothing from the request", async () => {
    const app = new Hono<AppEnv>();
    app.get("/boom/:code", () => {
      throw new TypeError("secret-message dana@example.com");
    });
    app.onError(onError);

    const res = await app.request(
      "/boom/ABCDEFGHJK?token=query-secret",
      { headers: { authorization: "Bearer header-secret", cookie: "sid=cookie-secret", "user-agent": "SecretAgent/9" } },
      testEnv(),
    );
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(body).not.toContain("secret");

    expect(logged()).toHaveLength(1);
    const line = JSON.parse(logged()[0]!);
    expect(line).toEqual({ method: "GET", route: "/boom/:code", status: 500, error: "TypeError" });
    for (const leak of ["ABCDEFGHJK", "query-secret", "header-secret", "cookie-secret", "SecretAgent", "secret-message", "dana", "token"]) {
      expect(logged()[0], leak).not.toContain(leak);
    }
  });

  it("through the real app: a failing database logs the pattern, not the path, the token or the body", async () => {
    const good = client();
    const a = await good.signIn();
    const broken = client(good.app, testEnv({ DB: forbiddenDb() }));
    const friendId = "0198f0a2-1b3c-7def-8123-456789abcdef";

    const res = await broken.call(`/v1/users/${friendId}/summary?q=query-secret`, {
      bearer: a.bearer,
      headers: { cookie: "sid=cookie-secret" },
    });
    expect(res.status).toBe(500);
    expect(res.json<any>().error.code).toBe("internal_error");

    expect(logged()).toHaveLength(1);
    const line = JSON.parse(logged()[0]!);
    expect(Object.keys(line).sort()).toEqual(["error", "method", "requestId", "route", "status"]);
    expect(line).toMatchObject({ method: "GET", status: 500, requestId: res.headers.get("x-request-id") });
    expect(line.route).toMatch(/^\/v1\//);
    for (const leak of [friendId, "query-secret", "cookie-secret", a.bearer, a.refreshToken, "summary?"]) {
      expect(logged()[0], leak).not.toContain(leak);
    }
  });
});
