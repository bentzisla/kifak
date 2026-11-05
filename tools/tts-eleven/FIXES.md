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
| A question sounds flat (no rising tone) | Send the line to `eleven_v3` with a plain `؟` (`--model eleven_v3`). 3 of 3 single questions in u04, then every u05–u08 question | `eleven_v4` with `؟؟` or `...؟`; three earlier v4 rounds (open item A6) | u04, Ben 2026-11-01 |
| Stress on the wrong syllable of a final long vowel (العفو said ʕAfu, مسا said MAsa) | End the word with a glottal stop and sukun: `العَفُوءْ`, `مَسَاءْ`. Works best when the word ends the phrase (`العَفُوءْ!` then the rest) | `العَفُو`, `العْفُو`, `العَفْو`, `العَفُوّ`, `العَفُووْ`, `مَسَاا` | PR 236, Ben 2026-11-05 |
| An extra vowel after a final consonant (kuntu, baʕda, andaka, il-bētu) | A sukun on the last letter: `كُنتْ`, `بَعْدْ`, `عِنْدَكْ`, `البيتْ` | The plain or fully vowelled word | u22, u11 catch-up, u04 |
| A final ة read -a where the course says -e | `--imala`: `ِهْ` (kasra, ه, sukun). Without the sukun v4 adds -hu or -i inside a sentence | `ِه` alone; `ِة` | u21 (README) |
| A pause before a word that ends in shadda + ة (فكّة) | No sukun: `فَكِّه` | `فَكِّهْ` (the --imala form) | u04, Ben 2026-11-01 |
| ق said q or g | `--qaf` writes أ where the heTranslit has no ק; a row in `respell.json` where أ is misread (`وَءْت`, `أَرِيب`, `إسُّوءْ`) | `أ` before a long vowel at the end (`السوأ`, `فوأ`): read -ʔa | README, u10/u05 catch-up |
| ث said th | `--tha` writes ت | | u06 catch-up |
| -ik (2nd person f.) read -aki | Kasra on the letter before ك, none on ك (`معِك`) | `كِ` | README, u28 |
| A symbol read as a word (`←`, `+`) | `←` is sent as a comma; for `ال + اسم` Ben kept a take of `إلْ، اسم` though it is unclear | | README, u05 2026-11-05 |
| Learned MSA tanwin (ghadan, marhaban) | Write the alif as ى: `غدى`, `مرحبى` | `مَرْحَبا` | u17, u22 |

## Open

| Line | Symptom | Tried | Next |
|---|---|---|---|
| u05 `العفو يا كريم!` (`31a3be40b5df4204`) | Stress on the ع | `العَفُوءْ يا كريم!` (first take), `العَفُوو`, `اِلْعَفُوْ`, `إلْعَفُو!`, v3 `العفُو` (2026-11-05) | `العَفُوءْ! يا كريم!` and `العَفُوءْ، يا كريم!`: the row worked when the word ended the phrase |
| u05 `البيت قريب من السوق` (`562d4c4c0f3e769d`) | البيت said il-bētu in every take | `البيت`, `إلْبيت`, `اِلْبيت` | `البيتْ` (sukun, as in the u21 fix) |
| u33 `كلّ` | Said wrong in v4 | | `كول`, which worked in 2 of 3 lines in u22 |
| u33 `رح أروح على السوق.` | A pause before السوق | | Probably the `إسُّوءْ` row after على; try `عَلى السّوءْ` / `عَالسّوءْ` |
| u33 | Ben: many takes have a "new, odd sound" next to the earlier ones | | Being compared against u05/u06 lines re-made with the same settings |
