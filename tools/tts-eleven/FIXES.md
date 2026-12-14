# ElevenLabs fixes log

How each ElevenLabs pronunciation problem Ben heard was solved, or that it is still open. **Read it before every
pilot or retake**, and add a row the moment Ben picks (or rejects every take of) a fix (Ben, 2026-11-05: "from now on
document how ElevenLabs sound problems were solved").

- A fix for one **word** is a row in [`respell.json`](respell.json) (its `note` says what went wrong, what failed and
  what Ben approved); `pilot.mjs` and `retake.mjs` apply it to every later line. This file lists those words only by
  symptom; the table is the full record.
- A fix that is a **rule** (a model choice, punctuation, a pattern over many words) lives only here.
- Each entry: symptom → what worked → what did not → where and when Ben approved it. Open problems stay in "Open" until
  Ben picks a take.

## Rules

| Symptom | What works | What does not | Source |
|---|---|---|---|
| A question sounds flat (no rising tone) | Send the line to `eleven_v3` with a plain `؟` (`--model eleven_v3`). 3 of 3 single questions in u04, then every u05–u08 question. Not a fixed rule: for three u05 questions with وين (daf7d9bc2f7143ae, ba369ed02228226f, 6a109cadee9c0e9a) and u33 `شو عم بتعمل؟` (819089bd949d104d) Ben picked a v4 take over v3, while he kept v3 for u33 `إنتِ جايّة ولّا لأ؟`. Make takes in both models for a question. **Also try v4 with a Latin `?` in place of `؟`**: Ben picked it for both u07.l10 lines (48090db74d706482 `أَهْلَكْ مِن حيفا?`, a35f600d18b82bd0 `أَهْلِكْ مِن حيفا?`), 2026-12-13; the same day he picked a v4 take with `?` for all three marked u11.l10 questions (4507bdcfe44046af, 4a5730f15328fc6b, dc02f5235efb4ad9), marked for other faults | `eleven_v4` with `؟؟` or `...؟`; three earlier v4 rounds (open item A6); on the two u07.l10 lines, v4 with `؟` (same spelling), and the tag `[curious]` on v3 (one take, twice as long, so probably read aloud) | u04, Ben 2026-11-01; u33 round 4 (2026-11-06): v4 gave the clearly rising tone where v3 read flat, so the u33 thread now defaults questions to v4. Still: make both and let Ben pick |
| Stress on the wrong syllable of a final long vowel (العفو said ʕAfu, مسا said MAsa) | End the word with a glottal stop and sukun: `العَفُوءْ`, `مَسَاءْ`. It needs a comma or `!` right after it: u05 picked `العَفُوءْ، يا كريم!` (the `العفو` row in `respell.json` does not add the comma, so write it into the line sent) | `العَفُو`, `العْفُو`, `العَفْو`, `العَفُوّ`, `العَفُووْ`, `مَسَاا`; in u05 also `اِلْعَفُو`, `إلْعَفو`, v3 `العفُو`, and `العَفُوءْ` with no mark after it | PR 236, u05, Ben 2026-11-05 |
| An extra vowel after a final consonant (kuntu, baʕda, andaka, il-bētu) | A sukun on the last letter: `كُنتْ`, `بَعْدْ`, `عِنْدَكْ`. For البيت (il-bētu) the sukun alone was not enough: `إلْبيتْ` (إلْ plus the sukun, a `respell.json` row) | The plain or fully vowelled word | u22, u11 catch-up, u04 |
| A final ة read -a where the course says -e | `--imala`: `ِهْ` (kasra, ه, sukun). Without the sukun v4 adds -hu or -i inside a sentence | `ِه` alone; `ِة` | u21 (README) |
| A pause before a word that ends in shadda + ة (فكّة) | No sukun: `فَكِّه` | `فَكِّهْ` (the --imala form) | u04, Ben 2026-11-01 |
| ق said q or g | `--qaf` writes أ where the heTranslit has no ק; a row in `respell.json` where أ is misread (`وَءْت`, `أَرِيب`, `إسُّوءْ`) | `أ` before a long vowel at the end (`السوأ`, `فوأ`): read -ʔa | README, u10/u05 catch-up |
| ث said th | `--tha` writes ت | | u06 catch-up |
| -ik (2nd person f.) read -aki | Kasra on the letter before ك, none on ك (`معِك`) | `كِ` | README, u28 |
| A symbol read as a word (`←`, `+`) | `←` is sent as a comma; for `ال + اسم` Ben kept a take of `إلْ، اسم` though it is unclear | | README, u05 2026-11-05 |
| A word heard with the wrong vowel | Write the vowels of its `heTranslit` reading: `طالِبِهْ`, `مْهَنْدْسِهْ`, `أَرِيب`, `هُناك`, `اِلْبَنْك` | The plain word | u02, u05 2026-11-05 |
| The same fault in every retake | Change the spelling: a retake of the same text in v4 sounds almost the same | More takes of the same text | u17 (README) |
| كلّ said wrong (kill) | `كول` | `كُلّ`, `كُلْ` | u22; confirmed u33 (5249138a6acd9eca, 05b90e0d7e8fc79f), Ben 2026-11-05 |
| A pause before السوق after على | Per line: `على السّوءْ` (02ee25fce7c2f425); the `إسُّوءْ` row stays for the word alone or at the start | `على إسُّوءْ` | u33, Ben 2026-11-05 |
| `--qaf` puts أ before a long vowel inside a word (أاعد, واأف, بالأدس) and it comes out wrong | Per word: `وَاإِفْ` (واقف), `بِلْأُدْسْ` (بالقدس), `آعْدين` (قاعدين), `سَاكْنِينْ` (ساكنين). قاعد alone has no single spelling yet: أاعد, ءاعِد and آعِد each won in some lines | The --qaf output | u33, Ben 2026-11-06 |
| A pause after a name before the next word (جودي … لسّا نايمة) | Vowel the whole phrase: `جُودِي لِسّا نايْمِهْ` | | u33, Ben 2026-11-06 |
| A wrong vowel in a verb or word (u33 round 4) | `respell.json` rows: تعمل→`تيعمل`, بتعمل→`بْتِعْمَل`, تعملي→`تِعِمْلي`, بتعملي→`بِتِعِمْلي` (all heard with a), تصبح→`تيصْبَحْ` (heard tu), دوشة→`دوشِهْ` (heard du-sheh), قدّام→`أُدّام` (heard a-ddam), ناس→`نَاسْ` (an -a added), دقايق→`دْأايِءْ` (garbled) | The plain words; `تِعْمَلْ` | u33, Ben 2026-11-06 |
| A global row not enough in one line (سميرة قاعدة) | Per line: `سميرة اعدِه` | The `قاعدة` row | u33, Ben 2026-11-06 |
| Learned MSA tanwin (ghadan, marhaban) | Write the alif as ى: `غدى`, `مرحبى` | `مَرْحَبا` | u17, u22 |
| A literary -un / -u ending on an indefinite noun | A sukun on the last letter: `مَشْرُوعْ جْدِيدْ`, `مَوْعِدْ` | The plain words | u31, Ben's picks (2026-11-07) |
| The article not assimilated before ت (it-taslim heard il-taslim) | Write `إتّ`: `إتّسْلِيمْ`, `إتّأْرير` (like `إلْبيتْ`) | | u31, Ben's picks (2026-11-07) |
| 2nd person -lak read -lik, or -lik read -ak | Spell the vowel and put a sukun on ك: m `بَعَتّْلَكْ` / `وِصْلَكْ`, f `بَعَتّْلِكْ` / `وِصْلِكْ` | | u31, Ben's picks (2026-11-07) |
| An i read as a or u | A long yod: `رَأْيِيك`, `تيصْبَحي` (like `تيعمل`) | | u31, Ben's picks (2026-11-07) |
| بدّو heard baddo | `بِدّو`; at the start of a phrase with و, `وْبِدّو` | | u31, Ben's picks (2026-11-07) |
| A yes/no question heard as a statement, even on v3 and after reordering | Reword it as an "or not" question (`… ولّا لأ؟`); then v4 worked for both genders | `وصلك الملفّ؟`, `الملفّ، وصلك؟` (v3 and v4) | u31, Ben's picks (2026-11-07) |
| المسا at the end of a sentence stressed on ma | `المَسَاءْ!` (an exclamation mark), v3 | | u31, Ben's picks (2026-11-07) |
| Other full spellings that worked | `فَرِيءْ`, `كُلْنا`, `أَرَوّْحْ`, `اُكْتْبي`, `خَلِّصْ` / `خَلّْصي`, `مِتْأَخّْرِين`, `بْشوفُه` | The plain words | u31, Ben's picks (2026-11-07) |
| A gap after a first word that ends in sukun | Add a linking vowel to that word instead of the sukun | The sukun | u30–u32, Ben's picks (2026-11-07) |
| A doubled consonant after the article swallowed (الممرّضة heard il-marrDa) | `إلْمُمَرّْضَة`, v4 | The plain word | u30–u32, Ben's picks (2026-11-07) |
| v3 returns a cut-off clip (about 2.5 s for a three-part sentence) | Make the take again; trimming is not the cause | | u30–u32, Ben's picks (2026-11-07) |
| Catch-up u01–u17 (2026-11-08 to 2026-11-24): the per-word fixes Ben picked are `respell.json` rows, each with a `note` naming the line keys and takes (أصلي, تفضّل, صاحبتي, فاهمة, شوربة, بقول, متقاعد, قطار, الطيّارة, بسوق, البسّة, الكلب, المفتاح, فاضية, مشتاق, سلامتك, رشح and more) | Pass `--respell tools/tts-eleven/respell.json` on every pilot and retake | | `respell.json` notes |
| A past verb said with -tu (قعدت a'adtu, اتّصلت, تمشّيت, رحت, عملت, وصلت, لقيت, خلّصت) | A sukun on the final ت (`أَعَدْتْ`, `خَلَّصْتْ`, `لَأَيْتْ`); automatic with `--rules` (text.mjs) wherever the heTranslit ends in ת | The plain verb | u14, u17 catch-up, Ben 2026-11-15 to 2026-11-24 |
| The article not assimilated before a sun letter (الطيّارة, الطاولة, الثلّاجة heard al-) | `إ` + the letter doubled: `إطّيّارة`, `إطّاوْلِهْ`, `إتّلّاجِهْ`; automatic with `--rules` where the heTranslit starts with אִ and a doubled letter, only before ت, ث, ط. With `--vowel`, before the other sun letters the article stays written and the rest is vowelled with the letter doubled (`الشُّغُلْ`, `الدِّكْتُورَه`, `السَّاعَه`), the spelling Ben picked for Karim's الشغل (3f2c4f0f5eaa50ce.t2, u36 round 2) | `الطّاوْلِه`; before ش `إشّغُل`/`إشّغُول` broke الشغل (a pause, a wrong word, 4 of 4 lines rejected) | u13, u14 catch-up, Ben 2026-11-10 to 2026-11-19; u18 الشغل, Ben 2026-11-29 |
| ثلّاجة went out with ة and ث | `--imala` missed words whose heTranslit has a geresh before the final ה (תַלַּאגֶ'ה); fixed in text.mjs 2026-11-24. Use `--tha` too | | u14 catch-up |
| A question read flat (catch-up) | v3 won most of Ben's marked questions (u02 أصلك, u09 بدِّك, u14, u15 في مكان قريب؟); `pilot.mjs --question-model eleven_v3` makes every question on v3 first. Some still need retakes | | u02–u15 catch-up |
| A gap after إنتَ / إنتِ in a question | v3 with a fatha on the ت and no stop: `إنْتَه جاهِز؟`, `إنْتَهْ فاضي هلّأ؟`; for إنتِ the row form or `إنتِ` | `إنْتِهْ` (the row) on v4, `إنتِهجاهِز؟` joined | u14, u15 catch-up, Ben 2026-11-19/21 |
| A drawn-out آه before a comma (aaah) | A full stop after it: `أه. بدّي شاي مع عسل.` | `أه،`, `أَهْ،`, `آهْ،`, and no punctuation | u09 catch-up, Ben 2026-11-08 |
| The first word of a line said literary (الورقة في الخزانة) | A leading comma: `، اِلْوَرَءَة في الخَزانِهْ` (v4) | `إلْوَرَأَة`, `لْوَرْءَة` and other spellings | u14 catch-up, Ben 2026-11-19 |
| A gap after the first word (هاي صاحبتي) | Drop the final period (`هاي صاحْبْتي`); in a longer line a comma before it (`أهلا فيك، هاي …`) | `هايْ`, joined `هايْصاحْبْتي` | u07 catch-up, Ben 2026-11-08 |
| A two-word phrase too slow (هيك هيك) | The take sped up 1.25x with ffmpeg atempo (pitch kept) | ElevenLabs `speed: 1.2`, joined spelling | u01 catch-up, Ben 2026-11-08 |
| A word marked even though it already had a respell row or a rule spelling (u36: كنتْ, ألتلّك, إشّغل, إصّبح marked 2–8 times each) | **Full vowelling read off the heTranslit** (fatha/kasra/damma per point, sukun on every vowelless letter including the last): it was the spelling of 29 of Ben's 32 picks in u36 round 1. Weaker than it looks (corrected 2026-11-29): takes Gemini flagged were left off the page, so in 7 of the 32 lines only one spelling was offered; where Ben could choose between this and an alternative it won 22 of 25. The plain text was not retaken as a control, so a better take may explain part of it. Voices: Karim speaks with Hadi N's voice and Samira with Salma's, so they are not separate evidence. Rows written that way: `كُنْتْ`, `أُلْتِلَّكْ`, `رْبِحْتْ`, `مْنِتْأَخَّرْ`, `مْنِعْمَلْ`, `إِزَا`, `وَءْتْ`, `عِنْدِي`, `مِشْ`, `إدِّكْتُورْ`, `مِنْضَلّْ` | Partial vowelling (the older rows), and the alternatives: `كونتْ` (heard kawwant in all 9 lines), `اُلْتِلَّكْ`, `مْنيعمل`, `إزا`, `وَئْت`. The alternative won only 3 times (`ربِحْتْ` twice, `إصُّبُح` once) | u36 round 1, Ben 2026-11-26 |
| Writing the full vowelling by hand for every word | `--vowel` (text.mjs `vowelize`, 2026-11-26) writes it from the heTranslit for every word whose letters pair up; table rows still win and run first. It reproduces the u36 winners (`كُنْتْ`, `أُلْتِلَّكْ`, `رْبِحْتْ`, `مْنِعْمَلْ`). First full trial: u37's listening lines (Ben's choice, 2026-11-26) | A word ending in an -e the Arabic does not write (`إنتَ` אִנְתֶה) is left alone: the rule would read inti | u36, u37 |
| A short line with كنت marked on v4 (u36 `ما كنت عرفت`, `لولا سميرة، ما كنت عرفت.`) | The same `كُنْتْ` on **v3** (33af666c2eab76cc.t3 Hadi N, bc879240ea6ab649.t3 Karim) | `كُنْتْ`, `كُنِتْ`, `كِنِتْ`, `كونتْ` on v4 | u36 round 2, Ben 2026-11-27 |
| كعكة before بالبيت read ka3kihi (u36 `عملنا كعكة بالبيت.`) | v3 with the whole line vowelled: `عْمِلْنا كَعْكِهْ بِلْبيت.` (e1cc9b3e6079c7e0.t3) | `كَعْكِهْ` / `كَعْكِه` with `بالبيتْ` on v4 | u36 round 2, Ben 2026-11-27 |
| الشغل wrong in every spelling in Karim's `أنا بحبّ الشغل معك!` | `مِشْ مشكلِهْ. أنا بَحِبّ الشُّغُل مَعَك!` (the article written, بَحِبّ and مَعَك vowelled; 3f2c4f0f5eaa50ce.t2, v4) | `إشُّغُلْ`, `إشّغول`, `إشّغُلْ`, `إشّغُول`, `إشْشُغُل` | u36 round 2, Ben 2026-11-27 |
| A per-voice spelling? | Not needed so far: in u36 the same spelling won and lost within one voice depending on the line (`كُنْتْ` in Hadi N won in long lines, lost in short ones), and the winners above won across voices. The rows stay voice-free | | u36 round 1, Ben 2026-11-26 |
| A question on v3 marked (u36 `بكرا عندك وقت؟`) | Make it on v4 too: the same spelling won on v4 (3c7ef42f260b0e0b.t1), while its f twin won on v3 (d176a67a68880695.t2). Keep making both | | u36 round 1, Ben 2026-11-26 |
| ما شاء الله said wrong (מַאשַאלְלַה) | `مَا شَاءْ الله`, v4 alone and v3 before a question (4 of 5 lines; in the fifth the plain take was kept) | `ماشالله`, `مَاشَالله`, `ماشاالله` were offered and not picked | u07/u08 round 2, Ben 2026-11-29 |
| فهمت said fahimt in ما فهمت، شو يعني؟ | v3 with `فهِمْت` (7961f13cca774375); in 466f4bb2c1b07cf9 Ben picked v3 with `فْهِمْت` | | u07/u08 round 2, Ben 2026-11-29 |
| شو في ما في؟ | v3 with the vowels: `شو فِي ما فِي؟` | v4 with `؟؟`, `شو في، ما في؟` | u07/u08 round 2, Ben 2026-11-29 |
| فهمت alone, heard fahimt | v4 `فِهِمْت` (4261db03a23d376e) | v4 `فْهِمْت`, `فْهِمْتْ`, `فهِمْت` | u07/u08 round 3, Ben 2026-11-29 |
| A gap between two words (كريم منيح.) | The plain text on v3 (d3d44edb1bf21e31) | v4 `كريم مْنِيح.`, `كَرِيم مْنِيحْ.`, `كريم منيح`; a linking vowel and the fully vowelled phrase were offered and not picked | u07/u08 round 3, Ben 2026-11-29 |
| الشغل broken: a gap before it and an odd sound | Plain `الشغل` (no row): in the spelling test Ben accepted one take each of `الشغل`, `الشُّغُل` and `الشُّغْل`, then in all five u18 lines he picked a v4 take of plain `الشغل` over `الشُّغُل` / `الشُّغْل` (2026-12-02), and passed 15 more clips with it | `إشّغل`, `إشّغُل`, `إشّغُول` (the sun-letter rewrite, since limited to ت/ث/ط), `اِشُّغُل` | u18 catch-up, Ben 2026-11-29 to 12-02 |
| 1sg and 3fsg past spelled alike (تركت: tarakt / tarkat) | Two rows on the same Arabic, told apart by the heTranslit: `تَرَكْتْ` (תַרַכְּת), `تَرْكَتْ` (תַרְכַת) | The plain spelling, read either way | u18 catch-up, Ben 2026-11-29/12-02 |
| كلّ heard kōl with the كول row | `كُلّ` on v4 (2 of 3 lines), plain `كل` on v4 (1). The rows now send `كُلّ`, but كول won before (u12, u22, u33): record about 6 takes | `كول` (v3) | u19 catch-up, Ben 2026-12-02 |
| أهلك (-ak / -ik) in a question heard ahlaka / ahlika, with a long gap at the end | v4 with the vowels spelled and a sukun on ك: `أَهْلَكْ مِن حيفا?` / `أَهْلِكْ مِن حيفا?` (the Latin `?`: the flat-question row) | The plain text on v3; takes offered and not picked: v3 with the same spelling, `أهلَكْ` / `أهلِكْ` alone, no sukun on ك | u07.l10, Ben 2026-12-06 and 12-13 |
| A wrong first vowel in عندِك (andik), درس (diris), بدّي (baddi) | `respell.json` rows: `عِنْدِكْ`, `دَرْس` (both on v4), `بِدّي` (on v3) | `عندِكْ` (the old row, no vowel on ع) and plain `درس` on v3; plain `بدّي` on v4 | u08.l10, Ben 2026-12-13 |
| وقت heard wak / wat | `وَءْتْ` (sukun on both, now the `respell.json` row), v4 | `وَءْت` (the old row); `وَأْتْ` and `وَءِتْ` were offered and not picked | u11.l10, Ben 2026-12-13 |
| أيّ يوم heard ayye, and a gap after تعال | `أَيْ يوم` (a `respell.json` row) and `تَعال أَيْ يوم`, v4 | The plain `أيّ`; `أَيّْ يُوم`, `أَيّ يوم`, `تَعالَ` were offered and not picked. Not `تَعَالِ`: it sounds like the feminine تعالي | u11.l10, Ben 2026-12-13 |
| كيفِك marked in `أهلين! كيفِك آخر فترة؟` on v3 (Ben did not say what he heard) | `كِيفِكْ` with a Latin `?`, v4. No `respell.json` row: plain `كيفِك` passed in many v4 lines | Plain `كيفِك` on v3 | u11.l10, Ben 2026-12-13 |
| الطقس sent as إطّأس (the sun-letter rule) | `الطَّأْس` on v4 (3 lines), plain `الطأس` on v3 (1); a row. ط may need to leave the sun-letter rule | `إطّأس`, `إطَّأْسْ` | u20 catch-up, Ben 2026-12-05 |
| على heard wrong in two lines | Per line, no row: `عَلا` (v4), `علا` (v3), `عَلَى` (v4) each won once; plain على passes in most lines | | u20 catch-up, Ben 2026-12-05 |
| ناوية stressed on the last syllable | `ناوْيِة` on v4 (a row) | `ناوْيِه`, `نَاوْيِه` | u20 catch-up, Ben 2026-12-05 |
| الطقس alone (a one-word line) heard aṭṭaʔs | Per line: `إِطْطَأْس` (the double t written out), v4 (bc4bfd8e9abc5870 t22). The الطقس row (`الطَّأْس`) stays for sentences | `الطَّأْس`, `إطّأس`, `اِطَّأْس`, `إِطَّأْس`, `إطَّأْس.`, `إِتْطَأْس`, `إِ طَّأْس`, `إيطَّأْس` (v4 and v3) | u20 catch-up, Ben 2026-12-06 |
| A noun said with a case ending (شخص shakhṣun, تلت tultu, والبحر baḥru) | The word vowelled, on v4: `شَخْصْ` and `تُلْتْ` with a sukun at the end (2 lines each), `والبَحْر` without one (1 line); rows | The plain words | u21 catch-up, Ben 2026-12-13 |
| عمارة before an adjective heard ʕimārat | An alif for the ة: `عِمارَا` on v4 (a row) | Plain `عمارة`, `عِمارَه`, `عِمارَهْ` | u21 catch-up, Ben 2026-12-13 |
| هاي heard wrong in two lines; قوية in two | Per line, no row, since two spellings won once each: `هَاي` / `هايْ` (v4); `أَوِيِّه` (v4) / `أَوِيّة` (v3) | Plain in those lines; plain هاي passes in most others | u21 catch-up, Ben 2026-12-13 |
| A long gap in شكرا! قدّيش؟ | A comma for the `!`: `شُكْرَن، أَدِّيش؟` (v4) | `شكرا!`, `شكرا،`, no mark | u21 catch-up, Ben 2026-12-13 |
| الشقّة heard ish-shaʔʔatu in one line | Per line, no row: `الشَأَّا` on v4 (5cb7a1209136f1a4 t8); the same word passed as `الشأة` in another u21 line | `الشأة` in that line | u21 catch-up, Ben 2026-12-13 |
| A short u or ō read as another vowel: أغنية (a), تجربة (i / a), دورة (da-ora) | The damma written out, v4: `أُغْنِيِّهْ` alone, `الأُغْنِيِهْ` in a sentence, `تَجْرُبِهْ` / `تَجْرُوبِهْ`, `بْدُورا` / `بدُورَة`, `إدُّورَة` (`respell.json` rows) | The plain words; `لُغْنِيِهْ`, `بِدورَة`, `الدُّورا` were offered and not picked | u12.l13, Ben 2026-12-13 |
| حلو at the start of a line barely audible (`حلو! عشان العربي؟`, v3) | v4 with a full stop instead of `!`: `حِلوُ. عشان العربي?` | `حِلو!` on v3 and v4, `حِلُو!` were offered and not picked | u12.l13, Ben 2026-12-13 |
| بالمسا at the end of a question cut off (v3, 1.2 s) | v4 `بالمَسَاءْ?` | v3 `بالمَسَاءْ؟` was offered and not picked | u12.l13, Ben 2026-12-13 |
| A word with a `respell.json` row went out without it (u38 مشتاق sent `مِشْتَاأْ` and قالت `أَالَتْ`, u42-u51 بشوف `بَشُوفْ`, u45 تشربي `تِشْرْبِي`, u43-u51 قال `أَالْ`, u40 and u49 ولد) | The row was matched on the exact string of its heTranslit, and the lesson typed the same reading another way: no dagesh (מִשְתַאא / מִשְתַּאא), no shin dot (בַּשוּף / בַּשׁוּף), a patah for the row's qamats (אַאלַת / אָאלַת), a shva written or left out, the geresh after the vowel (חַ' / ח'ַ), a letter's marks in another order. `text.mjs` now matches a row on the letters and their vowels (`reading`, 2026-12-14); 53 lines of u38-u51 get the picked spelling, and `stale.mjs` lists their older takes | Fixing the heTranslit of each lesson by hand: the next unit types it differently again | Found before u37-u42's listening pages, 2026-12-14; not heard by Ben yet |
| u36 rest page, lines 1–100: 16 lines marked, 13 solved in round 7 (wip-takes/u36/picks-r7.json) | على heard wrong or as a bare ʕa: `عَلَى`, v3 in Salma's question (da84abd7a7a52236 t3), v4 with a Latin `?` in Karim's (995fbe0a5be62cc5 t1). وإنتَ heard w-inti in Salma's voice: `وْإِنْتِه?` on v4, no sukun on ه (2a390e790d012237 t1). حفلة heard ḥaflo in Salma's v3 line: `حَفْلِهْ` with the sukun, v3 (751e6405e61df19b t2). بشتري heard bishtri: `بَشْتْرِي`, v4 (8bd873ad2edd33fe t1). جايزة alone with a hard g: `ژَايْزِهْ`, v4 (bd424d19bb597efc t1). حظّ alone with ظ said th: `حَضّْ`, v4 (639b3a956b165797 t1). توقّعت heard tuawwat: `تْوَأَّعْتْ`, v4, alone and in a sentence (ddb2eb3022e655e2 t1, c57dc8cecbb7485c t1). نجحت with -tu or the stress on ن: the same `نْجِحْتْ` on v3 (d171189f78a7041a t2, 49ccd89799c1dc7c t3). كنت and رحت with -tu in لو كنت محلّك، كان رحت على الحفلة: v3 with the spelling that won on v4 for the بيت twin, `لو كنتْ محلّك، كانْ رُحْت على الحفلِهْ.` (c4c322b2de97b65e t4). حلمت with -tu: v3 with light vowelling, `حلِمْت إنِّك فْشِلْتي بالامتحان.` (3d6de74b721dc763 t4). No `respell.json` rows: the plain or `--vowel` spelling of each word passed in other u36 lines, so these are per-line | The spelling each line was first heard with; of the takes offered and not picked: `علا` / `عَلَا`, `وإنْتَه`, `حَفْلِه،` with a comma, `ژايزِهْ`, `حَضّ` without the sukun and `حَظّ` on v3, `تْوَءَّعْتْ`, `نجِحْت` | u36 round 7, Ben 2026-12-14 |

## Open

| Line | Symptom | Tried | Next |
|---|---|---|---|
| u34 بس and بعد before a consonant, in Umm Samir's voice (`لا لا، بس شوي!`, `بعد ساعة اقلب الطنجرة`) | A final vowel added (bassa; ba'da / ba'di) however it is written | `بَسّْ`, `بَس`, `بس`, `بَعْدِ`, `بَعد`, `بعد` (u34 rounds 1–2, Ben 2026-11-27) | Round 3 (u34 pick-r3): `بَسّ،` with a comma, `بَسْ` without the comma after لا, `بَسّ` on v3; `بَعْد`, `بَعدْ` on v4, `بَعْدْ` on v3. Gemini still heard ba'da on every بعد take |
| u34 `كول` (eat!, alone) | Heard kōl with an odd, American-sounding accent | `كول`, `كُوْل` (v4) | Round 3: `كُولْ`, `كُوولْ!` on v4, `كول` on v3 |
| u30 `والله لازم تيجي!` | A pause after والله | | |
| u35 `لقيتها` (alone and in `لقيتها تحت الكرسي`) | Ben heard it wrong in every v4 take (he wrote לַאֵיתְהַא); `لَأِيتْهَا` won on v3 in `وما لقيتها` (8755c3e6801e6ad8 t4) | `لَأِيتْهَا`, `لَأَيْتْها`, `لَئِيتْها` on v4 (u35 r1–r3) | Alone: `لَئيتْها` on v3 won (69cb019c691ad411 t12; u35 r5, Ben 2026-12-07). At the start of the sentence it was heard la'itha / la'aytaha in r5; `لَئيتْها،` with a comma after it won on v4 (4147b0cf8baf61c7 t12; u35 r6, Ben 2026-12-07) |
| u35 `شكرتها على الهديّة.` | No take kept, no note | `شَكَرْتْهَا` v4 and v3, `شَكَرْتها` v4 | Solved: plain `شَكَرْتها على الهديِّهْ.` on v3 (4b63634a05944800 t7; u35 r4, Ben 2026-12-06) |
| u35 Karim `وين المفتاح؟ معك؟` | No take kept, no note | `إلْمِفْتاحْ` v4 and v3, `اِلْمِفْتَاحْ` v3, plain `وين` v3 | Solved: plain `وين المفتاح؟ مَعَك؟` on v3 (0c443583427bbfa9 t6; u35 r4, Ben 2026-12-06) |
| u35 Karim `… بكلّ مكان …` | `بْكُلّْ` heard bkil in the long line; in short lines `بْكُلّ` won on v4 (261401c942811ae7 t3) and `بْكُلّْ` on v3 (8755c3e6801e6ad8 t4) | `بْكُلّْ`, `بِكُلّْ`, `بِكُلْ`, `بْكُلْ` on v4 | Solved: `بْكُلّْ` on v3 (ab4f9214928c41e7 t7; u35 r4, Ben 2026-12-06) |
| u35 Salma `قلتلّو الحفلة يوم السبت.` and `دوّرت عليها بكلّ البيت، وما لقيتها.` | الحفلة heard -a; بكلّ heard bkil, لقيتها la'ayatuha, "literary" (rest1-rest3, Ben 2026-12-07 to 2026-12-13) | Many spellings on v4 and v3 | Solved on v3: `الحَفْلِه،` with a comma after it (2977918d938bb160 t13), `بْكُلّ البِيتْ، ومَا لَأِيتْهَا` (577d330de0f08f9f t11; Ben 2026-12-13). For Salma, try v3 first with these words; 24 unheard Salma lines in u36-u51 have them (wip-takes/salma-risk.json) |
| u35 Leila (Judy) `دوّرت عليها، وما لقيتها.` | ومَا heard wuama and لقيتها la'eytwuha in all 9 takes (rest2–rest7, Ben 2026-12-13) | `لَئيتْها`, `لَأِيتْهَا`, `لَءِيتْها`, `لَئِتْهَا` and plain, on v4 and v3 | Not solved by spelling. The line was only a reply distractor, so Judy's `ورجيني الهديّة! بدّي أشوفها هلّق.` (already picked) replaced it (Ben 2026-12-13). In Leila's voice expect لقيتها to fail: give the line to a voice that says it (Hadi N, Salma) or reword it |
| u35 Sara (shir) `سميرة بعتتلي رسالة، وقلتلها آه.` | آه at the end of the sentence: a strong h (אַהּ) or a bad vowel in all 7 takes; t4/t5 (`آ.`) "reasonable" but still rejected (rest5–rest7, Ben 2026-12-13) | `اَه.`, `آ.`, `أَ.` and plain, on v4 and v3 | Reworded: `وقلتلها أكيد.` (Ben 2026-12-13). No spelling of a sentence-final آه has worked yet; before a comma see the آه respell row |
| u35 Leila (Judy) `كريم! في هديّة إلي؟` | No rising tone on v4; on v3 إلي heard ilay (5 takes, rest5–rest7, Ben 2026-12-13) | `إلِي` and `إِلِي`, on v4 and v3 | Reworded as an "or not" question (the Rules row): `كريم! في هديّة إلي ولّا لأ؟` (Ben 2026-12-13) |
| `آه` (all voices) | The h too strong, or heard as a sigh (u35, Ben 2026-12-06 to 2026-12-13) | `أه`, `أَهْ`, `آه` lost; A/B of `اَه،` and `أَ،` on six voices: 3 to 3 with u35 (wip-takes/ah-ab-picks.txt) | Keep `اَه` (the row); retake a marked line with `أَ،` |
| u33 `بالسوق` | With `--qaf` it goes out as `بالسوأ`, heard su'a | | `بالسّوءْ`, not heard yet |
| u33 and later | Ben preferred the 2026-10-31 take over one made 2026-11-05 with identical settings (same text, v4, Hadi N, 64 kbps / 44.1 kHz) on 5 of 6 lines he had approved: a "new, odd sound" | | v4 drift or take-to-take variance; recheck in a few days with the same lines |
| u33 `ساكنة` | The best take still sounds saakine (the `ساكْنِهْ` row) | | Another spelling |
| u33 `بعد خمس دقايق` | Heard "ba'deh, khamsi" | | |
| u33 `شايفة` inside a question | Wrong | | |
| u36–u40 round 2: 10 lines with `الله`, `والله`, `بالله`, `لله` | `--vowel` read the name of God off its heTranslit (אַלְלַה, וַלְלַה) and sent `اَلْلَهْ`, `وَالْلَهْ`, a spelling no one had heard | `اَلْلَهْ`, `وَالْلَهْ` (v4-r2) | `text.mjs` now leaves the word as written, the spelling of every take Ben passed since u01 (`vowelizeWord`, 2026-11-30); the 10 lines retaken that way (allah-r1) wait for Ben's picks |
| u36 `لو كنت محلّك` (Hadi N, Salma), `لولاك، ما كنت عرفت.` (Hadi N, Karim) | كنت said with a vowel after it (kuntu, kunta, kunti) in every take Ben heard, though `كُنْتْ` won in the longer lines and on v3 in `ما كنت عرفت` and `لولا سميرة، ما كنت عرفت.` (33af666c2eab76cc.t3, bc879240ea6ab649.t3; Ben 2026-11-27) | v4: `كنتْ`, `كُنْتْ`, `كونتْ` (kawwant), `كُنِتْ`, `كِنِتْ`; v3: `كُنْتْ` in `لو كنت محلّك` | Round 3 (u36 pick-r3): v3 plain, v3 and v4 `كُنْت` without the final sukun; Gemini still heard kunta in all but the plain v3 take of `لو كنت محلّك` |
| u36 `لولاك` | Stress on the first syllable (Hadi N), a doubling heard (Karim) | `لَوْلَاكْ،`, `لو لاكْ،`, `لَولاك،` (v4, round 2: none picked) | Round 3 kept the plain `لولاك` on v3 and v4 |
| u36 `إذا في وقت` (alone, Hadi N) | Rejected in four v4 spellings | `إِزَا في وَءْتْ`, `إزا في وَئْت`, `إِزَا فِي وَءِتْ`, `إزا في وَأتْ` | Round 3 on v3: `إِزَا فِي وَءْتْ`, `إزا في وأت` (both passed Gemini) |
| u07 آه at the start of a line | Ben: still sometimes a sigh (ahh). `أه.` won in one line (9fc6bbeaa6c1d118); in four others he kept the plain `آه،` take | `أهْ.` | `أه. أنا مِتْجَوِّزِهْ` (v4) won in 7325e6cd86ffe4be; no round is planned |

## Candidates (not yet heard by Ben)

Spellings that only passed Gemini (both models, trusted claims) or come from another thread. Not rules yet: they move
to "Rules" (and a `respell.json` row) when Ben picks a take that used them.

| Word or symptom | Gemini heard | Candidate that passed Gemini | Source |
|---|---|---|---|
| ناوية (נַאוְיֶה), with `--imala` `ناويِهْ` | nawiha, nawih | `ناوْيِه` (sukun on و, none on the final ه) in 8 of 10 lines; `ناوْيِهْ` failed | u20 Gemini pass, 2026-11-07 |
| كلّ | kulla (plain), kūl (`كول`) | `كُلْ`. Note: Ben approved `كول` in u22/u33 by ear, so Gemini's verdict on `كول` is a false alarm there | u12 Gemini pass |
| سلطة (סַלַטַה) | sulṭa | `سَلَطَة` or `سَلَطة` | u09 Gemini pass |
| أخوي (אַח'וּי) | akhuya | `أَخُويْ` | u07 Gemini pass |
| ولد, ولاد | wulid, wleed | `وَلَد`, `وْلاد` | u07, u21 Gemini pass |
| متأخّرة (מִתְאַחַּ'רַה) | muta'akhkhira | `مِتْأَخَّرَة` | u13 Gemini pass |
| إشارة (אִשַׁארַה) | ishārahu | `إشارا` | u13 Gemini pass |
| الساعة at the start | issāʿatu | `السّاعَهْ` | u16 Gemini pass |
| طبخت, شربت, نام (a final -u / -a) | tabakhtu, nāma | a sukun on the last letter, a comma before و: `طبخْتْ غدى، وشْرِبْتْ`, `نامْ` | u17, u18 Gemini pass |
| بعد in a v3 question | baʕda, baʕdi | `بعدْ` | u20 Gemini pass |
| عند heard ʕinda | | `عِنْدْ` | u30–u32 thread, 2026-11-06 |
| نادية | | `نادْيِه` | u30–u32 thread, 2026-11-06 |
| يومين heard yawmayn | | `يُومِينْ` (Gemini still flagged it in u14) | u30–u32 thread, 2026-11-06 |
| حبيبتي | | `حَبيبْتِي` | u30–u32 thread, 2026-11-06 |
| زهقت heard zahaat | | `زْهِءْت` | u30–u32 thread, 2026-11-06 |

Still failing every take in the Gemini pass (on Ben's pages in the "still failing" section): `و ربع` (u11), the
construct-state card `غرفة النوم · مدرسة جودي · …` (u14, heard ghurfat / ghurfatu), `الاجتماع بعد يومين` (u14),
`سميرة كتبت رسالة` (u17, as in the `كتبت` row's note), `شو بدّك؟` in Salma's voice (u17, heard biddik), two `ناوية`
lines (u20).
