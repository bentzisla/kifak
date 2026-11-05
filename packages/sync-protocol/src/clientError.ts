import { z } from "zod";
import { IsoTimestamp } from "./primitives";

/*
 * POST /v1/client-errors: a small error report the app sends to our own Worker, which only writes it to Workers Logs
 * (no database row, no third-party crash service; ADR 0001 §7, ADR 0007 §7).
 *
 * The report has NO user id, device id, email, name, handle, token or typed answer: there is no field for any of them
 * (the schema is strict, so a client cannot add one), and the free-text fields go through the scrubbers below on the
 * device before sending and again in the Worker before logging. The scrubbers live here, in one place, so the two
 * sides cannot drift apart. They are written without lookbehind, Unicode property escapes or the `s`/`u` flags (they
 * run on Hermes as well as in V8; the Hebrew and Arabic ranges are plain `\uXXXX` character classes) and are linear in
 * the input, so a hostile 2 KB string cannot burn the Worker's CPU.
 */

export const CLIENT_ERROR_PLATFORMS = ["android", "ios", "web"] as const;
export const CLIENT_ERROR_KINDS = ["render", "init", "unhandled", "promise", "sign-in"] as const;

/** Maximum lengths (UTF-16 code units, as `String.length` counts) of the free-text fields. */
export const CLIENT_ERROR_LIMITS = { appVersion: 32, name: 80, message: 300, stack: 2000, route: 120 } as const;
/** A stack keeps its first lines only. */
export const CLIENT_ERROR_MAX_STACK_LINES = 12;
/** The Worker refuses a larger request body. A maximal report is about 3 KB. */
export const MAX_CLIENT_ERROR_BODY_BYTES = 8 * 1024;

export const ClientErrorReport = z.strictObject({
  appVersion: z.string().min(1).max(CLIENT_ERROR_LIMITS.appVersion),
  platform: z.enum(CLIENT_ERROR_PLATFORMS),
  /** render: an Expo Router error boundary caught it; init: loading the saved progress failed; unhandled: a global error handler; promise: an unhandled rejection (web); sign-in: Google sign-in failed on our side (a build or server configuration problem, not the learner). */
  kind: z.enum(CLIENT_ERROR_KINDS),
  name: z.string().min(1).max(CLIENT_ERROR_LIMITS.name),
  message: z.string().max(CLIENT_ERROR_LIMITS.message),
  stack: z.string().max(CLIENT_ERROR_LIMITS.stack).optional(),
  /** The route pattern's pathname with every id-like segment replaced by `:param` (see `scrubRoute`). */
  route: z.string().max(CLIENT_ERROR_LIMITS.route).optional(),
  at: IsoTimestamp,
});
export type ClientErrorReport = z.infer<typeof ClientErrorReport>;
export type ClientErrorKind = ClientErrorReport["kind"];
export type ClientErrorPlatform = ClientErrorReport["platform"];

// ---------------------------------------------------------------------------------------------------------------
// Scrubbing
// ---------------------------------------------------------------------------------------------------------------

/** Characters of an email's local part and of a domain label: ASCII word characters plus anything non-ASCII (Hebrew, Arabic, ...). */
const LOCAL_CHAR = /[A-Za-z0-9\u0080-￿._%+-]/;
const EMAIL_AT_DOMAIN = /@[A-Za-z0-9\u0080-￿-]+(?:\.[A-Za-z0-9\u0080-￿-]+)+/g;
/** `fn@bundle.js:1:2` is a Firefox/Safari stack frame, not an address. */
const SOURCE_FILE = /\.(?:m?js|cjs|jsx?|tsx?|hbc|bundle|map)$/i;

/** Emails. Finds `@domain.tld` first and then walks left over the local part, so the cost stays linear. */
function scrubEmails(text: string): string {
  if (!text.includes("@")) return text;
  let out = "";
  let cursor = 0;
  EMAIL_AT_DOMAIN.lastIndex = 0;
  for (let m = EMAIL_AT_DOMAIN.exec(text); m !== null; m = EMAIL_AT_DOMAIN.exec(text)) {
    const at = m.index;
    let start = at;
    while (start > cursor && LOCAL_CHAR.test(text.charAt(start - 1))) start--;
    if (start === at || SOURCE_FILE.test(m[0])) continue; // no local part ("@handle.x"), or a stack frame
    out += `${text.slice(cursor, start)}[email]`;
    cursor = at + m[0].length;
  }
  return out + text.slice(cursor);
}

