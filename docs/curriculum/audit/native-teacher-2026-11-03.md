# Ben's Arabic teacher: lesson notes, second pass (read 2026-11-02, decided 2026-11-03)

Source: the same Google Doc as [the first pass](native-teacher-2026-10-23.md) (8 tabs, now with the lesson of
2026-11-02), read whole and compared word by word and pattern by pattern with the lexicon and every line of u01–u29.
The first pass's changes are not repeated here. Ben decided every point on 2026-11-03: all recommendations taken except
G6.

## Decisions and what was done

| Id | The teacher | The course before | Decision (Ben, 2026-11-03) | Done |
|---|---|---|---|---|
| G1 | All eight possessive endings: كتابنا, كتابكو, كتابهن, and with ة مكتبتنا | ـي, ـك, ـو, ـها only; no noun with "our / your (pl) / their" | Teach her ـنا, ـكو, ـهن; accept ـكم, ـهم; explain that both exist | Catch-up lesson u14.l7; `dialect-variants.ts` accepts ـكم / ـهم for ـكو / ـهن and back |
| G2 | ة becomes ت before a possessive ending, as a rule | The rule for the construct state only (u14.l4) | A tip | Tip card in u07.l4 |
| G3 | Future راح (راح يبدا, راح أزور) | رح; راح hear-also on رح أجي only | Use the spelling that is more common in writing, accept the other, explain it if it is common | Grammars and course books write رح ([elon.io](https://elon.io/grammar/arabic-levantine/particles/rah), [adrosverse](https://www.adrosverse.com/palestinian-jordanian-levantine-arabic-4-1-future-tense/)); no corpus count was found. رح stays; راح is accepted in every answer; the u19.l3 tip says some native speakers write راح |
| G4 | ما بحكيش, مكنش, ما بشتغلوش, فش / مفش | ما only; the MSA lint rejected ما…ش as Egyptian | Accept it, and show both forms from now on (both are correct) | Accepted in every answer; tip card in u19.l3; the `ma_sh_negation` lint rule removed (Palestinian has ما…ش, [Wikipedia](https://en.wikipedia.org/wiki/Palestinian_Arabic)). From u30 on, lines may use either form (open item I41) |
| G5 | هداك as "last" (the most common, with الماضي and اللي فات) | اللي فات only | Accept | Accepted after a time word: الأسبوع هداك, السنة هديك, الأسبوع الماضي |
| G6 | جمعة also "week" | الجمعة = Friday | No change: she taught it as an anecdote, and her time lesson uses the course's form | Nothing |
| G7 | أسبوعين / أسابيع, شهرين / أشهر, سنتين / سنين | يومين, ساعتين only | Teach | Catch-up lesson u11.l9 |
| G8 | كان بدّي, بلّشت / بديت, حاولت, بفضّي | None | Teach later | `level-vocab.yaml` (بلّش, حاول catchUp u24) |
| G9 | أشخاص after a number, ناس in general | ناس only | Teach later | `level-vocab.yaml` (شخص, أشخاص catchUp u21) |
| G10 | وجه الصبح, مغرب, نصّ الليل, على بين | None | Teach | نصّ الليل and المغرب in u11.l9; the others wait |
| S1 | ظ said as a heavy ד, like ض | The "written one way, said another" card had ق ث ذ | Add | u00.l2 card |
| S2 | ق by region: א in most of the country, ק Druze, Nazareth, the Triangle, ג Bedouin | Not said | Add one sentence | u00.l2 ق card |
| — | كيف حالك beside كيفك | hear-also كيف الحال | Accept | Accepted in every answer |
| — | Her other vocabulary (§4 of the review) | Not taught up to u29 | Into the level list and later units | 77 rows in `content/reference/level-vocab.yaml` (catchUp per unit) |

## How she teaches, compared with the app

- Every topic is a set of real questions about the learner's own life, with answer options (worker, student, looking
  for work, retired). The app's `speak_respond` mostly answers for a character. Not changed.
- Free homework ("six time words, tell something from your week") that she corrects. The app has no free-text
  correction (out of v1).
- Each word in two example sentences, gender fill-ins, "circle the right answer": the app has the same kinds.

## Answer matching

`packages/core/src/answer-match/dialect-variants.ts` adds the forms above as extra candidates of every typed and spoken
answer (docs/05, "Answer-matching rules"). The ش of the negation is never a typo (بحب for بحبش is wrong), and speech
accepts only the ش forms that keep ما (a transcript drops a final ش too easily).
