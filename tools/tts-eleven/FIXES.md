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
| A question sounds flat (no rising tone) | Send the line to `eleven_v3` with a plain `؟` (`--model eleven_v3`). 3 of 3 single questions in u04, then every u05–u08 question. Exception: for three u05 questions with وين (daf7d9bc2f7143ae, ba369ed02228226f, 6a109cadee9c0e9a) Ben picked the v4 take with `؟؟` over the v3 ones | `eleven_v4` with `؟؟` or `...؟`; three earlier v4 rounds (open item A6) | u04, Ben 2026-11-01 |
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
| Learned MSA tanwin (ghadan, marhaban) | Write the alif as ى: `غدى`, `مرحبى` | `مَرْحَبا` | u17, u22 |

## Open

| Line | Symptom | Tried | Next |
|---|---|---|---|
| u33 `كلّ` | Said wrong in v4 | | `كول`, which worked in 2 of 3 lines in u22 |
| u33 `رح أروح على السوق.` | A pause before السوق | | Probably the `إسُّوءْ` row after على; try `عَلى السّوءْ` / `عَالسّوءْ` |
| u33 | Ben: many takes have a "new, odd sound" next to the earlier ones | | Being compared against u05/u06 lines re-made with the same settings |
