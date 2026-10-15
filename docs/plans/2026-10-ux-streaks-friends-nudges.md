# Plan · UX polish, back-to-explanation, correct-answer streaks, friend day chart, friend nudges, easter egg

Status on 2026-10-15: **done** (shipped from 1.4.0; the decisions are recorded in [ADR 0010](../adr/0010-friend-day-chart-and-nudges.md)). Kept as history; it is not an open work list.

Status: **approved by Ben, 2026-10-09** ("looks good"; all sessions count as lessons, in-app delivery only for now, UI picks
U1 U2 U3 U8, easter egg as proposed, messages unchanged; the free-text nudge must not be findable by mistake, see §5.3).
Target release: **1.4.0** (one version bump at the end, as usual: build + install on the phone).

Every work package (WP) is a brief for a cheaper model (Sonnet builds, Haiku releases; Opus only reviews), with exact files,
acceptance checks and `pnpm check` as the gate. e2e only for WP2 and WP3 (player/engine changes).

## 0. What changes in the rules (ADR 0010, written first)

Two requests contradict ADR 0007 §6 and `docs/screens/friends.md` / `friend-profile.md`, which say "no XP per day for friends"
and "no friend notifications, not even a badge". A new ADR 0010 amends them, narrowly:

- **Friend day chart:** the friend *profile* (not the list) shows the last 7 days as bars of **sessions** and **XP** per day.
  Lists still carry no XP; nothing sorts or ranks by it; no "you vs them".
- **Nudges:** two people who follow **each other** may send one another at most **one nudge per day**, from a fixed list of
  Hebrew messages, only while the recipient **has not studied today**. It is not a chat: no reply, no thread, no free text in
  the visible UI (a hidden free-text option exists, 80 chars, see §5). Delivered in-app on the next open (push is a later
  phase, §5.4). The recipient can turn nudges off in Friends settings; blocking already removes the follow.

Everything else in ADR 0001/0002/0007 stays (no leagues, no leaderboards, no analytics).

## 1. UI suggestions (pick what you want; my recommended subset is marked ★)

Based on screenshots of the current build (home, lesson, profile):

| # | Suggestion | Why | Effort |
|---|---|---|---|
| ★ U1 | **"Continue" hero card at the top of Learn**: next lesson title + unit, "~5 דק׳", a daily-goal ring (XP today / goal) and one big 3D-pressable "המשך". The unit list stays below. | Today the call to action is a small "התחילו" pill inside a unit card; the eye lands on the section banner instead. | S |
| ★ U2 | **Lesson complete: XP count-up + confetti burst** (reanimated, 600 ms, respects reduce-motion) and the lesson's best correct streak (from §3). | The complete screen fades in statically; the moment of reward is flat. | S |
| ★ U3 | **Profile: the 7-day bar chart first, stats second**, same `DayBars` component as the friend chart (§4), with icons on the four stats and a "next milestone" line ("עוד 3 ימים לרצף של 7"). | Four zeros in a grid is an empty wall for a new learner; a chart with today highlighted invites action. | S (after WP4) |
| U4 | **Segmented lesson progress bar** (one segment per exercise, filled segments animate) and a subtle tick when a segment completes. | Shows how much is left at a glance; the thin bar reads as "loading". | S |
| U5 | **Micro-interactions**: tile press scale 0.96, correct check-mark draws in, flame pulses when the streak grows, cards lift 2 dp on press (docs/03 §5/§6 already describe the 3D pressable; apply it to tiles and options). | Feels alive without new screens. | M |
| U6 | **Streak flame + daily goal in the tab bar header** on every tab (compact: 🔥 12 · 15/20 XP). | Keeps the two retention numbers visible outside Learn. | S |
| U7 | **Empty states with a character** (docs/03 §12): profile with no data, friends with no friends, practice with nothing due. | Warmer than grey text; the design system already specifies a character but none is drawn. | M (needs illustrations) |
| U8 | **Lesson header: show "3/14"** next to the bar and the lightbulb button from §2. | Learners ask "how many left?". | XS |

Recommendation for 1.4.0: U1, U2, U3 (+ U8 rides on WP1). U4–U7 later.

## 2. WP1 · Back to the explanation (lesson player)

