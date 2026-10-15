import { AuthResponse } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { decodeJwt } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { clock, client, countRows, googleToken, makeApp, T0, testEnv } from "./helpers";

beforeEach(() => {
  clock.ms = T0;
});

const PATH = "/v1/auth/google/web-callback";
const FORM = "application/x-www-form-urlencoded";

const userBySub = (sub: string) => env.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(sub).first<Record<string, any>>();

/** What Google Identity Services makes the browser send: a form post with the credential, plus the CSRF cookie. */
function post(c: ReturnType<typeof client>, fields: Record<string, string | undefined>, opts: { cookie?: string; contentType?: string; ip?: string } = {}) {
  const body = new URLSearchParams(Object.entries(fields).filter((e): e is [string, string] => e[1] !== undefined)).toString();
  return c.call(PATH, {
    method: "POST",
    body,
    ip: opts.ip,
    headers: { "content-type": opts.contentType ?? FORM, ...(opts.cookie === undefined ? {} : { cookie: opts.cookie }) },
  });
}

/** The JSON data block and the script text of the success page. */
function parseHandoff(html: string) {
  const data = /<script type="application\/json" id="auth-handoff">([\s\S]*?)<\/script>/.exec(html)?.[1];
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  return { data, script };
}

const sha256Base64 = async (text: string) => {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
};