/**
 * `@handle`: an `@` and at least 3 word characters, ASCII or a Hebrew letter (handles can be Hebrew), then any more word
 * characters and hyphens (so `@react-navigation` is one token). The 3 are a lower bound, a shorter `@ab` is left alone.
 */
const HANDLE = /@([\w\u05D0-\u05EA]{3,}[\w\u05D0-\u05EA-]*)/g;
/** What follows `@name` in a Firefox/Safari stack frame (`render@entry.js:1:2`): a source file, not a person. */
const SOURCE_FILE_AFTER = /^(?:\.[\w-]+)*\.(?:m?js|cjs|jsx?|tsx?|hbc|bundle|map)(?!\w)/i;
/**
 * A run of Hebrew or Arabic letters: the Hebrew and Arabic blocks, Arabic Supplement, and the Hebrew and Arabic
 * presentation forms. Typed answers, names and messages of this app are in these scripts, and code is not. (The Arabic
 * block also holds the Arabic-Indic digits; runs of 6 or more are `[num]` first, shorter ones are `:text` with the rest.)
 */
const SCRIPT_RUN = /[\u0590-\u06FF\u0750-\u077F\uFB1D-\uFDFF\uFE70-\uFEFF]+/g;
/** A run of ASCII digits or Arabic-Indic digits (٠-٩, ۰-۹) of at least 6. */
const DIGIT_RUN = /[0-9٠-٩۰-۹]{6,}/g;
/** Digit groups joined by `-`, `.` or a space: a phone number written 054-123-4567 or 054 123 4567. Digits are counted over the whole match. */
const DIGIT_GROUPS = /(?<![0-9٠-٩۰-۹])[0-9٠-٩۰-۹]+(?:[-. ][0-9٠-٩۰-۹]+)+/g;
/** Groups of digits that total this many or more are a phone or ID number, however they are separated. */
const PHONE_DIGITS = 9;
const scrubDigitGroups = (s: string): string =>
  s.replace(DIGIT_GROUPS, (m) => (m.replace(/[^0-9٠-٩۰-۹]/g, "").length >= PHONE_DIGITS ? "[num]" : m));
