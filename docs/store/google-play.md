# Google Play release

Everything the first Play release needs: what Ben does in the consoles (§1), the build (§2), the listing copy (§3), the
Data safety and content answers (§4–§5), and iOS later (§6). Written 2026-11-10 from the store-readiness review of
2026-11-06; Play rules as of that date (closed test: [Google](https://support.google.com/googleplay/android-developer/answer/14151465);
target API: [Android Developers](https://developer.android.com/google/play/requirements/target-sdk)).

Already in place: target API 36, 16 KB-aligned native libraries, a release key (not the debug key), account deletion in
the app and at `/account/delete`, the privacy policy at `/privacy` and terms at `/terms` (linked from Settings > אודות and
the account screen), and a store build with no self-update and no unused permissions (§2).

## 1. What only Ben can do, in order

- [ ] **Play Console account** (play.google.com/console): personal account, USD 25, identity and phone verification.
  Developer name "כיפכ" or "Kifak"; public contact email kifak.app@gmail.com.
- [ ] **Create the app**: default language Hebrew (he-IL), name "כיפכ: ערבית מדוברת", app (not game), free.
- [ ] **Play App Signing: upload the existing key.** At the first upload choose to use your own app signing key and
  export the release key (`KIFAK_UPLOAD_*` in `~/.gradle/gradle.properties`, backup location in
  `apps/mobile/AUTH-SETUP.md` §1a) with Google's PEPK tool. Then Play signs with the same key as the phone builds, so
  the APK already on phones updates from Play without an uninstall (an uninstall loses a guest's progress), and Google
  sign-in keeps working with the SHA-1 already registered. If you let Google create a new key instead, add one more
  Android OAuth client with Play's SHA-1 (`apps/mobile/AUTH-SETUP.md` §1c), and the APK users cannot move to Play
  without reinstalling. Without that client a tester who installed from Play cannot sign in (2026-11-14).
- [ ] **Google consent screen** (Cloud Console > APIs and services > OAuth consent screen): app home page
  `https://arabic-api.arabic-v1.workers.dev/`, privacy policy `…/privacy`, terms `…/terms`, then **Publish app** (in
  "Testing" only listed test users can sign in and their sign-in lapses after 7 days). Scopes openid/email/profile with
  no logo need no Google review. While there, delete the duplicate Android client (open item E6).
- [ ] **Closed test**: a track with at least 12 testers (a Google group or an email list) who stay opted in for 14 days
  in a row. Current APK users are the natural testers. Upload the first `.aab` (§2) to it.
- [ ] **App content forms** (Policy > App content): privacy policy URL, ads (none), app access (§5), content rating (§5),
  target audience (§5), Data safety (§4), government app (no), financial features (none), health (none), news (no).
- [ ] **Store listing**: paste §3, upload the icon, feature graphic and screenshots (§3).
- [ ] **After 14 days**: apply for production access (Dashboard), answer the questions about the test, wait for review
  (up to about a week). Then roll out in stages (for example 20%, then 100%).
- [ ] **After launch**: point `/download` and the website at the Play listing; keep the APK channel only for people
  without Play.

## 2. The build

```powershell
powershell -File tools\phone-build\phone-build.ps1 -Store
```

Builds `C:\dev\ArabicLearning-build\apps\mobile\android\app\build\outputs\bundle\release\app-release.aab` from
`origin/main` after the full gate, with every ABI, `KIFAK_STORE=1` (the app then never shows "יש גרסה חדשה": Play
forbids an app updating itself outside Play) and Sections 0–1 bundled (the rest downloads from the Worker, as on the
phone). It neither installs nor publishes. Each Play upload needs a higher versionCode than the last one, which the
normal release bump gives.

Permissions in the store build: microphone, internet, notifications, boot completed (to re-plan the reminder after a
restart), vibrate, network state, Google sign-in's credential permissions and launcher-badge entries from
expo-notifications. Removed in `app.json` (`android.blockedPermissions` and expo-audio's `enableBackgroundPlayback:
false`): the overlay window, external storage, biometrics, the media-playback foreground service, FCM push and the advertising id (`AD_ID`, so the Console's advertising-ID answer is "No"). If the
Console still lists a foreground service or another surprise, read the merged manifest
(`android\app\build\intermediates\merged_manifests\release`) before declaring anything.

## 3. Listing copy (Hebrew)

**Name** (30 max): כיפכ: ערבית מדוברת

**Short description** (80 max):

> ערבית מדוברת לדוברי עברית: שיעורים קצרים, דיבור מהיום הראשון ותעתיק בעברית.

**Full description** (4,000 max):

> כיפכ מלמדת ערבית מדוברת, הערבית הפלסטינית שמדברים בארץ, בשביל דוברי עברית שרוצים לדבר כבר מהשיעור הראשון.
>
> **ללמוד לדבר, לא רק לזהות מילים**
> כל שיעור לוקח כמה דקות ונגמר במשפטים שאומרים בקול. האפליקציה שומעת אתכם ובודקת את ההגייה, ובסוף כל יחידה אפשר לשמוע איך נשמעתם בהתחלה ואיך אתם נשמעים עכשיו.
>
> **בלי להתחיל מהאלפבית**
> כל משפט מגיע עם תעתיק בעברית ניקוד חלקי, כדי שתוכלו לדבר מהיום הראשון. מי שרוצה ללמוד לקרוא מוצא מסלול קריאה נפרד שמלמד את האותיות דרך ההברות.
>
> **ערבית של החיים**
> ברכות, משפחה, קפה, שוק, מסעדה, תחבורה, עבודה, רופא ושיחות עם שכנים. 33 יחידות, יותר מ-250 שיעורים ויותר מאלף מילים וביטויים, עם דיאלוגים וסיפורים קצרים שבהם אותן דמויות חוזרות.
>
> **חזרה חכמה**
> האפליקציה זוכרת מה קשה לכם ומחזירה את המילים האלה בדיוק כשהן מתחילות להישכח. אפשר לחזור במיוחד על המילים שקשות לכם ולבחור רמת אתגר.
>
> **פונה אליכם נכון**
> בערבית משפט משתנה לפי מי שמדברים אליו. כיפכ מלמדת את הצורה שמתאימה לכם, בלשון זכר או בלשון נקבה.
>
> **בלי פרסומות, בלי תשלום, בלי חשבון**
> ההתקדמות נשמרת במכשיר והאפליקציה עובדת גם בלי אינטרנט. חשבון Google הוא רשות: הוא שומר את ההתקדמות בין מכשירים ומאפשר ללמוד עם חברים.
>
> הקורס עדיין גדל. מצאתם טעות? אפשר לדווח עליה מתוך כל תרגיל, ואנחנו קוראים כל דיווח.

Do not compare the app with another app by name in the listing (Play's metadata policy).

Checked against docs/00 §1 and ADR 0028 §4 on 2026-11-28 (version 1.10.69): the copy names no level and no time to
reach one, so it promises nothing beyond the milestones; its numbers hold (33 units, 269 lessons, 1,204 lexicon items).
Keep it that way: a level or a pace in the listing must be one of docs/00 §1's milestones, with its 15 minutes a day
and the conversation outside the app. Update the unit count when u34 ships.

**English listing** (optional, for Play's English users):

- Short: Spoken Palestinian Arabic for Hebrew speakers: short lessons, speaking from day one.
- Full: translate the Hebrew above; say that the app's interface is in Hebrew.

**Category**: Education. **Tags**: language learning. **Contact**: kifak.app@gmail.com; website
`https://arabic-api.arabic-v1.workers.dev/` (optional).

**Graphics**:

| Asset | Size | Source |
|---|---|---|
| App icon | 512 × 512 PNG, 32-bit | `docs/store/screenshots/icon-512.png` (from `apps/mobile/assets/images/icon.png`) |
| Feature graphic | 1024 × 500 PNG | `docs/store/screenshots/feature-graphic.png` (the icon, the name and the tagline) |
| Phone screenshots | 2–8, 1080 × 1920 JPG | `docs/store/screenshots/01-today.jpg` … `08-path.jpg`: a new learner's first day (web build at a phone's size, 2026-11-10). Before launch, retake Today and the path on a phone with some progress, which looks fuller than a fresh install |

## 4. Data safety answers

Overall: the app collects data (yes); all of it is encrypted in transit (yes, HTTPS only); users can ask for deletion
(yes, in the app and at `https://arabic-api.arabic-v1.workers.dev/account/delete`); no data is shared with third parties
(Google and Cloudflare are service providers, which Play does not count as sharing).

| Data type (Play's names) | Collected | Optional | Why (Play's purposes) | What it is |
|---|---|---|---|---|
| Personal info > Name | yes | yes (account only) | App functionality, Account management | display name, handle |
| Personal info > Email address | yes | yes | Account management | from Google sign-in |
| Personal info > User IDs | yes | yes | Account management | Google account id |
| Photos and videos > Photos | yes | yes | App functionality | screenshot attached to a problem report, only when the learner sends one |
| App activity > App interactions | yes | yes | App functionality | lesson and review results synced to the account |
| App activity > Other user-generated content | yes | yes | App functionality | report notes, friend requests and nudges |
| App activity > App interactions (second purpose) | yes | yes (a switch in Settings, on by default; guests too) | **Analytics** | the anonymous daily usage batch to `/v1/usage` (ADR 0029): lessons played, time, where a lesson was left, first-try share, per exercise kind; not linked to the account. In the form: add the purpose "Analytics" to App interactions beside "App functionality" |
| App info and performance > Crash logs | yes | **no** (guests too) | App functionality | anonymous error reports to `/v1/client-errors` |
| App info and performance > Diagnostics | yes | no | App functionality | app version and error kind in the same reports |
| Device or other IDs | yes | yes | App functionality, Analytics | a random per-install id used by sync; a second, unrelated random id on the usage batch (it changes on reset or when the switch is turned off and on). Add the purpose "Analytics" |
| Audio > Voice or sound recordings | no | | | recordings stay on the device; speech recognition is the phone's own service (Google's when the phone has no Arabic model), not sent by the app to us. If a reviewer asks, declare it as collected, processed ephemerally, optional, App functionality. |
| Location, contacts, messages, files, calendar, health, financial, web history | no | | | |

**Changed with 1.10.66 (ADR 0029 §4):** the two "Analytics" purposes above are new. Ben updates the Data safety form in the Play Console when the first build that sends usage data (1.10.66 or later) is uploaded: App content > Data safety > App activity > App interactions and Device or other IDs, tick "Analytics"; "Is this data processed ephemerally?" no; "Can users choose whether it is collected?" yes for the usage data. Deletion: the usage rows are not tied to an account and are deleted after 180 days (say so if the form asks).

Keep these in step with `/privacy` (`backend/api/src/routes/legal.ts`): a new synced field or report field changes both.

## 5. Content rating, audience and access

- **Content rating (IARC questionnaire)**: category "Reference, News, or Educational". No violence, sex, language,
  drugs, gambling. **Users interact: yes** (friends see each other's names, follow, nudge). Shares location: no.
  Digital purchases: no. Expected result: Everyone / 3+, with "Users interact".
- **Target audience**: 13–15, 16–17, 18+ (not under 13, matching the policy). Appeals to children: no (a language
  course for adults and teenagers; the illustrated characters are adults in everyday scenes).
- **App access**: "All functionality is available without special access" is true except friends, which need Google
  sign-in. Say: "Lessons work with no account. Friends need any Google account; no special credentials." Add a test
  Google account only if review asks.
- **Ads**: no ads.
- **User-generated content**: names, handles, friend requests and nudges. Terms at `/terms`; block and report in the
  app; reports read by Ben (`triage-reports`).

## 6. iOS (later)

App Store needs, beyond the above: an Apple developer account (USD 99 a year); a build on a Mac or with EAS Build;
**Sign in with Apple** (App Review guideline 4.8, because the app offers Google sign-in); the real iOS OAuth client id
in place of `REPLACE_WITH_IOS_CLIENT_ID` in `apps/mobile/app.json` (open item E5); App Privacy labels (the same facts as
§4); TestFlight. The update prompt is Android-only, so the iOS build needs no store flag.