describe("POST /v1/auth/google/web-callback", () => {
  it("signs in and answers with a page that hands the tokens to the web app, with no token in a header or a URL", async () => {
    const c = client();
    const idToken = await googleToken({ name: "Dana Levi" });
    const res = await post(c, { credential: idToken, g_csrf_token: "csrf-1" }, { cookie: "g_csrf_token=csrf-1" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");

    const { data, script } = parseHandoff(res.text);
    const auth = AuthResponse.parse(JSON.parse(data!));
    expect(auth.user.displayName).toBe("Dana Levi");
    expect(auth.user.id).toBe((await userBySub(decodeJwt(idToken).sub!))?.["id"]);

    // The tokens are in the body (a data block) and nowhere else: not in a header, not in a redirect, not in the script.
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("set-cookie")).toBeNull();
    for (const [name, value] of res.headers) {
      expect(value, name).not.toContain(auth.accessToken);
      expect(value, name).not.toContain(auth.refreshToken);
      expect(value, name).not.toContain(idToken);
    }
    expect(script).not.toContain(auth.accessToken);
    expect(script).not.toContain(auth.refreshToken);
    // The only URLs the page can send the browser to are fixed paths of the app.
    expect(script).toContain('location.replace(ok?"/account?signedIn=1":"/account?signInError=1")');
    expect(script).toContain('sessionStorage.setItem("auth.handoff"');
    expect(res.text).not.toContain("http://");
    expect(res.text).not.toMatch(/(src|href)="https?:/);

    // It is a real session: the access token works and the refresh token rotates.
    expect((await c.call("/v1/me", { bearer: auth.accessToken })).status).toBe(200);
    expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: auth.refreshToken })).status).toBe(200);
  });

  it("is locked down by a strict Content-Security-Policy that allows exactly the one inline script", async () => {
    const c = client();
    const res = await post(c, { credential: await googleToken(), g_csrf_token: "t" }, { cookie: "g_csrf_token=t" });
    expect(res.status).toBe(200);
    const csp = res.headers.get("content-security-policy")!;
    const { script } = parseHandoff(res.text);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain(`script-src 'sha256-${await sha256Base64(script!)}'`);
    expect(csp).not.toContain("unsafe");
    expect(csp).not.toMatch(/https?:/); // no external resources
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    // Exactly two script elements: the data block (never executed) and the one hashed script.
    expect(res.text.match(/<script/g)).toHaveLength(2);
  });

  it("escapes the JSON so a name cannot break out of its data block", async () => {
    const c = client();
    const name = '</script><script>alert(1)</script>&\u2028<!--';
    const res = await post(c, { credential: await googleToken({ name }), g_csrf_token: "t" }, { cookie: "g_csrf_token=t" });
    expect(res.status).toBe(200);
    expect(res.text.match(/<script/g)).toHaveLength(2);
    expect(res.text).not.toContain("alert(1)</script>");
    const { data } = parseHandoff(res.text);
    expect(data).not.toMatch(/[<>&\u2028\u2029]/);
    // It still parses back to the same account.
    expect(AuthResponse.parse(JSON.parse(data!)).user.id).toBeTruthy();
  });

  it("rejects a missing, empty or different CSRF cookie with 400 and creates nothing", async () => {
    const c = client();
    const cases: [string, { cookie?: string; field?: string }][] = [
      ["no cookie", { field: "abc" }],
      ["no form field", { cookie: "g_csrf_token=abc" }],
      ["neither", {}],
      ["different value", { cookie: "g_csrf_token=abc", field: "abd" }],
      ["empty cookie and field", { cookie: "g_csrf_token=", field: "" }],
      ["a prefix of the cookie", { cookie: "g_csrf_token=abcdef", field: "abc" }],
      ["another cookie name", { cookie: "csrf=abc", field: "abc" }],
    ];
    for (const [name, { cookie, field }] of cases) {
      const idToken = await googleToken();
      const res = await post(c, { credential: idToken, g_csrf_token: field }, { cookie });
      expect(res.status, name).toBe(400);
      expect(res.headers.get("content-type"), name).toContain("text/html");
      expect(res.text, name).not.toContain("auth-handoff");
      expect(res.text, name).not.toContain(idToken);
      expect(await userBySub(decodeJwt(idToken).sub!), name).toBeNull();
    }
  });

  it("checks the CSRF token before it looks at the credential", async () => {
    // A throwing key resolver proves Google's keys are not even fetched for a forged post.
    let keyFetches = 0;
    const c = client(
      makeApp({
        googleJwks: async () => {
          keyFetches++;
          throw new TypeError("must not be called");
        },
      }),
    );
    const res = await post(c, { credential: await googleToken(), g_csrf_token: "a" }, { cookie: "g_csrf_token=b" });
    expect(res.status).toBe(400);
    expect(keyFetches).toBe(0);
  });

  it("answers a bad credential with a 401 page that echoes nothing and creates no account", async () => {
    const c = client();
    for (const [make, back] of [
      [() => googleToken({ email_verified: false, email: "secret.person@example.com", name: "Secret Person" }), "/account?signInError=unverified"],
      [() => googleToken({ aud: "someone-else.apps.googleusercontent.com" }), "/account?signInError=1"],
      [() => googleToken({}, { signWith: "attacker" }), "/account?signInError=1"],
      [async () => "not-a-jwt", "/account?signInError=1"],
    ] as const) {
      const idToken = await make();
      const res = await post(c, { credential: idToken, g_csrf_token: "t" }, { cookie: "g_csrf_token=t" });
      expect(res.status).toBe(401);
      expect(res.headers.get("content-type")).toContain("text/html");
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.text).not.toContain("auth-handoff");
      expect(res.text).not.toContain("<script");
      for (const leak of ["secret.person", "Secret Person", idToken.slice(5, 25)]) expect(res.text).not.toContain(leak);
      expect(res.headers.get("content-security-policy")).not.toContain("script-src");
      // The unverified email has its own message in the app; every other failure is the generic one.
      expect(res.text).toContain(back);
    }
    // The account of the first (unverified) token was never created.
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE email = 'secret.person@example.com'").first<{ n: number }>();
    expect(row?.n).toBe(0);
  });

  it("answers 400 for a missing credential or a body that is not a form, and 413 for a huge one", async () => {
    const c = client();
    expect((await post(c, { g_csrf_token: "t" }, { cookie: "g_csrf_token=t" })).status).toBe(400);
    expect((await post(c, { credential: "", g_csrf_token: "t" }, { cookie: "g_csrf_token=t" })).status).toBe(400);
    expect((await post(c, { credential: "x".repeat(8193), g_csrf_token: "t" }, { cookie: "g_csrf_token=t" })).status).toBe(400);
    const json = await post(c, { credential: await googleToken(), g_csrf_token: "t" }, { cookie: "g_csrf_token=t", contentType: "application/json" });
    expect(json.status).toBe(400);
    const big = await c.call(PATH, { method: "POST", body: `credential=${"x".repeat(20_000)}`, headers: { "content-type": FORM, cookie: "g_csrf_token=t" } });
    expect(big.status).toBe(413);
  });

  it("answers 503 while sign-in is not configured, creating nothing", async () => {
    for (const over of [{ GOOGLE_CLIENT_IDS: "" }, { JWT_SECRET: "too-short" }]) {
      const c = client(makeApp(), testEnv(over));
      const idToken = await googleToken();
      const res = await post(c, { credential: idToken, g_csrf_token: "t" }, { cookie: "g_csrf_token=t" });
      expect(res.status).toBe(503);
      expect(res.text).not.toContain("auth-handoff");
      expect(await userBySub(decodeJwt(idToken).sub!)).toBeNull();
    }
  });

  it("answers 503 when Google's keys cannot be fetched", async () => {
    const c = client(
      makeApp({
        googleJwks: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    );
    const res = await post(c, { credential: await googleToken(), g_csrf_token: "t" }, { cookie: "g_csrf_token=t" });
    expect(res.status).toBe(503);
  });

  it("is public, limited to 10 a minute per IP, and a GET is not a sign-in", async () => {
    const c = client();
    const ip = "198.51.100.77";
    for (let i = 0; i < 10; i++) expect((await post(c, {}, { ip })).status).toBe(400);
    expect((await post(c, {}, { ip })).status).toBe(429);
    expect((await post(c, {}, { ip: "198.51.100.78" })).status).toBe(400); // another address is not affected
    // Other methods are not public: the gate answers 401 before the router is reached.
    expect((await c.call(PATH)).status).toBe(401);
  });

  it("opens an ordinary account session on the same user as the JSON sign-in", async () => {
    const c = client();
    const first = await c.signIn({ name: "Same Person" });
    const sub = decodeJwt(first.idToken).sub!;
    const res = await post(c, { credential: await googleToken({ sub, email: decodeJwt(first.idToken)["email"] as string }), g_csrf_token: "t" }, { cookie: "g_csrf_token=t" });
    const auth = AuthResponse.parse(JSON.parse(parseHandoff(res.text).data!));
    expect(auth.user.id).toBe(first.user.id);
    expect(await countRows("auth_sessions", first.user.id)).toBe(2);
    const labels = await env.DB.prepare("SELECT device_label FROM auth_sessions WHERE user_id = ?").bind(first.user.id).all<{ device_label: string | null }>();
    expect(labels.results.map((r) => r.device_label).sort()).toEqual([null, "web"]);
  });
});
