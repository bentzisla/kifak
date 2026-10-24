"""Expected sounds of a line, read from its Hebrew transliteration (docs/04 §4).

The output is a list of words, each a list of coarse phoneme classes:
consonants  b t d ʒ ħ x s z ʃ ʕ ɣ f q k g l m n h w j r p
vowels      a i u e o
Emphatics fold into their plain letter (ט t, צ s, צ' d, ט' z) and length and
gemination are dropped: the recognizer's classes are this coarse too.
ʔ is never expected (the voice softens or drops it, and the recognizer folds
it into silence); a q or g heard in its place still costs the line, because
nothing in the expected sounds absorbs it.
"""
import re

SHEVA, HIRIQ, TSERE, SEGOL, PATACH, KAMATZ, HOLAM, KUBUTZ = (
    "ְ", "ִ", "ֵ", "ֶ", "ַ", "ָ", "ֹ", "ֻ")
DAGESH, SHIN_DOT, MAQAF = "ּ", "ׁ", "־"
VOWEL_MARKS = {HIRIQ: "i", TSERE: "e", SEGOL: "e", PATACH: "a", KAMATZ: "a", HOLAM: "o", KUBUTZ: "u"}

PLAIN = {"ב": "b", "ג": "g", "ד": "d", "ה": "h", "ז": "z", "ח": "ħ", "ט": "t", "כ": "k", "ך": "k",
         "ל": "l", "מ": "m", "ם": "m", "נ": "n", "ן": "n", "ס": "s", "ע": "ʕ", "פ": "f", "ף": "f",
         "צ": "s", "ץ": "s", "ק": "q", "ר": "r", "ש": "ʃ", "ת": "t"}
GERESH = {"ג": "ʒ", "ח": "x", "ע": "ɣ", "צ": "d", "ץ": "d", "ט": "z", "ת": "t", "ד": "d", "ז": "ʒ"}

VOWELS = set("aiueo")


def letters(word: str):
    """Splits a word into (letter, marks, geresh) units."""
    units = []
    for ch in word:
        if "א" <= ch <= "ת":
            units.append([ch, "", False])
        elif ch == "'" and units:
            units[-1][2] = True
        elif units and "֐" <= ch <= "׏":
            units[-1][1] += ch
    return units


def word_sounds(word: str) -> list[str]:
    units = letters(word)
    out: list[str] = []
    for i, (ch, marks, geresh) in enumerate(units):
        vowel = next((VOWEL_MARKS[m] for m in marks if m in VOWEL_MARKS), None)
        has_dagesh = DAGESH in marks
        prev_vowel = out[-1] if out and out[-1] in VOWELS else None
        last = i == len(units) - 1
        if ch == "א":
            if vowel is None and SHEVA not in marks and prev_vowel and i > 0 and units[i - 1][0] != "א":
                continue  # ַא: a long a
            if vowel:
                out.append(vowel)
            continue
        if ch == "ו":
            if HOLAM in marks and vowel == "o" and len([m for m in marks if m in VOWEL_MARKS]) == 1 and not has_dagesh:
                out.append("o")
            elif has_dagesh and vowel is None:
                out.append("u")
            else:
                out.append("w")
                if vowel:
                    out.append(vowel)
            continue
        if ch == "י":
            consonant = vowel is not None or SHEVA in marks or i == 0 or prev_vowel is None
            if not consonant and prev_vowel in ("i", "e"):
                continue  # ִי / ֵי: a long vowel
            out.append("j")
            if vowel:
                out.append(vowel)
            continue
        if ch == "ה" and last and not has_dagesh and vowel is None and prev_vowel:
            continue  # final ַה / ֶה: the vowel is already there
        if ch == "פ" and has_dagesh:
            sound = "p"
        elif geresh and ch in GERESH:
            sound = GERESH[ch]
        else:
            sound = PLAIN[ch]
        out.append(sound)
        if vowel:
            out.append(vowel)
    return out


def expected(he_translit: str) -> list[list[str]]:
    text = he_translit.replace(MAQAF, " ")
    words = [w for w in re.split(r"[\s·,.!?:;/_\"]+", text) if w]
    return [s for s in (word_sounds(w) for w in words) if s]


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    for line in sys.argv[1:]:
        print(line, "->", " ".join("".join(w) for w in expected(line)))
