import { describe, expect, it } from "vitest";
import {
  CLIENT_ERROR_LIMITS,
  CLIENT_ERROR_MAX_STACK_LINES,
  ClientErrorReport,
  MAX_CLIENT_ERROR_BODY_BYTES,
  scrubClientError,
  scrubRoute,
  scrubStack,
  scrubText,
} from "./index";
import { AT } from "./fixtures";

const report = { appVersion: "1.2.13", platform: "android", kind: "render", name: "TypeError", message: "x is undefined", at: AT };
const ok = (v: unknown) => ClientErrorReport.safeParse(v).success;

describe("ClientErrorReport", () => {
  it("accepts the smallest and the fullest report", () => {
    expect(ok(report)).toBe(true);
    expect(ok({ ...report, stack: "Error: x\n    at f (a.js:1:2)", route: "/lesson/u01.l1" })).toBe(true);
    expect(ok({ ...report, message: "" })).toBe(true);
  });

  it("accepts every platform and kind and nothing else", () => {
    for (const platform of ["android", "ios", "web"]) expect(ok({ ...report, platform })).toBe(true);
    for (const kind of ["render", "init", "unhandled", "promise"]) expect(ok({ ...report, kind })).toBe(true);
    expect(ok({ ...report, platform: "windows" })).toBe(false);
    expect(ok({ ...report, kind: "fatal" })).toBe(false);
  });

  it("enforces the length limits exactly", () => {
    const L = CLIENT_ERROR_LIMITS;
    expect(L).toEqual({ appVersion: 32, name: 80, message: 300, stack: 2000, route: 120 });
    for (const field of ["appVersion", "name", "message", "stack", "route"] as const) {
      expect(ok({ ...report, [field]: "a".repeat(L[field]) }), `${field} at the limit`).toBe(true);
      expect(ok({ ...report, [field]: "a".repeat(L[field] + 1) }), `${field} over the limit`).toBe(false);
    }
    expect(ok({ ...report, appVersion: "" })).toBe(false);
    expect(ok({ ...report, name: "" })).toBe(false);
  });

  it("is strict: no user id, device id, email or any other field can ride along", () => {
    for (const extra of [{ userId: "u" }, { deviceId: "d" }, { email: "a@b.co" }, { name2: "x" }, { authorization: "Bearer x" }]) {
      expect(ok({ ...report, ...extra }), Object.keys(extra)[0]).toBe(false);
    }
  });

  it("needs a UTC timestamp and the required fields", () => {
    expect(ok({ ...report, at: "yesterday" })).toBe(false);
    expect(ok({ ...report, at: "2026-10-05" })).toBe(false);
    for (const field of ["appVersion", "platform", "kind", "name", "message", "at"]) {
      const { [field]: _gone, ...rest } = report as Record<string, unknown>;
      expect(ok(rest), `without ${field}`).toBe(false);
    }
    expect(ok({ ...report, stack: null })).toBe(false);
  });

  it("keeps a maximal report far below the 8 KB body limit", () => {
    const L = CLIENT_ERROR_LIMITS;
    const biggest = {
      appVersion: "a".repeat(L.appVersion),
      platform: "android",
      kind: "unhandled",
      name: "n".repeat(L.name),
      message: "ש".repeat(L.message),
      stack: "ש".repeat(L.stack),
      route: "r".repeat(L.route),
      at: AT,
    };
    expect(ok(biggest)).toBe(true);
    // UTF-8 length without TextEncoder (this package's tsconfig has no DOM or Node types): each %XX is one byte.
    const bytes = encodeURIComponent(JSON.stringify(biggest)).replace(/%[0-9A-F]{2}/g, "x").length;
    expect(bytes).toBeLessThan(MAX_CLIENT_ERROR_BODY_BYTES);
  });
});

