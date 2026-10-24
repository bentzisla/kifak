import { z } from "zod";
import { CLIENT_ERROR_PLATFORMS, scrubRoute, scrubText, scrubUserText } from "./clientError";
import { EventId, IsoTimestamp } from "./primitives";

/*
 * POST /v1/problem-reports (ADR 0011): a signed-in learner tells us about an exercise or a screen that went wrong. Unlike a
 * client error (which is anonymous and only logged), a problem report is stored in D1 with the account's id, so it can be
 * read and handled later, and is deleted with the account.
 *
 * The report has NO device id or email: there is no field for either (the schema is strict). It may carry one screenshot
 * (ADR 0011 §4a, 2026-10-24): a JPEG of the screen as it was when the learner opened the sheet, sent only when the learner
 * left "attach a screenshot" on, as base64 in `screenshot`, at most MAX_PROBLEM_REPORT_SCREENSHOT_BYTES decoded. The free
 * text (`note`, `prompt`, `answer`) may legitimately hold Hebrew and Arabic, so it goes through `scrubUserText`, which keeps
 * those scripts and removes emails, handles, tokens and long digit runs, on the device before sending and again in the
 * Worker before storing. Ids, kinds and the content version are restricted to a plain code alphabet instead of being scrubbed.
 */

export const PROBLEM_REPORT_SOURCES = ["exercise", "screen"] as const;
/** What the learner picks after a graded answer. `marked_wrong` is offered only after a wrong or "almost" verdict. */
export const EXERCISE_REPORT_REASONS = ["marked_wrong", "several_correct", "none_correct", "unclear", "audio", "other"] as const;
/** What the learner picks for a screen (four-finger pinch, Settings row, Alt+Shift+B on the web). */
export const SCREEN_REPORT_REASONS = ["display", "stuck", "text", "other"] as const;
/** How the exercise was graded when the learner reported it. */
export const PROBLEM_REPORT_VERDICTS = ["correct", "almost", "wrong"] as const;

/** Maximum lengths (UTF-16 code units, as `String.length` counts) of the text fields. */
export const PROBLEM_REPORT_LIMITS = {
  note: 300,
  prompt: 300,
  answer: 300,
  appVersion: 32,
  contentVersion: 64,
  route: 120,
  lessonId: 40,
  exerciseId: 80,
  exerciseKind: 40,
} as const;
/** A report without a screenshot is at most this large. A maximal one is about 2 KB (Hebrew is 2 bytes a letter). */
export const MAX_PROBLEM_REPORT_BODY_BYTES = 4 * 1024;
/** Reports one signed-in user may send per minute, and per rolling 24 hours (the Worker counts the stored rows). */
export const PROBLEM_REPORTS_PER_MINUTE = 5;
export const PROBLEM_REPORTS_PER_DAY = 30;

/**
 * The screenshot (ADR 0011 §4a): a JPEG, at most this many bytes once decoded. The app aims at about 250 KB (longest side
 * 1080 px, quality 0.6, smaller again when it is bigger) and leaves the screenshot out when it cannot get under this.
 */
export const MAX_PROBLEM_REPORT_SCREENSHOT_BYTES = 400 * 1024;
/** What the app aims at; anything up to MAX_PROBLEM_REPORT_SCREENSHOT_BYTES is accepted. */
export const TARGET_PROBLEM_REPORT_SCREENSHOT_BYTES = 250 * 1024;
/** The longest base64 text of a screenshot of MAX_PROBLEM_REPORT_SCREENSHOT_BYTES (4 characters per 3 bytes, padded). */
export const MAX_PROBLEM_REPORT_SCREENSHOT_BASE64 = Math.ceil(MAX_PROBLEM_REPORT_SCREENSHOT_BYTES / 3) * 4;
/** The Worker refuses a larger request body: a maximal report plus a maximal screenshot, plus room for the JSON around it. */
export const MAX_PROBLEM_REPORT_WITH_SCREENSHOT_BODY_BYTES = MAX_PROBLEM_REPORT_BODY_BYTES + MAX_PROBLEM_REPORT_SCREENSHOT_BASE64 + 64;
/**
 * Screenshots the Worker keeps per user: per rolling 24 hours, and stored in all. Past either, the report is still stored,
 * without its screenshot, and the answer says `screenshotDropped`.
 */
export const PROBLEM_REPORT_SCREENSHOTS_PER_DAY = 10;
export const PROBLEM_REPORT_SCREENSHOTS_STORED = 100;

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** Bytes of the data a base64 text (no line breaks) holds. */
export function base64ByteLength(b64: string): number {
  const padding = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
  return (b64.length / 4) * 3 - padding;
}

/** True when `b64` is well-formed base64 whose data begins with a JPEG's start-of-image marker FF D8 FF (`/9j/` in base64). */
export function isJpegBase64(b64: string): boolean {
  return b64.length >= 8 && b64.length % 4 === 0 && b64.startsWith("/9j/") && BASE64.test(b64);
}

/** A screenshot as sent: base64 (no data-URI prefix, no line breaks) of a JPEG of at most MAX_PROBLEM_REPORT_SCREENSHOT_BYTES. */
export const ProblemReportScreenshot = z
  .string()
  .max(MAX_PROBLEM_REPORT_SCREENSHOT_BASE64)
  .refine(isJpegBase64, "not a JPEG in base64")
  .refine((b64) => base64ByteLength(b64) <= MAX_PROBLEM_REPORT_SCREENSHOT_BYTES, "screenshot too large");

