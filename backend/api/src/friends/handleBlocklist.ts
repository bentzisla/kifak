/*
 * Handles that nobody may take: names that pass for the app's own staff, and a short list of slurs and profanity in
 * English and Hebrew. It is small on purpose (it is a first filter, the report button does the rest, ADR 0007 §6) and it
 * is applied to the normalised handle (lower-case Latin, or Hebrew letters) AFTER sync-protocol's `validateHandle`.
 *
 * Two kinds of match, because a substring list blocks innocent names ("class" contains "ass", "assaf" is a name):
 *  - `reserved` and `exact*`: the whole handle must equal the word once digits and underscores are taken out ("admin",
 *    "admin_01" and "admin123" are all "admin"; "badminton" is not).
 *  - `contains*`: the word may sit anywhere in the handle. Only long, unambiguous words are here.
 */

/** Words that make a handle look official. Whole-handle matches. */
const RESERVED = new Set([
  "admin", "administrator", "moderator", "mod", "staff", "support", "help", "helpdesk", "team", "official", "security",
  "privacy", "abuse", "report", "system", "root", "api", "www", "app", "null", "undefined", "anonymous", "unknown",
  "deleted", "everyone", "here", "me", "you", "user", "arabicduolingo", "duolingo", "kifak",
  "אדמין", "מנהל", "מנהלת", "תמיכה", "צוות", "מערכת", "עזרה", "אנונימי", "רשמי",
]);

/** Short or ambiguous words: blocked only when they are the whole handle. */
const EXACT = new Set([
  "dick", "cock", "ass", "sex", "tits", "anal", "rape", "kike", "fag", "paki", "spic", "cum", "twat", "nazi",
  "זין", "כוס", "חרא", "תחת", "זיון",
]);

/** Long, unambiguous words: blocked anywhere in the handle. */
const CONTAINS = [
  "fuck", "shit", "cunt", "bitch", "nigger", "nigga", "faggot", "whore", "slut", "rapist", "pussy", "asshole", "porn",
  "hitler", "cocksucker",
  "זונה", "שרמוטה", "מניאק", "מזדיין", "מזדיינת", "כוסית", "כוסאמק", "בנזונה", "אמאשלך", "חארה",
];

/** Digits that stand in for letters in "l33t" spelling. */
const LEET: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t" };

/** The handle with underscores out, in the two readings of its digits: dropped ("admin123") or as letters ("adm1n"). */
function readings(handle: string): string[] {
  const noUnderscores = handle.replaceAll("_", "");
  const dropped = noUnderscores.replace(/[0-9]/g, "");
  const leet = noUnderscores.replace(/[0-9]/g, (d) => LEET[d] ?? "");
  return dropped === leet ? [dropped] : [dropped, leet];
}

/** True when `handle` (already normalised) may not be used. */
export function isBlockedHandle(handle: string): boolean {
  return readings(handle).some(
    (word) => RESERVED.has(word) || EXACT.has(word) || CONTAINS.some((bad) => word.includes(bad)),
  );
}
