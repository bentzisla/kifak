import { Hono } from "hono";
import type { AppEnv } from "../env";

/**
 * The public page that explains how to delete an account (Google Play requires a web page for it, ADR 0007 §1).
 * A fixed string: no request data goes into it, so there is nothing to escape and nothing personal on it.
 */
const DELETE_PAGE = `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>מחיקת חשבון · כיפכ</title>
<style>
  :root { --bg: #ffffff; --fg: #1a1a1a; --muted: #555555; --line: #d9d9d9; }
  @media (prefers-color-scheme: dark) { :root { --bg: #111111; --fg: #f2f2f2; --muted: #b5b5b5; --line: #333333; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 17px/1.6 system-ui, sans-serif; }
  main { max-width: 640px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  h2 { font-size: 20px; margin: 32px 0 8px; }
  p, li { margin: 8px 0; }
  .note { color: var(--muted); }
  hr { border: 0; border-top: 1px solid var(--line); margin: 40px 0; }
</style>
</head>
<body>
<main>
  <h1>מחיקת חשבון</h1>
  <p class="note">כיפכ · ערבית מדוברת</p>

  <h2>איך מוחקים את החשבון</h2>
  <p>באפליקציה:</p>
  <ol>
    <li>פתחו את הלשונית <b>פרופיל</b>.</li>
    <li>בחרו <b>חשבון</b>.</li>
    <li>בחרו <b>מחיקת חשבון</b> ואשרו.</li>
  </ol>
  <p>באפליקציית הרשת (<a href="/">פתחו את האפליקציה בדפדפן</a>): התחברו עם אותו חשבון Google ופעלו באותם שלבים: פרופיל, חשבון, מחיקת חשבון.</p>

  <h2>מה נמחק</h2>
  <ul>
    <li>פרטי החשבון: מזהה Google, כתובת הדוא&quot;ל, השם והתמונה.</li>
    <li>כל ההתקדמות שנשמרה בחשבון: השיעורים שהושלמו, התרגולים, הרצף וה-XP.</li>
    <li>כל ההתחברויות הפעילות של החשבון, בכל המכשירים.</li>
  </ul>
  <p><b>המחיקה מיידית וקבועה.</b> אי אפשר לשחזר את החשבון או את הנתונים שנמחקו.</p>
  <p>נתונים ששמורים רק על המכשיר שלכם נשארים בו, ואינם חלק מהחשבון. הם נמחקים כשמסירים את האפליקציה או מנקים את נתוניה.</p>

  <hr>

  <section lang="en" dir="ltr">
    <h1>Delete your account</h1>
    <p>In the app: open the <b>Profile</b> tab, choose <b>Account</b>, then <b>Delete account</b> and confirm. In the web app, sign in with the same Google account and follow the same steps.</p>
    <p>Deleting the account removes your Google ID, email address, name and picture, all progress stored in the account, and every signed-in session on every device. Deletion is immediate and permanent and cannot be undone. Data kept only on your own device is not part of the account; it is removed when you uninstall the app or clear its data.</p>
  </section>
</main>
</body>
</html>
`;

/** Routes served by the Worker (not the asset layer) under /account (`run_worker_first` in wrangler.jsonc). */
export function accountRoutes() {
  const r = new Hono<AppEnv>();
  r.get("/delete", (c) =>
    c.html(DELETE_PAGE, 200, {
      "Cache-Control": "public, max-age=3600",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    }),
  );
  return r;
}