**Behaviour.** After an ungraded card (`tip_card`, `grammar_tip`, `intro_card`) is passed with "המשך", the player remembers it
as `lastExplanation`. Two ways back, both only in the `answering` phase:
1. On the exercise **immediately after** the card: a ghost chip under the header, "↩ חזרה להסבר" (`testID="back-to-tip"`).
2. From then on, for the rest of the lesson: a **lightbulb button** in `LessonHeader` (48 dp, between close and the bar,
   `accessibilityLabel="ההסבר האחרון"`), so a learner can re-read the last card any time.

Both open `ExplanationSheet`: a modal bottom sheet (scrim, slide-in 240 ms like `FeedbackSheet`) that renders the same card
component read-only (`ExerciseView` with `disabled`, audio buttons still work) and one button "הבנתי, ממשיכים". Closing it
changes nothing: no engine call, no cursor move, progress and accuracy untouched.

**Files.** `apps/mobile/src/features/lesson/LessonPlayer.tsx` (track `lastExplanation` on `goNext`; render chip + sheet),
`components/LessonHeader.tsx` (optional lightbulb), new `components/ExplanationSheet.tsx`, `docs/screens/lesson-player.md`
(§3 note), copy table. Core engine untouched.

**Tests.** A pure helper `explanationToRemember(exercise)` with a vitest test; e2e web (`E2E_UNITS=u01`) still green.

## 3. WP2 · Positive reinforcement for a run of correct answers

**Engine (`packages/core`).** `SessionState` gains `correctRun` (consecutive graded answers with verdict `correct`; `wrong`
resets to 0, `almost` leaves it unchanged) and `longestCorrectRun`; `submit` maintains them; `SessionSummary` reports
`longestCorrectRun`. Milestones: **3, 5, 10, then every 5**. Pure, tested in `engine/session.test.ts`.

**Player.** At a milestone the `FeedbackSheet` title becomes the streak line ("שלוש ברצף!", "חמש ברצף, אש! 🔥",
"עשר ברצף, אין עליך!", then "{n} ברצף!"), a `StreakBurst` plays (badge scales in + six `Star8` particles fly out, 600 ms,
reanimated, skipped under reduce-motion), and a stronger haptic fires (`notificationAsync(Success)` + one `impact`). The
complete screen shows "הרצף הכי ארוך: {n}" (ties into U2). No XP change (XP v2 rules stay).

**Files.** `packages/core/src/engine/session.ts`, `finish.ts`, tests; `apps/mobile/src/features/lesson/components/FeedbackSheet.tsx`,
new `StreakBurst.tsx`, `haptics.ts`, `LessonPlayer.tsx` (pass `correctRun`), `complete/LessonCompleteScreen.tsx`,
`docs/screens/lesson-player.md` §5 (copy keys `lesson.feedback.streak3/5/10/n`).

## 4. WP3 (server) + WP4 (app) · Friend profile: sessions and XP per day, last 7 days

**Server (`backend/api`).** The sync stats upsert already runs one index-only query that returns XP per day for the newest
active day and the 6 before it (`sync/activity.ts` → `recentXp`). Add `count(*)` to that same `GROUP BY` (free) and store the
result as JSON in a new `user_stats.recent_days` column (migration `0007_recent_days.sql`, mirrored in `db/schema.ts`):
`[{"d":"2026-10-09","xp":35,"n":3}, …]`, oldest first, at most 7 entries. `GET /v1/users/:id/summary` (full summary only)
adds `recentDays` from that column: zero extra reads at view time, one extra column per push. No change to `/v1/following`.

**Wire (`packages/sync-protocol`).** `FullSummary.recentDays?: {d: LocalDay, xp, n}[]` (optional, so old server / old client
keep working, like `activity30`).

**App.** New `DayBars` component in `src/features/friends/DayBars.tsx` (later reused by the own profile, U3): seven columns
ending on the viewer's today, XP bar height, XP number on top, session count as a small "{n} שיעורים" caption under the
weekday letter, today ringed; days after the friend's `lastActiveDay` or outside the stored window are 0. Replaces the 7-day
squares row inside `ActivityChart` (the 30-day squares stay). Each chart is one accessible element: "35 XP ו-3 שיעורים
ביום שלישי, …". No "you vs them", no XP in the Friends list.