/** Long base64 / base64url / hex runs: tokens, ids, UUIDs, hashes. */
const LONG_RUN = /[A-Za-z0-9+/=_-]{24,}/g;
const JWT = /\beyJ[\w-]*(?:\.[\w-]*){0,2}/g;
const BEARER = /\bbearer\s+\S+/gi;
/** `x?a=b`: the query string of a URL (anything after a `?` that follows a non-space character). */
const QUERY = /([^\s?])\?[^\s#"')\]>]+/g;
/** The code of an invite link (`/i/CODE`, `kifak://add/CODE`). */
const INVITE_PATH = /(\/(?:i|add)\/)[^\s/?#)"'\]]+/gi;
const HOME_UNIX = /(\/(?:Users|home)\/)[^/\s)"']+/g;
const HOME_WINDOWS = /([A-Za-z]:\\Users\\)[^\\\s)"']+/gi;

/**
 * `@dana_cohen` -> `@:handle`. An `@name` that is code stays: `@scope/package` (a module path or an import error, with or
 * without hyphens in the scope) and the file of a Firefox/Safari frame (`render@entry.js:1:2`). Emails are gone by now.
 */
function scrubHandles(text: string): string {
  if (!text.includes("@")) return text;
  return text.replace(HANDLE, (match: string, _name: string, offset: number) => {
    const after = text.slice(offset + match.length, offset + match.length + 64);
    return after.startsWith("/") || SOURCE_FILE_AFTER.test(after) ? match : "@:handle";
  });
}

/** Cuts to `max` code units without leaving half of a surrogate pair at the end. */
function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const last = cut.charCodeAt(max - 1);
  return last >= 0xd800 && last <= 0xdbff ? cut.slice(0, -1) : cut;
}

/** Before the regexes run, a huge input is cut back to a word boundary: partial tokens at the cut would not be caught. */
function bound(text: string, limit: number): string {
  if (text.length <= limit) return text;
  let end = limit;
  while (end > 0 && !/\s/.test(text.charAt(end))) end--;
  return text.slice(0, end);
}

/**
 * Removes what could identify a person from free text: emails, `@handles` (to `@:handle`), URL query strings, invite
 * codes in paths, home directory names, JWT-like tokens (`eyJ...`), bearer strings, any run of 24 or more base64/hex
 * characters (also UUIDs), any run of 6 or more digits, digit groups written with `-`, `.` or spaces that total 9 or more digits (phone numbers), and every run of Hebrew or Arabic letters (to `:text`: a name
 * or an answer typed by the learner can be anything, and code is never in these scripts). Replacements are fixed words
 * that no rule matches again, so the function is idempotent. `max` truncates the result.
 */
export function scrubText(text: string, max: number = Number.POSITIVE_INFINITY): string {
  let s = Number.isFinite(max) ? bound(text, max * 4) : text;
  s = s.replace(QUERY, "$1");
  s = s.replace(INVITE_PATH, "$1:param");
  s = s.replace(HOME_UNIX, "$1[user]").replace(HOME_WINDOWS, "$1[user]");
  s = scrubEmails(s);
  s = scrubHandles(s);
  s = s.replace(JWT, "[token]").replace(BEARER, "Bearer [token]");
  s = s.replace(LONG_RUN, "[id]");
  s = scrubDigitGroups(s);
  s = s.replace(DIGIT_RUN, "[num]");
  s = s.replace(SCRIPT_RUN, ":text");
  return Number.isFinite(max) ? truncate(s, max) : s;
}

/** Characters that render as nothing or reorder the text around them: control, zero-width and bidi format characters (ZWNJ and ZWJ, U+200C and U+200D, stay: Persian and others spell with them). */
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
/** A run of 9 or more digits: a phone or ID number. Shorter runs are numbers a lesson can show (1000000). */
const LONG_DIGIT_RUN = /[0-9٠-٩۰-۹]{9,}/g;

/**
 * Like `scrubText`, for text a learner wrote or a lesson showed (a problem report's note, prompt and answer): it keeps Hebrew
 * and Arabic letters, which are the point of that text, and keeps short numbers and query-like punctuation. It still removes emails,
 * `@handles` (to `@:handle`), invite codes in paths, JWT-like tokens, bearer strings, any run of 24 or more base64/hex
 * characters (also UUIDs), any run of 9 or more digits and digit groups joined by `-`, `.` or spaces that total 9 or more digits. Invisible control and format characters are dropped and
 * whitespace collapses to single spaces. Idempotent; `max` truncates the result.
 */
export function scrubUserText(text: string, max: number = Number.POSITIVE_INFINITY): string {
  let s = Number.isFinite(max) ? bound(text, max * 4) : text;
  s = s.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  s = s.replace(INVITE_PATH, "$1:param");
  s = scrubEmails(s);
  s = scrubHandles(s);
  s = s.replace(JWT, "[token]").replace(BEARER, "Bearer [token]");
  s = s.replace(LONG_RUN, "[id]");
  s = scrubDigitGroups(s);
  s = s.replace(LONG_DIGIT_RUN, "[num]");
  return Number.isFinite(max) ? truncate(s, max) : s;
}

/** The `:line:column` tail of a stack frame: code positions, not personal data, and what makes a stack readable. */
const FRAME_LOCATION = /((?::\d{1,9}){2}\)?)$/;
const V8_FRAME = /^\s*at\s/;
const JSC_FRAME = /@[^\s]*:\d+:\d+$/;
const MAX_LINE = 1000;

