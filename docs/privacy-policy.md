# Privacy policy (DRAFT, not published)

> **Status: draft, 2026-10-26.** Not published, not linked from the app or the store listing, and `privacyPolicyUrl` in `apps/mobile/app.json` stays empty until Ben has decided the contact details (open item D13) and read the text through. Facts come from [the security review](plans/2026-10-security-review.md) ("Privacy facts for the policy"), [ADR 0007](adr/0007-accounts-backend-sync-friends.md) §7, [ADR 0010](adr/0010-friend-day-chart-and-nudges.md), [ADR 0011](adr/0011-problem-reports.md), [ADR 0016](adr/0016-teacher-not-game.md) §4 and the 2026-10-25 audit (SEC-01 to SEC-03). Every line marked **[CHECK]** needs Ben's decision before it ships. The Hebrew text is the one learners read; the English one follows it.
>
> Contact placeholder: **[[CONTACT: not decided yet, Ben]]**. Replace every occurrence before publishing.

---

## מדיניות פרטיות: כיפכ

עודכן לאחרונה: [[DATE]]

כיפכ היא אפליקציה ללימוד ערבית מדוברת. אפשר ללמוד בה בלי חשבון. המדיניות הזאת מסבירה מה נשמר, איפה, למה ולכמה זמן.

### 1. בלי חשבון

- **ההתקדמות נשמרת רק במכשיר שלך**: שיעורים, חזרות, רצף, XP וההגדרות. היא לא נשלחת לשום מקום.
- **הקלטות**: בתרגילי דיבור האפליקציה שומרת את ההקלטה הראשונה והאחרונה של כל יחידה, כדי שאפשר יהיה לשמוע את ההתקדמות. ההקלטות נשמרות **רק במכשיר הזה**, לא נשלחות לשום מקום, ואפשר למחוק אותן בהגדרות (מחיקת ההקלטות שלי) או באיפוס ההתקדמות.
- **זיהוי דיבור**: בדיקת הדיבור האוטומטית משתמשת בזיהוי הדיבור של הטלפון. כשאין בטלפון זיהוי ערבית מובנה, הדיבור נשלח לזיהוי בשירות של Google (באנדרואיד), או בשירות הדיבור של הדפדפן באתר (בכרום: Google). את התוצאה רק האפליקציה קוראת, והיא לא נשמרת אצלנו. אפשר לכבות את בדיקת הדיבור האוטומטית בהגדרות ולבדוק לבד.
- **דיווחי תקלות**: כשהאפליקציה קורסת היא שולחת לשרת שלנו דיווח קצר בלי שום פרט מזהה (בלי שם, אימייל, מזהה משתמש או מכשיר, ובלי מה שהקלדת). הדיווח נשמר ביומני השרת כמה ימים ונמחק.
- **תוכן**: האפליקציה מורידה חבילות תוכן (שיעורים וקטעי שמע) מהשרת שלנו. ההורדה לא מזהה אותך.

### 2. עם חשבון Google (רשות)

כשמתחברים עם Google, השרת שלנו (Cloudflare) שומר:

- **פרטי החשבון**: המזהה שלך ב-Google, האימייל, שם התצוגה (בהתחלה השם הפרטי מ-Google; אפשר לשנות), שם משתמש אם בחרת, וקישור לתמונה מ-Google.
- **ההתקדמות**: מה עשית בכל שיעור וחזרה (איזה שלב, יום, XP, דיוק, הציון של כל מילה והזמן, סוג התרגיל), וההגדרות שעוברות בין מכשירים (שם, פנייה בלשון זכר או נקבה, יעד יומי, תעתיק, בדיקת דיבור, רמת אתגר). כל מכשיר מזוהה במספר אקראי, לא בפרטי המכשיר.
- **התחברות**: לכל מכשיר מחובר נשמר אסימון כניסה מוצפן (גיבוב) עם תווית המכשיר (android, ios או web), עד 180 יום מהשימוש האחרון.
- **חברים** (רק אם משתמשים בזה): את מי עוקבים אחריך ואחרי מי, בקשות, חסימות, קישור ההזמנה שלך, דיווחים על משתמשים, ותזכורות קצרות בין חברים (נמחקות אחרי 7 ימים).
- **דיווח על בעיה בתרגיל או במסך** (רק כשבחרת לשלוח): סיבת הדיווח, הערה אם כתבת, התרגיל, מה ענית, גרסת האפליקציה, ואם השארת אותו: צילום מסך. צילום מסך יכול להראות מה שהיה על המסך (למשל שם). דיווח נמחק 180 יום אחרי שטופל, ולכל היותר שנה אחרי שנשלח; צילום המסך נמחק איתו.