**Docs/tests.** ADR 0010; `docs/screens/friend-profile.md` §3; backend README (stats + cost table); `test/friendsStats.test.ts`,
`friendsProfile.test.ts`, `migrations.test.ts`; sync-protocol `friends.test.ts`; `display.test.ts` for the day mapping.

**Decided (Ben, 2026-10-09):** "lessons per day" = **all sessions** (lessons, reviews, checkpoints, warm-ups), labelled
"שיעורים" with the legend "כולל תרגולים". (Lessons only would need reading event payloads at push time, about 10× the D1
rows read.)

## 5. WP3 (server) + WP5 (app) · Nudges between mutual friends

### 5.1 Server
- Migration 0007 also adds `nudges(id, from_id, to_id, template, text NULL, sender_day, created_at, seen_at NULL)` with
  indexes `(to_id, seen_at, created_at)` and `(from_id, sender_day)`.
- `POST /v1/nudges` `{userId, template, text?, today}` → 201 `{id}`. Refused when: not mutual active follows (404, like
  unknown), a block either way (404), recipient `last_active_day >= today` (409 `already_active`), already nudged this
  recipient on `today` (409 `already_nudged`), more than 20 nudges by the sender on `today` (429). `template` is an id from
  the shared list or `custom`; `custom` requires `text` (trimmed, 1–80 chars, no newlines).
- `GET /v1/nudges` → the caller's unseen nudges, newest 20: `{id, from: {id, displayName, handle, avatarUrl}, template, text,
  createdAt}`. `POST /v1/nudges/seen` `{ids}` → 204. The daily cron sweep also deletes nudges older than 7 days.
- `FriendRow.mutual?: boolean` (does this person follow the caller back): one extra `EXISTS` on the follows primary key per
  row of `/v1/following`, ≤ 100 rows.

### 5.2 Messages (template ids; the recipient's own device renders them with its address gender via `heG`)
| id | text |
|---|---|
| `wake_up` | יאללה, {תתעורר\|תתעוררי}, הגיע הזמן ללמוד |
| `alone` | אל {תשאיר\|תשאירי} אותי ללמוד לבד |
| `five_min` | חמש דקות וזהו. יאללה |
| `streak` | הרצף שלך מחכה לך 🔥 |
| `coffee` | קפה וערבית? עכשיו |
| `missing` | המילים מתגעגעות אליך |

Edit this list freely; it lives in `packages/sync-protocol/src/nudges.ts` so the Worker validates the same ids.

### 5.3 App
- **Sending:** on a mutual friend's row and profile, a "עידוד" button (hand-wave icon) when `mutual && lastActiveDay < today`;
  "כבר {למד|למדה} היום ✓" caption otherwise. Tap → `NudgeSheet`: the six messages as a radio list + "שלח". After sending:
  toast "נשלח ל{name}" and the button reads "נשלח היום ✓" (remembered per friend per day in the friends cache).
- **Hidden free text (two-step unlock, cannot happen by accident):** in **Friends settings**, tap the screen title
  "הגדרות חברים" **seven times within five seconds** → a new row "הודעה משלך בעידוד" with a switch appears and stays (device
  pref `customNudgeUnlocked`; the row is hidden again only if the switch is turned off). While the switch is on, the
  `NudgeSheet` shows a text field "הודעה משלך" (80 chars) above the list. Nothing in the UI hints at the seven taps, and the
  sheet itself has no gesture. (This is how you do it.)
- **Receiving:** signed-in app calls `GET /v1/nudges` on foreground (same throttle as `foreground` sync) and after sync.
  Unseen nudges show on Learn, above the path, as one `NudgeCard`: avatar, "דנה: יאללה, תתעורר, הגיע הזמן ללמוד", a primary
  "יאללה, לומדים" (= Continue) and a dismiss ×. Several senders collapse into "דנה ועוד 2 מחכים לך". Dismiss, or finishing a
  session, marks them seen. Friends settings get "לקבל עידודים מחברים" (device pref, default on).
- **Files.** `features/friends/{api.ts, store.ts, copy.ts, NudgeSheet.tsx, NudgeCard.tsx, FriendListRow.tsx, FriendProfileScreen.tsx,
  FriendsSettingsScreen.tsx}`, `features/learn/LearnScreen.tsx`, `data/store/syncRuntime.ts` (foreground hook),
  `docs/screens/friends.md` + `friend-profile.md` (§ nudges), tests next to each (`api.test.ts`, `store.test.ts`, `copy.test.ts`).

### 5.4 Push notifications (later phase, not in 1.4.0)
In-app delivery means a nudge is seen only when the recipient opens the app. A real "pop" needs push: `expo-notifications`
device tokens → `POST /v1/push-tokens`, the Worker calls Expo's push API when a nudge is stored. That needs one-time setup
only you can do (an Expo/EAS project id, a Firebase project with FCM v1 credentials uploaded to Expo, `google-services.json`
in the app; iOS needs an APNs key). The data model above already fits it; say the word and it becomes WP6 after you set up
Firebase. Until then the in-app card is the delivery.

## 6. WP6 · Easter egg

**Trigger:** in Profile, **tap the version line ("גרסה 1.4.0") seven times** within five seconds (haptic tick on taps 5 and 6).
**Reward:** a card slides in, "مثل اليوم · משל היום": one of eight spoken Levantine proverbs (Arabic, heTranslit, Hebrew
meaning and a one-line "when you say it"), with the existing star confetti and a haptic. Each discovery shows the next proverb;
the first one also toasts "מצאת ביצה 🥚". Nothing in the changelog or UI mentions it. Content in
`apps/mobile/src/features/profile/proverbs.ts` as draft (`# TODO(native)`), Levantine only, no MSA (hard rules apply).
Stored flag `eggFound` in device prefs.

