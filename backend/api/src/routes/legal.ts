import { Hono } from "hono";
import type { AppEnv } from "../env";

/**
 * The public privacy policy (/privacy) and terms of use (/terms): Google Play requires a privacy policy URL and, for the
 * friends feature (user-chosen names and handles), terms that say what is not allowed. These strings ARE the published
 * text; `docs/privacy-policy.md` points here. Fixed strings with no request data, so nothing to escape.
 * A change of substance updates UPDATED_HE / UPDATED_EN and says so in the app's What's new (policy §8).
 */
const UPDATED_HE = "22 בנובמבר 2026";
const UPDATED_EN = "22 November 2026";
const CONTACT = "kifak.app@gmail.com";

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · כיפכ</title>
<style>
  :root { --bg: #ffffff; --fg: #1a1a1a; --muted: #555555; --line: #d9d9d9; --link: #0b6e7a; }
  @media (prefers-color-scheme: dark) { :root { --bg: #111111; --fg: #f2f2f2; --muted: #b5b5b5; --line: #333333; --link: #6fd0dc; } }
  body { margin: 0; background: var(--bg); color: var(--fg); font: 17px/1.6 system-ui, sans-serif; }
  main { max-width: 680px; margin: 0 auto; padding: 32px 16px 64px; }
  h1 { font-size: 28px; margin: 0 0 8px; }
  h2 { font-size: 20px; margin: 32px 0 8px; }
  p, li { margin: 8px 0; }
  a { color: var(--link); }
  .note { color: var(--muted); }
  hr { border: 0; border-top: 1px solid var(--line); margin: 48px 0; }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
}

export const PRIVACY_PAGE = page(
  "מדיניות פרטיות",
  `<h1>מדיניות פרטיות</h1>
<p class="note">כיפכ · עודכן לאחרונה: ${UPDATED_HE} · <a href="#en">English</a> · <a href="/terms">תנאי שימוש</a></p>
<p>כיפכ היא אפליקציה ללימוד ערבית מדוברת. אפשר ללמוד בה בלי חשבון. המדיניות הזאת מסבירה מה נשמר, איפה, למה ולכמה זמן.</p>

<h2>1. בלי חשבון</h2>
<ul>
  <li><b>ההתקדמות נשמרת רק במכשיר שלך</b>: שיעורים, חזרות, רצף, XP וההגדרות. היא לא נשלחת לשום מקום.</li>
  <li><b>הקלטות</b>: בתרגילי דיבור האפליקציה שומרת את ההקלטה הראשונה והאחרונה של כל יחידה, כדי שאפשר יהיה לשמוע את ההתקדמות. ההקלטות נשמרות <b>רק במכשיר הזה</b>, לא נשלחות לשום מקום, ואפשר למחוק אותן בהגדרות (מחיקת ההקלטות שלי) או באיפוס ההתקדמות.</li>
  <li><b>זיהוי דיבור</b>: בדיקת הדיבור האוטומטית משתמשת בזיהוי הדיבור של הטלפון. כשאין בטלפון זיהוי ערבית מובנה, הדיבור נשלח לזיהוי בשירות של Google (באנדרואיד), או בשירות הדיבור של הדפדפן באתר (בכרום: Google). את התוצאה רק האפליקציה קוראת, והיא לא נשמרת אצלנו. אפשר לכבות את בדיקת הדיבור האוטומטית בהגדרות ולבדוק לבד.</li>
  <li><b>דיווחי תקלות</b>: כשהאפליקציה נתקלת בשגיאה היא שולחת לשרת שלנו דיווח קצר בלי שום פרט מזהה (בלי שם, אימייל, מזהה משתמש או מכשיר, ובלי מה שהקלדת). הדיווח נשמר ביומני השרת כמה ימים ונמחק.</li>
  <li><b>נתוני שימוש אנונימיים</b> (אפשר לכבות): כדי לשפר את הקורס, האפליקציה שולחת לשרת שלנו, פעם ביום לכל היותר, סיכום קצר של ימי הלימוד: באילו שיעורים למדת, כמה זמן לקח כל אחד, אם הושלם או באיזה תרגיל נעצר, שיעור התשובות הנכונות בניסיון ראשון, זמן תשובה חציוני לכל סוג תרגיל, כמה תרגילי דיבור והאזנה דולגו, כמה חזרות נעשו ואם היעד היומי הושג; ואיתו גרסת האפליקציה והפלטפורמה (android, ios או web). הסיכום מזוהה רק במספר אקראי שנוצר במכשיר. המספר לא קשור לחשבון, לשם או למכשיר, ומתחלף באיפוס ההתקדמות או כשמכבים ומדליקים את המתג. לא נשלחים התשובות עצמן, הקלטות, טקסט שהקלדת, שם או אימייל, ואיננו שומרים את כתובת ה-IP. כך גם כשמחוברים לחשבון: הסיכום לא מקושר לחשבון. כל שורה נמחקת 180 יום אחרי היום שהיא מתארת; אחר כך נשארים רק סיכומים חודשיים לכל שיעור, בלי המספר האקראי. מכבים בהגדרות, במתג "שיפור הקורס: שליחת נתוני שימוש אנונימיים". כשהמתג כבוי שום דבר לא נשלח ושום דבר לא נשמר לשליחה.</li>
  <li><b>תוכן</b>: האפליקציה מורידה חבילות תוכן (שיעורים וקטעי שמע) מהשרת שלנו. ההורדה לא מזהה אותך.</li>
</ul>

<h2>2. עם חשבון Google (רשות)</h2>
<p>כשמתחברים עם Google, השרת שלנו (ב-Cloudflare) שומר:</p>
<ul>
  <li><b>פרטי החשבון</b>: המזהה שלך ב-Google, האימייל, שם התצוגה (בהתחלה השם הפרטי מ-Google; אפשר לשנות), שם משתמש אם בחרת, וקישור לתמונה מ-Google.</li>
  <li><b>ההתקדמות</b>: מה עשית בכל שיעור וחזרה (איזה שלב, יום, XP, דיוק, הציון של כל מילה והזמן, סוג התרגיל), וההגדרות שעוברות בין מכשירים (שם, פנייה בלשון זכר או נקבה, יעד יומי, תעתיק, בדיקת דיבור, רמת אתגר). כל מכשיר מזוהה במספר אקראי, לא בפרטי המכשיר.</li>
  <li><b>התחברות</b>: לכל מכשיר מחובר נשמר אסימון כניסה מוצפן (גיבוב) עם תווית המכשיר (android, ios או web), עד 180 יום מהשימוש האחרון.</li>
  <li><b>חברים</b> (רק אם משתמשים בזה): את מי עוקבים אחריך ואחרי מי, בקשות, חסימות, קישור ההזמנה שלך, דיווחים על משתמשים, ותזכורות קצרות בין חברים (נמחקות אחרי 7 ימים).</li>
  <li><b>דיווח על בעיה בתרגיל או במסך</b> (רק כשבחרת לשלוח): סיבת הדיווח, הערה אם כתבת, התרגיל, מה ענית, גרסת האפליקציה, ואם השארת אותו: צילום מסך. צילום מסך יכול להראות מה שהיה על המסך (למשל שם). דיווח נמחק 180 יום אחרי שטופל, ולכל היותר שנה אחרי שנשלח; צילום המסך נמחק איתו.</li>
</ul>
<p><b>ההקלטות שלך לא נשלחות לשרת גם כשמחוברים.</b></p>

<h2>3. מי רואה מה</h2>
<ul>
  <li><b>בעל החשבון</b> רואה את כל המידע שלו.</li>
  <li><b>כל מי שיש לו את קישור ההזמנה שלך</b>: שם התצוגה ושם המשתמש.</li>
  <li><b>כל משתמש מחובר</b>: יכול לחפש אותך לפי שם משתמש (אם יש לך ובחרת שיהיה אפשר למצוא אותך), ולראות שם ושם משתמש.</li>
  <li><b>מי שאישרת שיעקוב אחריך</b>: תמונה, רצף, היום האחרון שלמדת, ימי הלימוד השבוע, כמה מילים התחזקו השבוע, היחידה והרמה; בפרופיל גם הרצף הארוך, XP כולל וגרף של ימים.</li>
  <li><b>אף אחד</b> לא רואה את האימייל או את המזהה ב-Google. אין דירוג לפי XP.</li>
  <li><b>אנחנו</b>: קוראים דיווחי בעיות, ואת נתוני השימוש האנונימיים (סעיף 1), כדי לתקן את הקורס. לא מוכרים מידע, אין פרסומות, ואין כלי מעקב או ניתוח של צד שלישי.</li>
</ul>

<h2>4. צדדים שלישיים</h2>
<ul>
  <li><b>Google</b>: התחברות; התמונה שלך נטענת מהשרתים של Google; וזיהוי הדיבור כשאין זיהוי בתוך הטלפון (סעיף 1).</li>
  <li><b>Cloudflare</b>: מארח את השרת, מסד הנתונים והיומנים.</li>
  <li><b>גיבוי של אנדרואיד</b>: האפליקציה לא מכניסה לגיבוי של Google את ההתקדמות, את ההקלטות או את פרטי ההתחברות. בהחלפת טלפון, ההתקדמות עוברת רק דרך חשבון.</li>
</ul>

<h2>5. כמה זמן ומחיקה</h2>
<ul>
  <li><b>במכשיר</b>: עד שמוחקים (איפוס ההתקדמות, מחיקת ההקלטות, או הסרת האפליקציה). בהתנתקות אפשר לבחור להשאיר את ההתקדמות במכשיר או להסיר אותה; הסרה קורית רק אחרי שכל ההתקדמות הגיעה לחשבון.</li>
  <li><b>בשרת</b>: עד שמוחקים את החשבון. מחיקת חשבון (באפליקציה: פרופיל, חשבון, מחיקת חשבון; או לפי <a href="/account/delete">דף המחיקה</a>) מוחקת מיד את כל הנתונים שלך ממסד הנתונים: פרטים, התקדמות, חברים, הזמנות, דיווחים וצילומי מסך. גיבויים אוטומטיים של מסד הנתונים פגים תוך 30 יום לכל היותר, ויומני השרת תוך כמה ימים.</li>
  <li><b>נתוני השימוש האנונימיים</b> (סעיף 1) לא מקושרים לחשבון, ולכן מחיקת חשבון לא מוחקת אותם. הם נמחקים מעצמם אחרי 180 יום, ואיפוס ההתקדמות במכשיר מחליף את המספר האקראי.</li>
  <li>ההרשאה שנתת ל-Google נשארת עד שמבטלים אותה בחשבון Google.</li>
</ul>

<h2>6. ילדים</h2>
<p>כיפכ מיועדת לבני 13 ומעלה. מי שמתחת לגיל 13 לא אמור ליצור חשבון. אם נודע לנו שנוצר חשבון של ילד מתחת לגיל 13, נמחק אותו.</p>

<h2>7. הזכויות שלך</h2>
<p>אפשר לבקש לראות את המידע שלך, לתקן או למחוק אותו. את רוב זה אפשר לעשות לבד באפליקציה (שינוי שם, מחיקת הקלטות, מחיקת חשבון). לכל בקשה אחרת: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>8. שינויים</h2>
<p>כשהמדיניות משתנה, נעדכן את התאריך למעלה, ועל שינוי מהותי נודיע באפליקציה.</p>

<h2>9. יצירת קשר</h2>
<p><a href="mailto:${CONTACT}">${CONTACT}</a></p>

<hr>

<section id="en" lang="en" dir="ltr">
<h1>Privacy policy</h1>
<p class="note">Kifak · Last updated: ${UPDATED_EN} · <a href="/terms#en">Terms of use</a></p>
<p>Kifak is an app for learning spoken Arabic. It works without an account. This policy says what is kept, where, why and for how long.</p>

<h2>1. Without an account</h2>
<ul>
  <li><b>Your progress stays on your device</b> (lessons, reviews, streak, XP, settings). It is not sent anywhere.</li>
  <li><b>Recordings</b>: in speaking exercises the app keeps the first and the latest recording of each unit, so you can hear your progress. They are kept <b>on this device only</b>, never sent anywhere, and you can delete them in Settings ("delete my recordings") or by resetting your progress.</li>
  <li><b>Speech recognition</b>: the automatic speech check uses the phone's speech recognizer. When the phone has no built-in Arabic recognition, your speech is sent to Google's recognition service (Android), or to the browser's speech service on the web (Google in Chrome). Only the app reads the result; we do not store it. You can turn the automatic check off in Settings and check yourself.</li>
  <li><b>Error reports</b>: when the app hits an error it sends our server a short report with nothing that identifies you (no name, email, user or device id, nothing you typed). It is kept in the server logs for a few days.</li>
  <li><b>Anonymous usage data</b> (you can turn it off): to improve the course, the app sends our server, at most once a day, a short summary of your study days: which lessons you played, how long each took, whether it was finished or at which exercise it was left, the share of answers right on the first try, the median answer time per exercise kind, how many speaking and listening exercises were skipped, how many reviews were done and whether the daily goal was met; with it the app version and the platform (android, ios or web). The summary is identified only by a random number made on the device. The number is not tied to an account, a name or the device, and it changes when you reset your progress or turn the switch off and on. Your answers, recordings, anything you typed, your name and your email are not sent, and we do not store the IP address. The same holds when you are signed in: the summary is not linked to your account. Each row is deleted 180 days after the day it describes; after that only monthly totals per lesson remain, without the random number. Turn it off in Settings, with the switch "שיפור הקורס: שליחת נתוני שימוש אנונימיים" (improving the course: sending anonymous usage data). While it is off nothing is sent and nothing is kept for sending.</li>
  <li><b>Content</b>: the app downloads content packs (lessons and audio) from our server. The download does not identify you.</li>
</ul>

<h2>2. With a Google account (optional)</h2>
<p>When you sign in with Google, our server (on Cloudflare) keeps:</p>
<ul>
  <li><b>Account details</b>: your Google account id, email, display name (initially your Google first name; you can change it), an optional handle, and a link to your Google photo.</li>
  <li><b>Progress</b>: what you did in each lesson and review (step, day, XP, accuracy, the grade and time of each item, the exercise kind), and the settings that move between devices (name, how the app addresses you, daily goal, transliteration, speech check, challenge level). Each device is identified by a random number, not by anything about the device.</li>
  <li><b>Sign-in</b>: per signed-in device, a hashed refresh token with a device label (android, ios or web), for up to 180 days after its last use.</li>
  <li><b>Friends</b> (only if you use them): who follows you and whom you follow, requests, blocks, your invite link, reports about users, and short nudges between friends (deleted after 7 days).</li>
  <li><b>Problem reports</b> (only when you choose to send one): the reason, your note if you wrote one, the exercise, your answer, the app version and, if you leave it attached, a screenshot. A screenshot can show what was on the screen (a name, for example). A report is deleted 180 days after it was handled and at most one year after it was sent; its screenshot goes with it.</li>
</ul>
<p><b>Your recordings are never sent to the server, signed in or not.</b></p>

<h2>3. Who sees what</h2>
<ul>
  <li><b>You</b> see everything of yours.</li>
  <li><b>Anyone with your invite link</b>: your display name and handle.</li>
  <li><b>Any signed-in user</b>: can find you by handle (if you have one and chose to be findable) and see your name and handle.</li>
  <li><b>People you approved as followers</b>: your photo, streak, last active day, active days this week, words strengthened this week, current unit and level; on your profile also your longest streak, total XP and a day chart.</li>
  <li><b>Nobody</b> sees your email or Google id. Nothing ranks people by XP.</li>
  <li><b>We</b> read problem reports, and the anonymous usage data (section 1), to fix the course. We do not sell data or show ads, and there is no third-party tracking or analytics tool.</li>
</ul>

<h2>4. Third parties</h2>
<ul>
  <li><b>Google</b>: sign-in; your photo loads from Google's servers; speech recognition when the phone has none built in (section 1).</li>
  <li><b>Cloudflare</b>: hosts the server, the database and the logs.</li>
  <li><b>Android backup</b>: the app does not put your progress, recordings or sign-in details into Google's phone backup. When you change phones, progress moves only through an account.</li>
</ul>

<h2>5. Retention and deletion</h2>
<ul>
  <li><b>On the device</b>: until you delete it (reset progress, delete recordings, or uninstall). When you sign out you choose whether to keep your progress on the device or remove it; removal happens only after all of it has reached your account.</li>
  <li><b>On the server</b>: until you delete your account. Deleting it (in the app: Profile, Account, Delete account; or see the <a href="/account/delete">deletion page</a>) immediately deletes all your data from the database: details, progress, friends, invites, reports and screenshots. Automatic database backups expire within at most 30 days, server logs within a few days.</li>
  <li><b>The anonymous usage data</b> (section 1) is not linked to an account, so deleting an account does not delete it. It is deleted by itself after 180 days, and resetting your progress on the device changes the random number.</li>
  <li>The permission you gave Google stays until you revoke it in your Google account.</li>
</ul>

<h2>6. Children</h2>
<p>Kifak is for ages 13 and up. Children under 13 should not create an account. If we learn that a child under 13 has created one, we delete it.</p>

<h2>7. Your rights</h2>
<p>You can ask to see, correct or delete your data. Most of it you can do yourself in the app (change your name, delete recordings, delete your account). For anything else: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<h2>8. Changes</h2>
<p>When this policy changes we update the date above, and we say so in the app for any material change.</p>

<h2>9. Contact</h2>
<p><a href="mailto:${CONTACT}">${CONTACT}</a></p>
</section>`,
);

export const TERMS_PAGE = page(
  "תנאי שימוש",
  `<h1>תנאי שימוש</h1>
<p class="note">כיפכ · עודכן לאחרונה: ${UPDATED_HE} · <a href="#en">English</a> · <a href="/privacy">מדיניות פרטיות</a></p>
<p>כיפכ היא אפליקציה חינמית ללימוד ערבית מדוברת. השימוש בה, עם חשבון או בלי, הוא הסכמה לתנאים האלה.</p>

<h2>1. מה האפליקציה נותנת</h2>
<ul>
  <li>הקורס נכתב בקפידה, אבל הוא לא נבדק כולו בידי דוברי ערבית ילידיים, והקולות בשיעורים סינתטיים. ייתכנו בו טעויות. אם מצאת טעות, אפשר לדווח עליה מתוך התרגיל.</li>
  <li>האפליקציה ניתנת כמו שהיא, בלי התחייבות שתהיה זמינה תמיד או שתתאים לכל מטרה.</li>
</ul>

<h2>2. מה אסור</h2>
<p>בשם התצוגה, בשם המשתמש ובכל מה שכותבים או שולחים דרך האפליקציה (בקשות חברות, תזכורות, דיווחים) אסור:</p>
<ul>
  <li>תוכן פוגעני, גזעני, מיני, מאיים או משפיל;</li>
  <li>הטרדה של משתמשים אחרים, גם בתזכורות חוזרות;</li>
  <li>התחזות לאדם אחר או לגוף אחר;</li>
  <li>פרטים אישיים של אחרים, פרסומות וספאם;</li>
  <li>ניסיון לפגוע באפליקציה, בשרת או בחשבונות של אחרים.</li>
</ul>

<h2>3. דיווח וחסימה</h2>
<p>אפשר לחסום משתמש ולדווח עליו מתוך הפרופיל שלו באפליקציה, או לכתוב אלינו: <a href="mailto:${CONTACT}">${CONTACT}</a>. אנחנו קוראים כל דיווח. על הפרה אנחנו רשאים לשנות שם, להסתיר פרופיל, להגביל את החברים או למחוק את החשבון.</p>

<h2>4. החשבון שלך</h2>
<ul>
  <li>החשבון מיועד לבני 13 ומעלה, ונפתח דרך Google.</li>
  <li>אפשר למחוק אותו בכל רגע (<a href="/account/delete">איך מוחקים</a>). מה נשמר ולכמה זמן: <a href="/privacy">מדיניות הפרטיות</a>.</li>
</ul>

<h2>5. זכויות</h2>
<p>התוכן, הקולות והאיורים באפליקציה שייכים לכיפכ או לבעלי הרישיון שלהם. מותר ללמוד מהם ולהשתמש בהם לשימוש אישי; אסור להעתיק או להפיץ אותם בלי רשות.</p>

<h2>6. שינויים וקשר</h2>
<p>כשהתנאים משתנים נעדכן את התאריך למעלה, ועל שינוי מהותי נודיע באפליקציה. על התנאים חל הדין הישראלי. שאלות: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>

<hr>

<section id="en" lang="en" dir="ltr">
<h1>Terms of use</h1>
<p class="note">Kifak · Last updated: ${UPDATED_EN} · <a href="/privacy#en">Privacy policy</a></p>
<p>Kifak is a free app for learning spoken Arabic. Using it, with or without an account, means you accept these terms.</p>

<h2>1. What the app offers</h2>
<ul>
  <li>The course is written with care, but it has not all been checked by native Arabic speakers, and the voices in the lessons are synthetic. It may contain mistakes. If you find one, you can report it from the exercise.</li>
  <li>The app is provided as is, with no promise that it is always available or fits any particular purpose.</li>
</ul>

<h2>2. What is not allowed</h2>
<p>In your display name, your handle and anything you write or send through the app (friend requests, nudges, reports), do not post:</p>
<ul>
  <li>offensive, racist, sexual, threatening or degrading content;</li>
  <li>harassment of other users, including repeated nudges;</li>
  <li>impersonation of another person or organisation;</li>
  <li>other people's personal details, advertising or spam;</li>
  <li>any attempt to harm the app, the server or other people's accounts.</li>
</ul>

<h2>3. Reporting and blocking</h2>
<p>You can block and report a user from their profile in the app, or write to <a href="mailto:${CONTACT}">${CONTACT}</a>. We read every report. For a violation we may change a name, hide a profile, limit friends or delete the account.</p>

<h2>4. Your account</h2>
<ul>
  <li>Accounts are for ages 13 and up and are opened through Google.</li>
  <li>You can delete yours at any time (<a href="/account/delete">how</a>). What is kept and for how long: the <a href="/privacy#en">privacy policy</a>.</li>
</ul>

<h2>5. Rights</h2>
<p>The content, voices and illustrations in the app belong to Kifak or its licensors. You may learn from them and use them personally; do not copy or distribute them without permission.</p>

<h2>6. Changes and contact</h2>
<p>When these terms change we update the date above, and we say so in the app for any material change. Israeli law governs these terms. Questions: <a href="mailto:${CONTACT}">${CONTACT}</a>.</p>
</section>`,
);

const HEADERS = {
  "Cache-Control": "public, max-age=3600",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** /privacy and /terms, served by the Worker (`run_worker_first` in wrangler.jsonc). */
export function legalRoutes() {
  const r = new Hono<AppEnv>();
  r.get("/privacy", (c) => c.html(PRIVACY_PAGE, 200, HEADERS));
  r.get("/terms", (c) => c.html(TERMS_PAGE, 200, HEADERS));
  return r;
}