**ההקלטות שלך לא נשלחות לשרת גם כשמחוברים.**

### 3. מי רואה מה

- **בעל החשבון** רואה את כל המידע שלו.
- **כל מי שיש לו את קישור ההזמנה שלך**: שם התצוגה ושם המשתמש.
- **כל משתמש מחובר**: יכול לחפש אותך לפי שם משתמש (אם יש לך ובחרת שיהיה אפשר למצוא אותך), ולראות שם ושם משתמש.
- **מי שאישרת שיעקוב אחריך**: תמונה, רצף, היום האחרון שלמדת, ימי הלימוד השבוע, כמה מילים התחזקו השבוע, היחידה והרמה; בפרופיל גם הרצף הארוך ו-XP כולל וגרף של ימים.
- **אף אחד** לא רואה את האימייל או את המזהה ב-Google. אין דירוג לפי XP.
- **אנחנו**: קוראים דיווחי בעיות כדי לתקן את הקורס. לא מוכרים מידע, אין פרסומות, אין כלי ניתוח (אנליטיקס) ואין מעקב.

### 4. צדדים שלישיים

- **Google**: התחברות; התמונה שלך נטענת מהשרתים של Google; וזיהוי הדיבור כשאין זיהוי בתוך הטלפון (סעיף 1).
- **Cloudflare**: מארח את השרת, מסד הנתונים והיומנים.
- **גיבוי של אנדרואיד** **[CHECK]**: אם הגיבוי של Google פעיל בטלפון, אנדרואיד יכול לגבות את נתוני האפליקציה (ההתקדמות, ואולי גם ההקלטות) לחשבון Google שלך. זה גיבוי של הטלפון, לא שלנו. (פריט פתוח באודיט SEC-11: להוציא את ההקלטות מהגיבוי.)

### 5. כמה זמן ומחיקה

- **במכשיר**: עד שמוחקים (איפוס ההתקדמות, מחיקת ההקלטות, או הסרת האפליקציה). בהתנתקות אפשר לבחור להשאיר את ההתקדמות במכשיר או להסיר אותה; הסרה קורית רק אחרי שכל ההתקדמות הגיעה לחשבון.
- **בשרת**: עד שמוחקים את החשבון. מחיקת חשבון (באפליקציה: פרופיל, חשבון, מחיקת חשבון; או בדף המחיקה באתר) מוחקת מיד את כל הנתונים שלך ממסד הנתונים: פרטים, התקדמות, חברים, הזמנות, דיווחים וצילומי מסך. גיבויים אוטומטיים של מסד הנתונים נמחקים תוך 30 יום לכל היותר **[CHECK: 7 ימים בתוכנית החינמית]**, ויומני השרת תוך כמה ימים.
- ההרשאה שנתת ל-Google נשארת עד שמבטלים אותה בחשבון Google.

### 6. ילדים

כיפכ מיועדת לבני 13 ומעלה. מי שמתחת לגיל 13 לא אמור ליצור חשבון. אם נודע לנו שנוצר חשבון של ילד מתחת לגיל 13, נמחק אותו.

### 7. הזכויות שלך

אפשר לבקש לראות את המידע שלך, לתקן או למחוק אותו. את רוב זה אפשר לעשות לבד באפליקציה (שינוי שם, מחיקת הקלטות, מחיקת חשבון). לכל בקשה אחרת: [[CONTACT: not decided yet, Ben]].

### 8. שינויים

כשהמדיניות משתנה, נעדכן את התאריך למעלה, ועל שינוי מהותי נודיע באפליקציה.

### 9. יצירת קשר

[[CONTACT: not decided yet, Ben]]

---

## Privacy policy: Kifak (English)

