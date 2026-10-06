/**
 * What is stripped from every name or note: control characters (category Cc) and format characters (category Cf: zero-width
 * spaces and joiners, the left-to-right and right-to-left marks, the bidi embedding/override/isolate characters, the soft
 * hyphen, the word joiner, the BOM, the Arabic letter mark ...). Those render as nothing or reorder the text around them,
 * so they let a name look empty, look like someone else's, or flip the line it sits in. U+200C (zero-width non-joiner) and
 * U+200D (zero-width joiner) are kept: Persian and several other scripts need them to spell a word.
 *
 * `\p{...}` needs the `u` flag, which is fine here: this file runs only in the Worker (V8), never in the app (Hermes).
 */
const UNSAFE = /\p{Cc}|(?![\u200C\u200D])\p{Cf}/gu;

/** A letter or a decimal digit in any script. */
const LETTER_OR_DIGIT = /[\p{L}\p{Nd}]/u;

/** Longest display name, in UTF-16 code units (what the Zod schema's `max(40)` counts). */
export const MAX_DISPLAY_NAME = 40;

/** Trimmed, with control and format characters removed and whitespace runs collapsed. */
export function cleanText(s: string): string {
  return s.replace(UNSAFE, "").replace(/\s+/g, " ").trim();
}

/** Whether a (cleaned) name has at least one letter or digit: a name of only emoji, punctuation or marks shows as nothing to read. */
export const hasLetterOrDigit = (s: string): boolean => LETTER_OR_DIGIT.test(s);

/** At most `max` UTF-16 code units without cutting a surrogate pair in half. */
export function truncate(s: string, max: number): string {
  let out = "";
  for (const ch of s) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out;
}

/**
 * The name of a new account, from what Google sends: the `given_name` claim (a first name is all a friend needs to see),
 * else the `name` claim, else an empty name. NOT the part of the email before the `@`: that is often a full name, a phone
 * number or a work address. A claim only counts when it still has a letter or digit after cleaning. The app shows its own
 * word for a learner whose name is empty (`displayName?.trim() || learnerWord(gender)`).
 */
export function initialDisplayName(givenName: unknown, name: unknown): string {
  for (const claim of [givenName, name]) {
    if (typeof claim !== "string") continue;
    const cleaned = truncate(cleanText(claim), MAX_DISPLAY_NAME).trim();
    if (hasLetterOrDigit(cleaned)) return cleaned;
  }
  return "";
}

/** An avatar URL we are willing to hand to other users' clients: https only, bounded, no credentials. */
export function safeAvatarUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}
