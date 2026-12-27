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
| The article not assimilated before a sun letter (الطيّارة, الطاولة, الثلّاجة heard al-) | `إ` + the letter doubled: `إطّيّارة`, `إطّاوْلِهْ`, `إتّلّاجِهْ`; automatic with `--rules` where the heTranslit starts with אִ and a doubled letter, only before ت, ث, ط | `الطّاوْلِه`; before ش `إشّغُل`/`إشّغُول` broke الشغل (a pause, a wrong word, 4 of 4 lines rejected) | u13, u14 catch-up, Ben 2026-11-10 to 2026-11-19; u18 الشغل, Ben 2026-11-29 |
| ثلّاجة went out with ة and ث | `--imala` missed words whose heTranslit has a geresh before the final ה (תַלַּאגֶ'ה); fixed in text.mjs 2026-11-24. Use `--tha` too | | u14 catch-up |
| A question read flat (catch-up) | v3 won most of Ben's marked questions (u02 أصلك, u09 بدِّك, u14, u15 في مكان قريب؟); `pilot.mjs --question-model eleven_v3` makes every question on v3 first. Some still need retakes | | u02–u15 catch-up |
| A gap after إنتَ / إنتِ in a question | v3 with a fatha on the ت and no stop: `إنْتَه جاهِز؟`, `إنْتَهْ فاضي هلّأ؟`; for إنتِ the row form or `إنتِ` | `إنْتِهْ` (the row) on v4, `إنتِهجاهِز؟` joined | u14, u15 catch-up, Ben 2026-11-19/21 |
| A drawn-out آه before a comma (aaah) | A full stop after it: `أه. بدّي شاي مع عسل.` | `أه،`, `أَهْ،`, `آهْ،`, and no punctuation | u09 catch-up, Ben 2026-11-08 |
| The first word of a line said literary (الورقة في الخزانة) | A leading comma: `، اِلْوَرَءَة في الخَزانِهْ` (v4) | `إلْوَرَأَة`, `لْوَرْءَة` and other spellings | u14 catch-up, Ben 2026-11-19 |
| A gap after the first word (هاي صاحبتي) | Drop the final period (`هاي صاحْبْتي`); in a longer line a comma before it (`أهلا فيك، هاي …`) | `هايْ`, joined `هايْصاحْبْتي` | u07 catch-up, Ben 2026-11-08 |
| A two-word phrase too slow (هيك هيك) | The take sped up 1.25x with ffmpeg atempo (pitch kept) | ElevenLabs `speed: 1.2`, joined spelling | u01 catch-up, Ben 2026-11-08 |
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
| اقلبي heard albi | `إِءْلْبِي إطّنْجَرَهْ على الصّينيِهْ`, v4 (a `respell.json` row for the verb) | The --qaf output `األبي`; `إِءِلْبي`, `إِأْلْبِي` were offered and not picked | u34.l14, Ben 2026-12-14 |
| بتعمل / بتعملي heard with a, on v3 | The long yod `بتيعمل` / `بتيعملي` on v4 with a Latin `?` | The rows `بْتِعْمَل` / `بِتِعِمْلي` on v3; the same on v4 were offered and not picked | u34.l14, Ben 2026-12-14 |
| طريقة in the construct state marked in `هاي طريقة ستّي` / `إمّي` (Ben did not say what he heard) | `طَرِيأِتْ`, v4 (a row) | `طريأة`; `طَريأِت`, `طَريئِة` were offered and not picked | u34.l14, Ben 2026-12-14 |
| A gap after هاي (`هاي أحسن طريقة.`) | No final period, and the vowels written: `هاي أَحْسَن طَريأة`, v4 (the same fix as هاي صاحبتي, u07) | A linking vowel, `هايَ` / `هايِ`, was offered and not picked | u34.l14, Ben 2026-12-14 |
| نوّرت stressed on the doubled w (Ben's report 2026-12-09: the stress is on the n) | `نَوَّرْتْ`: on v3 for the word alone and with `!` (8b401aaa299c95db t5, its trailing second of silence cut; 3a834924b512d7ce t3), on v4 in `أهلا وسهلا! نَوَّرْتْ!` (a4771f8a4077e9e1 t1); a `respell.json` row | The plain `نوّرت` (t0 of all three); v4 `نَوَّرْتْ` alone and `نَوْوَرْتْ` were offered and not picked | u26.l2, Ben 2026-12-20 |
| دوق heard with a q (Ben's reports 2026-12-02 and 12-05) | `دُوءْ` on v4, alone and in `دُوءْ الرُّزّ!` (b19740bd326dd8a8 t1, 572388a97f30965e t1); a `respell.json` row. The feminine `دُوئي` was already right | The plain `دوق` (v3, t0); v4 `دوء` and the v3 takes of `دُوءْ` were offered and not picked | u34.l6, Ben 2026-12-20 |
| عشان شو؟, a short question still on Azure | v4 with a Latin `?`: `عشان شو?` (1ec71db17c5fad4a t1), as the flat-question row suggests | v4 `عَشان شُو؟` and v3 `عشان شو؟` were offered and not picked | u24.l2, Ben 2026-12-20 |
| فوق alone heard as سوق (a learner's report 2026-12-27) | `فُوءْ` on v4 (24d7b90f59c18817 t1) | `فوأ` (the old take), `فوءْ`, `فُوء.` on v4 and `فُوءْ` on v3 were offered and not picked | u05.l6, Ben 2026-12-27 |
| بكفّي still in the old Azure voice (a learner's report 2026-12-27) | The plain text on v4, in all 8 lines | `بِكَفِّي` on v4 and v3 | u10, Ben 2026-12-27 |

## Open

| Line | Symptom | Tried | Next |
|---|---|---|---|
| u30 `والله لازم تيجي!` | A pause after والله | | |
| u33 `بالسوق` | With `--qaf` it goes out as `بالسوأ`, heard su'a | | `بالسّوءْ`, not heard yet |
| u33 and later | Ben preferred the 2026-10-31 take over one made 2026-11-05 with identical settings (same text, v4, Hadi N, 64 kbps / 44.1 kHz) on 5 of 6 lines he had approved: a "new, odd sound" | | v4 drift or take-to-take variance; recheck in a few days with the same lines |
| u33 `ساكنة` | The best take still sounds saakine (the `ساكْنِهْ` row) | | Another spelling |
| u33 `بعد خمس دقايق` | Heard "ba'deh, khamsi" | | |
| u33 `شايفة` inside a question | Wrong | | |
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
