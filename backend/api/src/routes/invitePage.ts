import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import { inviteCodes, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { parseInviteCode } from "../friends/inviteCode";
import { createRateLimiter } from "../lib/rateLimit";

/** Page views per client IP per minute. Best effort (per isolate), like every limit in this Worker. */
const VIEWS_PER_MINUTE = 60;

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch] ?? ch);

type Inviter = { displayName: string; handle: string | null };

/**
 * The landing page of a shared invite link (https://<host>/i/<code>). Everything the page says about a person is the
 * inviter's display name and handle, HTML-escaped; the code in the links is a validated one (letters and digits only).
 * No script, no cookie, no image, no external request, and a CSP that forbids all of those.
 */
function page(code: string | null, inviter: Inviter | null): string {
  const appLink = code === null ? "arabicduolingo://friends" : `arabicduolingo://add/${code}`;
  const webLink = code === null ? "/" : `/add/${code}`;
  const who = inviter
    ? `<p class="who"><bdi>${escapeHtml(inviter.displayName)}</bdi>${
        inviter.handle ? ` <bdi dir="ltr" class="handle">@${escapeHtml(inviter.handle)}</bdi>` : ""
      } מזמין/ה אותך ללמוד יחד ערבית מדוברת.</p>`
    : `<p class="who">הוזמנתם ללמוד ערבית מדוברת.</p>`;
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>הזמנה ללמוד ערבית מדוברת</title>
<style>
  :root { --bg: #ffffff; --fg: #1a1a1a; --muted: #555555; --brand: #1b6b50; --on-brand: #ffffff; --line: #d9d9d9; }
  @media (prefers-color-scheme: dark) { :root { --bg: #111111; --fg: #f2f2f2; --muted: #b5b5b5; --brand: #3fb98d; --on-brand: #0b1f17; --line: #333333; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 17px/1.6 system-ui, sans-serif; }
  main { max-width: 480px; margin: 0 auto; padding: 48px 16px; text-align: center; }
  h1 { font-size: 26px; margin: 0 0 16px; }
  .who { font-size: 19px; margin: 0 0 32px; }
  .handle { color: var(--muted); }
  .btn { display: block; box-sizing: border-box; min-height: 48px; padding: 12px 16px; margin: 0 0 12px; border-radius: 12px; text-decoration: none; font-weight: 600; }
  .primary { background: var(--brand); color: var(--on-brand); }
  .secondary { border: 2px solid var(--line); color: var(--fg); }
  .note { color: var(--muted); font-size: 15px; margin-top: 32px; }
</style>
</head>
<body>
<main>
  <h1>ערבית מדוברת</h1>
  ${who}
  <a class="btn primary" href="${appLink}">פתיחה באפליקציה</a>
  <a class="btn secondary" href="${webLink}">להמשיך בדפדפן</a>
  <p class="note">אם האפליקציה עדיין לא מותקנת, אפשר להמשיך בדפדפן.</p>
</main>
</body>
</html>
`;
}

/**
 * GET /i/:code, served by the Worker (`run_worker_first` has `/i/*`) and public. An unknown or malformed code gets the
 * same page without the inviter: it does not say whether a code exists beyond what the page itself shows.
 */
export function invitePageRoutes(deps: Pick<AppDeps, "now">) {
  const r = new Hono<AppEnv>();
  const limiter = createRateLimiter();

  r.get("/:code", async (c) => {
    const headers = {
      // Personal data (a name) that can change or be withdrawn: never stored by a cache.
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Robots-Tag": "noindex",
    };
    // Cloudflare always sets CF-Connecting-IP; X-Forwarded-For is client-controlled and is not read.
    const ip = c.req.header("cf-connecting-ip") ?? "unknown";
    const verdict = limiter.hit(`invite-page:${ip}`, VIEWS_PER_MINUTE, 60_000, deps.now().getTime());
    if (!verdict.ok) return c.text("Too many requests.", 429, { ...headers, "Retry-After": String(verdict.retryAfterSeconds) });

    const code = parseInviteCode(c.req.param("code"));
    let inviter: Inviter | null = null;
    if (code !== null) {
      const [row] = await db(c.env)
        .select({ displayName: users.displayName, handle: users.handle })
        .from(inviteCodes)
        .innerJoin(users, eq(users.id, inviteCodes.userId))
        .where(eq(inviteCodes.code, code))
        .limit(1);
      inviter = row ?? null;
    }
    return c.html(page(code, inviter), 200, headers);
  });

  return r;
}
