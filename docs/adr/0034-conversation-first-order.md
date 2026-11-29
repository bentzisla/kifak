# ADR 0034 · The order from U34: what a conversation needs comes first

- Status: **accepted** (Ben, 2026-11-29, project thread "Reorder curriculum for fastest practical speaking". His ask: "וודא שהסדר נכון ושהוא optimizing על להביא את הלומד לדיבור פרקטי עם דוברי ערבית הכי מהר שאפשר. אם שיעור 34 מלמד סתם דברים שאפשר לדחות להמשך בניגוד לדברים שחשובים לשיחה יומיומית (לדוגמא) אז תקן את הסדר ואת התכנית". The same day he approved the proposal on the decision card "לאשר את הסדר החדש של הקורס מ-u34?": "לאשר את כל הסדר").
- Amends: [ADR 0006](0006-full-syllabus-to-c2.md) (the order of docs/07 from U34, and its end: U79, not U82; the sensitive-topics and Hebrew-in-Arabic units its Consequences name are now U73 and U64), [ADR 0022](0022-level-vocabulary-standard.md) §2 (the last section ends at U79), [ADR 0027](0027-cefr-levels-two-markers.md) §6 (the deepening is U63–U79, and fast speech is no longer part of it: it is U46). **Not** amended: the level boundaries (ADR 0027 §1: A1 U16, A2 U24, B1 U42, B2 U62), the shape of a unit in Sections 5–7 ([ADR 0028](0028-volume-input-and-pace-to-b2.md) §1).
- Builds on: the review of 2026-11-29 ([proposal](https://claude.ai/artifact/7E2v5dW5gnvEkCNFiNhnNz)); Ben's rule of the same day that a unit teaches every word the level list plans for it; [ADR 0023](0023-catch-up-lessons.md) (the gaps of released units close through catch-up lessons).
- ADR 0016: serves goal 1 (practice that builds the skill: the grammar that multiplies what a learner can say, the phrases that keep a conversation going, and real-speed listening come before the vocabulary of a narrow field).

## Context

Ben asked whether the order of the course from U34 on gets a learner to practical conversation with Arabic speakers as fast as possible, and to fix it where it teaches things that can wait.

The review compared every planned unit (docs/07 §5 and §5.1, the level lists of A1–B1) with what a conversation needs, and with what the learner already knows when the unit arrives: the lexicon to u33 with the A2 catch-up lessons (about 1,330 items), u34 as written in PR #342, and u35–u45 as written in PR #330, including what was already recorded. It found:

1. **U01–U33 are in the right order.** Moving released units would disturb learners' progress, and their gaps close through the catch-up lessons.
2. **u34 taught mostly kitchen words.** 28 of its 52 items were kitchen words: 11 in l4–l5 (recorded) and 17 in its new lessons l6–l8. The imperative and the prohibition, which the unit exists for, took 18 items in l1–l3.
3. **The grammar that changes a conversation most was planned late.** Reporting what someone said (U50), started, kept on and stopped (U56), real-speed speech and contractions (U77), refusing without offending (U71), consoling and visiting the sick (U68), hearing ق said as k (U63). All of them happen every day; all of them came after B1, several after B2.
4. **Common conversation words were in no list.** موجود, كلام, روّق, يا جماعة, شو اسمو (as "what's it called"), شو قصدك؟ and من زمان were not planned before B1, and عيب and يا ربّ only in B2 units. صارلي was taught in one chunk only (صارلي ساعة بستنّى, u29), not as the pattern that answers the question every speaker asks a learner: قدّيش صارلك بتتعلّم عربي؟
5. **The B1 list followed the unit topics.** u41 got 40 words of the municipality, the bank and the post office, and u42 40 words of weather and nature. In the Shami corpus (925,000 words of Levantine from social media; written, not speech, so used only to compare single words), a typical word of those two lists occurs 20–24 times and a typical conversation word of item 4 about 200.
6. **A situation a Hebrew speaker meets often had no unit:** the car, the garage and the road. Football and series, the main small-talk topics, had none either.
7. **Part of the plan was already taught:** numbers to a million (u06), the tens, the dual and dates (u11), ordinals (u24, catch-up) and basic comparison (u21). Little was left for U47 (advanced numbers) and U48 (comparison), and most formulas of U60 are taught in u07 and u25.

## Decision

### 1. U01–U33 and the level boundaries stay

No released unit moves, and the boundaries do not move: B1 ends at U42, B1+ at U52, B2 at U62, each section with its checkpoint where it was. A new rule joins docs/07 §1: **conversation tools before a field**. The grammar that multiplies what can be said and the words that run a conversation come before the vocabulary of a narrow field; a field comes early only when learners meet it talking to Arabic speakers in Israel (the clinic, work, neighbours, the garage).

### 2. u34 without its kitchen lessons

u34 keeps the imperative, the prohibition and خلّيني (l1–l5) and its lesson "לאט, בלי למהר", which becomes l6 and teaches اوعى and اسمع instead of طبخة; with its input and build lessons it has 13 lessons. Lessons l6–l8 and the 18 words only they and the old l9 taught (the kitchen verbs and utensils, and طبخة) move to **U61 "תהליכים, מתכונים ומטבח"** in B2: the level list plans them for u61, so u34 still teaches every word planned for it. The lessons stay in the history of PR #342 for U61.

### 3. The order

docs/07 §5 and §5.1 hold the rows; the old number is in brackets.

- **Section 5 (B1):** U33–U40 as planned; **U41 "הוא אמר לי ש…"** (indirect speech [U50], asking what someone meant, describing a word that escapes you, and conversation words); **U42 "כמה זמן? התחיל, המשיך, הפסיק"** (صارلي + time, من زمان, آخر مرّة, and the aspect verbs [U56]); CP5.
- **Section 6 (B1+):** U43–U45 as planned; U46 "ערבית בקצב אמיתי" (contractions, fillers, interrupting and getting back to the point, the village ق and ك in listening [U77 and the basics of U63]); U47 "טכנולוגיה והשוואה" [U52 and U48, with percentages]; **U48 "האוטו, המוסך והכביש"** (new); U49 "רבים שבורים" [U46]; U50 "סידורים ובירוקרטיה" [U41]; U51 "טיולים ומזג אוויר" [U42]; U52 "בריאות מתקדם" [U51]; CP6.
- **Section 7 (B2):** U53, U54 as planned; U55 "מחמאות, עין הרע וסירוב עקיף" [U71 and U60]; U56 "תמיכה ונחמה" [U68]; U57, U58 as planned; U59 "אילו הייתי…" [U55]; U60 "מדיה, כדורגל וסדרות" [U61, with talk about a match and a series]; U61 "תהליכים, מתכונים ומטבח" [U49, with u34's kitchen]; U62; CP7.
- **Sections 8–9 (deepening, no C1/C2 claim, ADR 0027 §6):** U63 accents [U63 and U64, listening only], U64 Hebrew in Arabic [U66], U65 registers, U66 proverbs I [U59], U67 storytelling, U68 ceremonies [U69], U69 songs and folklore [U70], U70 idioms and proverbs II [U73], U71 humour and wordplay [U74], U72 abstract argument, CP8; U73 sensitive language [U75], U74 the advanced professional track [U76], U75 youth slang [U78], U76 public speaking [U79], U77 mediation [U80], U78 refined grammar [U81], U79 the finale, CP9 [U82].

The course ends at U79. "Advanced numbers" (old U47) is dropped, since u06, u11 and u24 teach its numbers and percentages go to U47; three units merge into others (comparison into U47, the everyday formulas into U55, the second accents unit into U63). No other topic is dropped.

### 4. The level lists

`content/reference/level-vocab.yaml`:

- **B1 gains 23 conversation words and phrases:** اوعى and اسمع (u34); قالّي إنّو, حكالي, بيقولوا إنّو, سألني إذا, طلب منّي, كلام, شو قصدك؟, شو اسمو, الإشي اللي, يا جماعة, موجود, عيب, روّق, يا ربّ (planned for u41); صارلي, من زمان, فترة, آخر مرّة, كلّ مرّة, بطّل, حلّ (planned for u42). U42 also teaches حسّيت, the past of A2's حسّ, which has its row.
- **B1 loses 98 planned words, none deleted:** the 80 of the errands and trips units move with them to B1+ (plan u50, u51), and the 18 of §2 to B2 (plan u61).
- The last section is U73–U79 (`levels`).

B1 stays verifiable (ADR 0027 §2); its planned words count against it until U41 and U42 are written.

### 5. What is written next, and when it ships

U41 and U42 are written next (about 24 lessons and 45 new items), then U46–U49. The path is linear, so no release puts u43 or a later unit on it before U41 and U42 are written: a learner would otherwise finish U43 and then find U41–U42 behind them. Written u41–u42 ship as U50–U51 after U49. Their recorded takes stay valid, because a clip's key is its voice and its text, not its unit (`packages/core/src/tts/ttsKey.ts`).

## Consequences

- u34 (PR #342) ships with 13 lessons; only its new l6 (about 20 lines) needs takes, and about 40 of the lines that were waiting for takes are not recorded now.
- Written u41–u42 (PR #330) are renamed u50–u51 (folders, lesson ids, lexicon files, the B1+ rows). u43–u45 use none of their items, so nothing else moves.
- The level map, the scale and the catch-up cap do not change (`LEVEL_LAST_UNIT`, `SECTION_BANDS`): no boundary moved.
- docs/07 follows the new numbers in every section (§1's sixth rule, the bridge, the spiral, the characters, §5, §5.1, §6, §7); `content/course.yaml` carries the new titles and ends at u79; the unit specs and `TODO(native)` notes of released units that name a later unit by its number name the new one.
- The proposal's corpus counts compare written words, not speech; the conversation words still go through a native check like every other item (ADR 0024).