describe("scrubText", () => {
  const JWT = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInNpZCI6InMxIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

  it("removes emails, also with plus tags, Hebrew letters and trailing punctuation", () => {
    expect(scrubText("failed for dana.cohen+test@example.co.il now")).toBe("failed for [email] now");
    expect(scrubText("mail דנה@דוגמה.קום.")).toBe("mail [email].");
    expect(scrubText("a@b.c and d@e.fg")).toBe("[email] and [email]");
    // Not emails: a bare @handle and a source file in a Firefox frame.
    expect(scrubText("see @dana.x")).toBe("see @dana.x");
    expect(scrubText("render@entry.js:1:2")).toBe("render@entry.js:1:2");
  });

  it("removes JWT-like tokens, whole or partial", () => {
    expect(scrubText(`token ${JWT} rejected`)).toBe("token [token] rejected");
    expect(scrubText("header eyJhbGciOiJIUzI1NiJ9 only")).toBe("header [token] only");
    expect(scrubText("eyJ")).toBe("[token]");
  });

  it("removes bearer strings, any case", () => {
    expect(scrubText("Authorization: Bearer abc.def-ghi_123")).toBe("Authorization: Bearer [token]");
    expect(scrubText("got bearer xyz")).toBe("got Bearer [token]");
  });

  it("removes runs of 24 or more base64/hex characters, but not 23", () => {
    const run24 = "A1b2C3d4E5f6G7h8I9j0K1l2";
    expect(run24).toHaveLength(24);
    expect(scrubText(`key ${run24} end`)).toBe("key [id] end");
    expect(scrubText(`key ${run24.slice(1)} end`)).toBe(`key ${run24.slice(1)} end`);
    expect(scrubText("hash 0123456789abcdef0123456789abcdef!")).toBe("hash [id]!");
    expect(scrubText("rt: 3q2-7ZrP_x9-Lw0kQe5sD8vNfB1mYcTgH4aUjXiOpRE")).toBe("rt: [id]");
    expect(scrubText("padded dGhpcyBpcyBhIHNlY3JldCB0b2tlbg==")).toBe("padded [id]");
  });

  it("removes UUIDs (user, device and event ids)", () => {
    expect(scrubText("event 0198f0a2-1b3c-7def-8123-456789abcdef rejected")).toBe("event [id] rejected");
    expect(scrubText("USER 0198F0A2-1B3C-7DEF-8123-456789ABCDEF")).toBe("USER [id]");
  });

  it("removes runs of 6 or more digits (ASCII and Arabic-Indic) and keeps shorter ones", () => {
    expect(scrubText("phone 0501234567 ok")).toBe("phone [num] ok");
    expect(scrubText("123456")).toBe("[num]");
    expect(scrubText("12345 and 1.5 and 2026-10-05")).toBe("12345 and 1.5 and 2026-10-05");
    expect(scrubText("رقم ٠٥٠١٢٣٤٥٦٧")).toBe("رقم [num]");
  });

  it("removes URL query strings", () => {
    expect(scrubText("GET https://x.workers.dev/v1/me?token=abc&x=1 failed")).toBe("GET https://x.workers.dev/v1/me failed");
    expect(scrubText("(https://a.b/c?d=e)")).toBe("(https://a.b/c)");
    expect(scrubText("Are you sure? Yes.")).toBe("Are you sure? Yes.");
  });

  it("removes invite codes and home directory names", () => {
    expect(scrubText("open arabicduolingo://add/ABCDEFGHJK failed")).toBe("open arabicduolingo://add/:param failed");
    expect(scrubText("GET /i/abcdefghjk")).toBe("GET /i/:param");
    expect(scrubText("at /Users/dana/app/index.js")).toBe("at /Users/[user]/app/index.js");
    expect(scrubText("C:\\Users\\Dana Cohen\\app")).toBe("C:\\Users\\[user] Cohen\\app");
  });

  it("keeps ordinary technical text readable", () => {
    for (const text of [
      "Cannot read properties of undefined (reading 'map')",
      "UNIQUE constraint failed: events.id",
      "api:server:503:auth_unavailable",
      "Unexpected answer kind \"typing\", expected choice | match",
      "u01.l1 is missing",
    ]) {
      expect(scrubText(text)).toBe(text);
    }
  });

  it("truncates to the limit, never splits a surrogate pair, and bounds hostile input", () => {
    expect(scrubText("a b ".repeat(200), 50)).toHaveLength(50);
    expect(scrubText("x😀y", 2)).toBe("x");
    const hostile = `${"a".repeat(1_000_000)}@`;
    const started = Date.now();
    expect(scrubText(hostile, 300).length).toBeLessThanOrEqual(300);
    expect(scrubText("a".repeat(2000) + "@ " + "b".repeat(2000), 2000).length).toBeLessThanOrEqual(2000);
    expect(Date.now() - started).toBeLessThan(500);
  });

  it("does not leave half a token behind when it cuts a huge input", () => {
    const cut = scrubText(`${"A1b2C3d4E5f6G7h8I9j0K1l2".repeat(50)} dana@exa`, 40);
    expect(cut).not.toContain("dana");
  });

  it("is idempotent", () => {
    const messy = [
      `Bearer ${"x".repeat(30)} for dana@example.com at /i/ABCDEFGHJK?x=1 id 0198f0a2-1b3c-7def-8123-456789abcdef call 0501234567`,
      "eyJabc.def.ghi and /Users/ben/x and render@entry.js:1:2",
      "Bearer [token] [email] [id] [num] :param",
    ];
    for (const text of messy) {
      const once = scrubText(text);
      expect(scrubText(once)).toBe(once);
    }
  });
});

