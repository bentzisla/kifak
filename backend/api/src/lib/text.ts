/** Control characters and the bidi override/isolate characters that can make a name render as something else. */
const UNSAFE = /[\p{Cc}\u202A-\u202E\u2066-\u2069]/gu;

/** Longest display name, in UTF-16 code units (what the Zod schema's `max(40)` counts). */
export const MAX_DISPLAY_NAME = 40;

/** Trimmed, with control and bidi-override characters removed and whitespace runs collapsed. */
export function cleanText(s: string): string {
  return s.replace(UNSAFE, "").replace(/\s+/g, " ").trim();
}

/** At most `max` UTF-16 code units without cutting a surrogate pair in half. */
export function truncate(s: string, max: number): string {
  let out = "";
  for (const ch of s) {
    if (out.length + ch.length > max) break;
    out += ch;
  }
  return out;
}

/** A name for a new account: the Google `name` claim, else the part of the email before the `@`, else a fixed word. */
export function initialDisplayName(name: unknown, email: string): string {
  const fromName = typeof name === "string" ? truncate(cleanText(name), MAX_DISPLAY_NAME).trim() : "";
  if (fromName) return fromName;
  const local = truncate(cleanText(email.split("@")[0] ?? ""), MAX_DISPLAY_NAME).trim();
  return local || "לומד/ת";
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