Last updated: [[DATE]]

Kifak is an app for learning spoken Arabic. It works without an account. This policy says what is kept, where, why and for how long.

### 1. Without an account

- **Your progress stays on your device** (lessons, reviews, streak, XP, settings). It is not sent anywhere.
- **Recordings**: in speaking exercises the app keeps the first and the latest recording of each unit, so you can hear your progress. They are kept **on this device only**, never sent anywhere, and you can delete them in Settings ("delete my recordings") or by resetting your progress.
- **Speech recognition**: the automatic speech check uses the phone's speech recognizer. When the phone has no built-in Arabic recognition, your speech is sent to Google's recognition service (Android), or to the browser's speech service on the web (Google in Chrome). Only the app reads the result; we do not store it. You can turn the automatic check off in Settings and check yourself.
- **Crash reports**: when the app crashes it sends our server a short report with nothing that identifies you (no name, email, user or device id, nothing you typed). It is kept in the server logs for a few days.
- **Content**: the app downloads content packs (lessons and audio) from our server. The download does not identify you.

### 2. With a Google account (optional)

When you sign in with Google, our server (on Cloudflare) keeps:

- **Account details**: your Google account id, email, display name (initially your Google first name; you can change it), an optional handle, and a link to your Google photo.
- **Progress**: what you did in each lesson and review (step, day, XP, accuracy, the grade and time of each item, the exercise kind), and the settings that move between devices (name, how the app addresses you, daily goal, transliteration, speech check, challenge level). Each device is identified by a random number, not by anything about the device.
- **Sign-in**: per signed-in device, a hashed refresh token with a device label (android, ios or web), for up to 180 days after its last use.
- **Friends** (only if you use them): who follows you and whom you follow, requests, blocks, your invite link, reports about users, and short nudges between friends (deleted after 7 days).
- **Problem reports** (only when you choose to send one): the reason, your note if you wrote one, the exercise, your answer, the app version and, if you leave it attached, a screenshot. A screenshot can show what was on the screen (a name, for example). A report is deleted 180 days after it was handled and at most one year after it was sent; its screenshot goes with it.

**Your recordings are never sent to the server, signed in or not.**

### 3. Who sees what

- **You** see everything of yours.
- **Anyone with your invite link**: your display name and handle.
- **Any signed-in user**: can find you by handle (if you have one and chose to be findable) and see your name and handle.
- **People you approved as followers**: your photo, streak, last active day, active days this week, words strengthened this week, current unit and level; on your profile also your longest streak, total XP and a day chart.
- **Nobody** sees your email or Google id. Nothing ranks people by XP.
- **We** read problem reports to fix the course. We do not sell data, show ads, use analytics or track you.

### 4. Third parties

- **Google**: sign-in; your photo loads from Google's servers; speech recognition when the phone has none built in (section 1).
- **Cloudflare**: hosts the server, the database and the logs.
- **Android backup** **[CHECK]**: if Google backup is on for your phone, Android may back up the app's data (your progress, possibly your recordings) to your Google account. That is your phone's backup, not ours. (Open audit item SEC-11: exclude recordings from it.)

### 5. Retention and deletion

- **On the device**: until you delete it (reset progress, delete recordings, or uninstall). When you sign out you choose whether to keep your progress on the device or remove it; removal happens only after all of it has reached your account.
- **On the server**: until you delete your account. Deleting it (in the app: Profile, Account, Delete account; or on the web deletion page) immediately deletes all your data from the database: details, progress, friends, invites, reports and screenshots. Automatic database backups expire within at most 30 days **[CHECK: 7 days on the free plan]**, server logs within a few days.
- The permission you gave Google stays until you revoke it in your Google account.

### 6. Children

Kifak is for ages 13 and up. Children under 13 should not create an account. If we learn that a child under 13 has created one, we delete it.

### 7. Your rights

You can ask to see, correct or delete your data. Most of it you can do yourself in the app (change your name, delete recordings, delete your account). For anything else: [[CONTACT: not decided yet, Ben]].

### 8. Changes

When this policy changes we update the date above, and we say so in the app for any material change.

### 9. Contact

[[CONTACT: not decided yet, Ben]]