## 7. Work packages, models, order

| WP | What | Model | Depends on | Hot files |
|---|---|---|---|---|
| WP0 | ADR 0010 + doc amendments (friends.md, friend-profile.md, lesson-player.md) | me (Opus) | approval | docs only |
| WP1 | Back to explanation (§2) | Sonnet | WP0 | `LessonPlayer.tsx`, `LessonHeader.tsx` |
| WP2 | Correct-run streak (§3) | Sonnet | WP0 | `session.ts`, `FeedbackSheet.tsx`, `LessonPlayer.tsx` |
| WP3 | Worker: migration 0007, `recent_days`, `mutual`, nudges endpoints, sweep, README | Sonnet | WP0 | `schema.ts`, `sync/stats.ts`, `routes/*`, sync-protocol `friends.ts` |
| WP4 | App: `DayBars` + friend profile chart | Sonnet | WP3 | `ActivityChart.tsx`, `FriendProfileScreen.tsx` |
| WP5 | App: nudges (send, receive, settings) | Sonnet | WP3 | `FriendProfileScreen.tsx`, `LearnScreen.tsx`, friends store |
| WP6 | Easter egg (§6) | Haiku | – | `ProfileScreen.tsx` |
| WP7 | UI picks (U1–U3, U8) | Sonnet | WP2, WP4 | `LearnScreen.tsx`, `LessonCompleteScreen.tsx`, `ProfileScreen.tsx` |
| WP8 | Release 1.4.0: changelog, version bump, Worker migrate + deploy, phone build + install | Haiku | all | `app.json`, `changelog.ts` |

Order: WP0 → {WP1, WP2, WP3, WP6} in parallel worktrees → {WP4, WP5} in parallel → WP7 → review (Opus, `review-checklist`)
→ WP8. WP1 and WP2 both touch `LessonPlayer.tsx`: WP2 merges first, WP1 rebases (small, disjoint hunks).
The Worker (migration 0007 + deploy) must go live **before** the 1.4.0 app reaches the phone; both are backward compatible
in the meantime (optional fields, old clients ignore them).

## 8. Decisions (Ben, 2026-10-09)

1. §4: every session kind counts as "שיעורים".
2. §5.4: in-app delivery only for now; push is a later phase.
3. §1: U1, U2, U3 and U8 go into 1.4.0.
4. §6: seven taps on the version line, proverbs as the reward.
5. §5.2: the six messages stay as proposed.
6. §5.3: the free-text nudge is unlocked by seven taps on the Friends settings title, not by a gesture in the sheet.