describe("scrubStack", () => {
  const lines = Array.from({ length: 30 }, (_, i) => `    at fn${i} (address at index.android.bundle:1:${1500000 + i})`);

  it("keeps the first 12 lines and the line:column numbers of frames", () => {
    const stack = scrubStack(["TypeError: x is undefined", ...lines].join("\n"));
    const out = stack.split("\n");
    expect(out).toHaveLength(CLIENT_ERROR_MAX_STACK_LINES);
    expect(out[0]).toBe("TypeError: x is undefined");
    expect(out[1]).toBe("    at fn0 (address at index.android.bundle:1:1500000)");
  });

  it("scrubs every line, including the message line and the head of a frame", () => {
    const stack = scrubStack(
      [
        "Error: bad row for dana@example.com id 0198f0a2-1b3c-7def-8123-456789abcdef",
        "    at load (https://x.workers.dev/_expo/static/js/web/entry-3f9a8b1c7d2e4f5a6b7c8d9e0f1a2b3c.js:1:123456)",
        "    at /Users/dana/project/app.js:10:20",
        "render@https://x.dev/entry.js:1:2345678",
      ].join("\n"),
    );
    expect(stack).not.toContain("dana");
    expect(stack).not.toContain("0198f0a2");
    expect(stack).not.toContain("3f9a8b1c");
    expect(stack).toContain(".js:1:123456)");
    expect(stack).toContain("app.js:10:20");
    expect(stack).toContain("entry.js:1:2345678");
  });

  it("does not exempt digits that are only shaped like a location in a message line", () => {
    expect(scrubStack("Error: lookup failed for :1:2345678")).toBe("Error: lookup failed for :1:[num]");
    expect(scrubStack("Error: call 0501234567")).toBe("Error: call [num]");
  });

  it("handles CRLF, a trailing newline, an empty stack and one huge line", () => {
    expect(scrubStack("Error: a\r\n    at f (x.js:1:2)\r\n")).toBe("Error: a\n    at f (x.js:1:2)");
    expect(scrubStack("")).toBe("");
    expect(scrubStack("e ".repeat(100_000)).length).toBeLessThanOrEqual(CLIENT_ERROR_LIMITS.stack);
  });

  it("never exceeds 2000 characters", () => {
    const wide = Array.from({ length: 12 }, () => `    at f (${"p ".repeat(200)}:1:2)`).join("\n");
    expect(scrubStack(wide).length).toBeLessThanOrEqual(2000);
  });
});