/** A lesson id, exercise id, exercise kind or content version: letters, digits and `. _ : # / + = -` only, so it cannot hold an email, a name or Hebrew text. */
const Code = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9._:#/+=-]+$/, "not a plain code");

export const ProblemReport = z
  .strictObject({
    /** Made by the app (UUIDv7, like a sync event id): a retry of the same report is stored once. */
    id: EventId,
    source: z.enum(PROBLEM_REPORT_SOURCES),
    /** Must belong to the list of its `source`. */
    reason: z.enum([...EXERCISE_REPORT_REASONS, ...SCREEN_REPORT_REASONS]),
    note: z.string().max(PROBLEM_REPORT_LIMITS.note).optional(),
    /** Device time. */
    at: IsoTimestamp,
    appVersion: z.string().min(1).max(PROBLEM_REPORT_LIMITS.appVersion),
    platform: z.enum(CLIENT_ERROR_PLATFORMS),
    contentVersion: Code(PROBLEM_REPORT_LIMITS.contentVersion).optional(),
    /** The route pattern's pathname with every id-like segment replaced by `:param` (see `scrubRoute`). */
    route: z.string().max(PROBLEM_REPORT_LIMITS.route).optional(),
    /** Set for an exercise report, and for a screen report made inside a lesson. */
    lessonId: Code(PROBLEM_REPORT_LIMITS.lessonId).optional(),
    exerciseId: Code(PROBLEM_REPORT_LIMITS.exerciseId).optional(),
    exerciseKind: Code(PROBLEM_REPORT_LIMITS.exerciseKind).optional(),
    /** The question as shown. */
    prompt: z.string().max(PROBLEM_REPORT_LIMITS.prompt).optional(),
    /** What the learner answered. */
    answer: z.string().max(PROBLEM_REPORT_LIMITS.answer).optional(),
    verdict: z.enum(PROBLEM_REPORT_VERDICTS).optional(),
    /** The screen when the sheet was opened, if the learner left "attach a screenshot" on (ADR 0011 §4a). */
    screenshot: ProblemReportScreenshot.optional(),
  })
  .superRefine((r, ctx) => {
    const reasons: readonly string[] = r.source === "exercise" ? EXERCISE_REPORT_REASONS : SCREEN_REPORT_REASONS;
    if (!reasons.includes(r.reason)) ctx.addIssue({ code: "custom", path: ["reason"], message: `not a ${r.source} reason` });
    if (r.source === "exercise") {
      for (const field of ["lessonId", "exerciseKind", "verdict"] as const) {
        if (r[field] === undefined) ctx.addIssue({ code: "custom", path: [field], message: "required for an exercise report" });
      }
    }
  });
export type ProblemReport = z.infer<typeof ProblemReport>;
export type ProblemReportSource = ProblemReport["source"];
export type ProblemReportReason = ProblemReport["reason"];
export type ProblemReportVerdict = NonNullable<ProblemReport["verdict"]>;

/**
 * 200 from POST /v1/problem-reports. `duplicate` is set when this id was already stored (a retry): nothing was written.
 * `screenshotDropped` is set when the report came with a screenshot and was stored without it (the user's screenshot
 * limits, or the database near its size guard); it is never set for a report sent without one, so older apps never see it.
 */
export const ProblemReportResponse = z.strictObject({
  ok: z.literal(true),
  duplicate: z.literal(true).optional(),
  screenshotDropped: z.literal(true).optional(),
});
export type ProblemReportResponse = z.infer<typeof ProblemReportResponse>;

/**
 * Scrubs and truncates the free-text fields of a report that already passed `ProblemReport`. The app calls it before
 * sending and the Worker again before storing (a modified or older client is not trusted). A note that is empty after
 * scrubbing is left out; so are the other optional fields that are absent. The screenshot is passed through as it is (the
 * schema already checked that it is a JPEG of a bounded size).
 */
export function scrubProblemReport(report: ProblemReport): ProblemReport {
  const L = PROBLEM_REPORT_LIMITS;
  const note = report.note === undefined ? "" : scrubUserText(report.note, L.note);
  const prompt = report.prompt === undefined ? "" : scrubUserText(report.prompt, L.prompt);
  const answer = report.answer === undefined ? "" : scrubUserText(report.answer, L.answer);
  const route = report.route === undefined ? undefined : scrubRoute(report.route, L.route);
  return {
    id: report.id,
    source: report.source,
    reason: report.reason,
    ...(note === "" ? {} : { note }),
    at: report.at,
    appVersion: scrubText(report.appVersion, L.appVersion) || "unknown",
    platform: report.platform,
    ...(report.contentVersion === undefined ? {} : { contentVersion: report.contentVersion }),
    ...(route === undefined ? {} : { route }),
    ...(report.lessonId === undefined ? {} : { lessonId: report.lessonId }),
    ...(report.exerciseId === undefined ? {} : { exerciseId: report.exerciseId }),
    ...(report.exerciseKind === undefined ? {} : { exerciseKind: report.exerciseKind }),
    ...(prompt === "" ? {} : { prompt }),
    ...(answer === "" ? {} : { answer }),
    ...(report.verdict === undefined ? {} : { verdict: report.verdict }),
    ...(report.screenshot === undefined ? {} : { screenshot: report.screenshot }),
  };
}