function scrubFrameLine(line: string): string {
  const cut = line.length > MAX_LINE ? line.slice(0, MAX_LINE) : line;
  const jsc = !V8_FRAME.test(cut) && JSC_FRAME.test(cut);
  const location = V8_FRAME.test(cut) || jsc ? FRAME_LOCATION.exec(cut) : null;
  if (location === null) return scrubText(cut);
  const head = cut.slice(0, location.index);
  // `render@https://x.dev/entry.js`: the `@` there separates the function from its file, it is not a handle.
  const at = jsc ? head.indexOf("@") : -1;
  const scrubbed = at === -1 ? scrubText(head) : `${scrubText(head.slice(0, at))}@${scrubText(head.slice(at + 1))}`;
  return scrubbed + location[0];
}

/** The first `CLIENT_ERROR_MAX_STACK_LINES` lines of a stack, each scrubbed (frame line:column numbers are kept), at most 2000 characters. */
export function scrubStack(stack: string): string {
  const lines: string[] = [];
  let from = 0;
  while (lines.length < CLIENT_ERROR_MAX_STACK_LINES && from <= stack.length) {
    const nl = stack.indexOf("\n", from);
    const end = nl === -1 ? stack.length : nl;
    lines.push(scrubFrameLine(stack.slice(from, end).replace(/\r$/, "")));
    if (nl === -1) break;
    from = nl + 1;
  }
  return truncate(lines.join("\n").trimEnd(), CLIENT_ERROR_LIMITS.stack);
}

/** Whether a path segment looks like an id, a code, a handle or an email rather than the name of a screen. */
function looksLikeId(segment: string): boolean {
  if (segment.startsWith(":")) return false;
  if (/[@%=+*]/.test(segment)) return true;
  if (segment.length >= 20 || /[0-9٠-٩۰-۹]{6,}/.test(segment)) return true;
  if (/^[0-9a-f]{12,}$/i.test(segment)) return true;
  if (/^[A-Z0-9]{8,}$/.test(segment)) return true; // an invite code
  return segment.length >= 8 && /^[A-Za-z0-9]+$/.test(segment) && /[A-Za-z]/.test(segment) && /[0-9]/.test(segment);
}

/**
 * The pathname of a route with ids removed: a scheme (and the host of an http URL), the query and the fragment are dropped, every segment
 * after `/i/` or `/add/` (invite links) becomes `:param`, and so does any segment that looks like an id or code.
 * `/lesson/u01.l1` is course content, not personal, and stays.
 */
export function scrubRoute(raw: string, max: number = CLIENT_ERROR_LIMITS.route): string {
  let path = raw.trim().slice(0, 500);
  // https://host/x -> /x. A deep link (kifak://add/CODE) has no host: what follows `://` is already the path.
  path = path.replace(/^https?:\/\/[^/?#]*/i, "").replace(/^[A-Za-z][A-Za-z0-9+.-]*:\/\//, "");
  path = path.split(/[?#]/, 1)[0] ?? "";
  let afterInvite = false;
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "") continue;
    const isParam = afterInvite || looksLikeId(segment);
    segments.push(isParam ? ":param" : scrubText(segment));
    if (/^(?:i|add)$/i.test(segment)) afterInvite = true;
  }
  return truncate(`/${segments.join("/")}`, max);
}

/**
 * Scrubs and truncates every free-text field of a report that already passed `ClientErrorReport`. The app calls it
 * before sending and the Worker calls it again before logging (a modified or older client is not trusted).
 */
export function scrubClientError(report: ClientErrorReport): ClientErrorReport {
  const L = CLIENT_ERROR_LIMITS;
  const stack = report.stack === undefined ? "" : scrubStack(report.stack);
  const route = report.route === undefined ? undefined : scrubRoute(report.route);
  return {
    appVersion: scrubText(report.appVersion, L.appVersion) || "unknown",
    platform: report.platform,
    kind: report.kind,
    name: scrubText(report.name, L.name) || "Error",
    message: scrubText(report.message, L.message),
    ...(stack === "" ? {} : { stack }),
    ...(route === undefined ? {} : { route }),
    at: report.at,
  };
}
