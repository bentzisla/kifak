# Decisions log: forms the course has settled

One row per settled question about the course's Arabic: the decision, who made it, when, and what it rests on. Started 2026-10-28 (full scan SRC-03, SRC-09); seeded from docs/04, the teacher's notes, the earlier review rounds and the full scan's decisions. Which source counts for what is in [sources.md](sources.md).

**Status:** `settled` = decided by Ben, or by the teacher and applied; `proposed` = rests only on a review answer of unverified provenance (SRC-02) or on a model; it stands in the course but is re-asked when a native is available ([native-review-backlog.md](../native-review-backlog.md) P2). Open questions are not logged here; they are in the backlog.

**Rules:** a new decision adds a row in the PR that applies it. Changing a `settled` row needs Ben's word and a note in the row. Under [ADR 0024](../adr/0024-work-without-a-native-reviewer.md) no row moves to `settled` on a model's opinion.

## Course-wide conventions

| ID | Question | Decision | Who, when | Rests on | Status |
|---|---|---|---|---|---|
| G1 | Reference dialect | Central-urban Palestinian as heard among Arabs in Israel and the West Bank (docs/04 §2); variants only as `hearAlso` / accepted | Ben, spec phase | docs/04 §2 | settled |
| G2 | ق | Glottal stop, written א; k and q are `hearAlso` | Ben | docs/04 §2; teacher: "ق as א in most of the country" | settled |
| G3 | ث, ذ | ث = t, ذ = d (z in "high" words) | Ben | docs/04 §2 | settled |
| G4 | ج | ž, written ג'; dž is `hearAlso` | Ben | docs/04 §2 | settled |
| G5 | ض in Hebrew letters | צ' (the teacher writes ד' / צ'); a sound card explains it is a heavy d | Ben, 2026-10-23 | docs/04 §4 | settled |
| G6 | Final ة | -a after خ ح ع ض ظ ق أ ص ط and usually ر, else -e (دوشة -e) | Teacher, applied 1.9.59 | Teacher's notes | settled (K28 asks about ر) |
| G7 | "You" to a man | إنتَ, transliterated אִנְתֶה (inte); inta and the Galilean inti for a man are `hearAlso` and accepted | Ben, 2026-10-23 (1.9.60) | Teacher's notes; grammars of Palestinian | settled |
| G8 | Spelling | "As an educated speaker writes on WhatsApp", keeping a known root (قلب, ثلاثة); exceptions هلّق, منيح, كتير, شوي, إحنا, بدّي, هاد | Ben, spec phase | docs/04 §3.3 | settled |
| G9 | MSA and Egyptian/Gulf words as visible distractors | Not used; MSA contrast only in `msaContrast` cards | Ben, 2026-10-25 (D2) | Full scan TCP-05, QA-06 | settled |
| G10 | `byGender` | Only for the learner's own gender (the learner speaks or is addressed); a third person or a thing described is an "A / B" item | Ben, 2026-10-25 (wave 1) | Full scan CC-X01 | settled |
| G11 | Transliteration of لا | Stays לאא though it is said laʔ; changing it would re-key dozens of clips | Review round 1 note | `audit/native-review.md` | proposed |

## Words and phrases

| ID | Question | Decision | Who, when | Rests on | Status |
|---|---|---|---|---|---|
| W1 | "They" | هنّي (הֻנִּי); هم accepted and `hearAlso` | Ben, 2026-10-23 | Teacher's notes | settled |
| W2 | Sunday, Tuesday, Wednesday | الأحد, الثلاثا, الأربعا; الحد, التلات, الأربع accepted | Ben / teacher, 2026-10-23 | Teacher's notes | settled |
| W3 | "Hebrew" (the language) | عبراني; عبريّ accepted | Ben, 2026-10-23 | Teacher's notes | settled |
| W4 | "At night" | بالليل; no ب before الصبح, الظهر, المسا | Teacher, 1.9.59 | Teacher's notes | settled |
| W5 | "How do you say ___?" | كيف بقولو ___ بالعربي؟ (impersonal); بتقول, بنقول `hearAlso` | Teacher, 1.9.59 | Teacher's notes | settled |
| W6 | "Year" | سِنة (סִנֶה), pl. سنين, dual سنتين | Teacher, 1.9.59 | Teacher's notes | settled |
| W7 | "Bless your hands" | يسلمو إيديك / إيديكِ (frame يسلمو إيدين ___); تسلم إيدك accepted | Ben, 2026-10-23 | Teacher's notes | settled |
| W8 | "Please" | لو سمحت taught; من فضلك is spoken too and accepted wherever "please" is recalled | Ben, 2026-10-25 (D17) | Teacher's notes | settled |
| W9 | "This" (m) | هاد (the teacher's هذا is said "had"; spelling and audio unchanged) | Ben, 2026-10-23 | Teacher's notes | settled |
| W10 | Thanks and replies | يسلمو alone is "thanks"; صحتين / صحة → على قلبك; يعطيك العافية → الله يعافيك; سلامتك only to someone ill | Teacher, 2026-10-23 | Teacher's notes | settled |
| W11 | Time words | الأسبوع الجاي, اللي فات, آخر الأسبوع (نهاية الأسبوع is literary), بعد الظهر; ساعة = hour and clock | Teacher, 2026-10-23 | Teacher's notes | settled |
| W12 | u01–u11 basics confirmed in round 1 | Greetings (الحمد لله, أهلا فيك, يسلمو, مسا الخير, كيفك), بدّي, لو سمحت, مي, في / ما في, عنده, دغري / يمين / شمال, قدّيش, أخوي / أختي / أبوي / إمّي, ولاد for children of both sexes, إيمتى, ولا شي, بلا (not بدون), أعطيني, بندورة, دكّان, استنّى, في أرخص؟, قدّيش الساعة, مبارح, بكرا, رح أجي, موعد | Review round 1 | `audit/native-review.md` | proposed (several also used by the teacher) |
| W13 | "Another one" in a shop | أعطيني كمان واحد, not أعطيني ثاني | Review round 1 | `audit/native-review.md` | proposed |
| W14 | Money words | شيكلين for two shekels; غالية; فلوس taught, مصاري `hearAlso` | Review round 1 | `audit/native-review.md` | proposed |
| W15 | Mobile phone | تلفون / موبايل in Israel; جوّال the West Bank word | Review round 1 | `audit/native-review.md` | proposed (K12) |
| W16 | "These are children" | هدول ولاد; هاي only for a feminine singular | Review round 1 | `audit/native-review.md` | proposed |
| W17 | Not taught | صباحو as a morning greeting; ما…ش negation (D11 open); فكّة kept, فراطة regional | Review round 1 | `audit/native-review.md` | proposed |