describe("scrubRoute", () => {
  it("keeps screen names and course ids", () => {
    expect(scrubRoute("/")).toBe("/");
    expect(scrubRoute("/learn")).toBe("/learn");
    expect(scrubRoute("/lesson/u01.l1")).toBe("/lesson/u01.l1");
    expect(scrubRoute("/checkpoint/u05")).toBe("/checkpoint/u05");
    expect(scrubRoute("/settings/storage")).toBe("/settings/storage");
    expect(scrubRoute("/lesson-complete")).toBe("/lesson-complete");
  });

  it("replaces every segment after /i/ and /add/", () => {
    expect(scrubRoute("/i/ABCDEFGHJK")).toBe("/i/:param");
    expect(scrubRoute("/add/abcdefghjk")).toBe("/add/:param");
    expect(scrubRoute("/add/dana/extra")).toBe("/add/:param/:param");
    expect(scrubRoute("arabicduolingo://add/ABCDEFGHJK")).toBe("/add/:param");
    expect(scrubRoute("/I/xyz")).toBe("/I/:param");
  });

  it("replaces id-like segments", () => {
    expect(scrubRoute("/friends/0198f0a2-1b3c-7def-8123-456789abcdef")).toBe("/friends/:param");
    expect(scrubRoute("/friends/0198f0a2b3c47def")).toBe("/friends/:param");
    expect(scrubRoute("/u/@dana")).toBe("/u/:param");
    expect(scrubRoute("/u/dana%40example.com")).toBe("/u/:param");
    expect(scrubRoute("/x/9876543210")).toBe("/x/:param");
    expect(scrubRoute("/x/ABCD2345")).toBe("/x/:param");
    expect(scrubRoute("/x/user1234abcd")).toBe("/x/:param");
    expect(scrubRoute("/x/averyveryverylongsegmentname")).toBe("/x/:param");
  });

  it("drops the origin, query and fragment", () => {
    expect(scrubRoute("https://arabic-api.example.workers.dev/lesson/u01.l1?code=ABCDEFGHJK#frag")).toBe("/lesson/u01.l1");
    expect(scrubRoute("/account?signedIn=1")).toBe("/account");
    expect(scrubRoute("")).toBe("/");
  });

  it("is idempotent and bounded", () => {
    const once = scrubRoute("/add/ABCDEFGHJK");
    expect(scrubRoute(once)).toBe(once);
    expect(scrubRoute("/a".repeat(500)).length).toBeLessThanOrEqual(CLIENT_ERROR_LIMITS.route);
  });
});

describe("scrubClientError", () => {
  const dirty = {
    appVersion: "1.2.13",
    platform: "web",
    kind: "unhandled",
    name: "Error",
    message: "failed for dana@example.com with Bearer abc123",
    stack: "Error: x 0501234567\n    at f (a.js:1:2)",
    route: "/add/ABCDEFGHJK",
    at: AT,
  } as const;

  it("scrubs every free-text field and keeps the rest", () => {
    const out = scrubClientError(dirty);
    expect(out).toEqual({
      appVersion: "1.2.13",
      platform: "web",
      kind: "unhandled",
      name: "Error",
      message: "failed for [email] with Bearer [token]",
      stack: "Error: x [num]\n    at f (a.js:1:2)",
      route: "/add/:param",
      at: AT,
    });
    expect(ClientErrorReport.safeParse(out).success).toBe(true);
  });

  it("omits stack and route when absent and stays within the schema after scrubbing", () => {
    const { stack: _s, route: _r, ...bare } = dirty;
    const out = scrubClientError(bare);
    expect("stack" in out).toBe(false);
    expect("route" in out).toBe(false);
    // Short emails become longer words: the result must still fit.
    const tight = scrubClientError({ ...dirty, message: "a@b.co ".repeat(60).slice(0, 300), name: "n@b.co".repeat(13) });
    expect(ClientErrorReport.safeParse(tight).success).toBe(true);
  });

  it("scrubs a hostile appVersion and name", () => {
    const out = scrubClientError({ ...dirty, appVersion: "dana@example.com", name: "0198f0a2-1b3c-7def-8123-456789abcdef" });
    expect(out.appVersion).toBe("[email]");
    expect(out.name).toBe("[id]");
  });
});
