import { describe, expect, it } from "vitest";
import {
  EXERCISE_REPORT_REASONS,
  MAX_PROBLEM_REPORT_BODY_BYTES,
  PROBLEM_REPORT_LIMITS,
  PROBLEM_REPORT_SOURCES,
  PROBLEM_REPORT_VERDICTS,
  PROBLEM_REPORTS_PER_DAY,
  PROBLEM_REPORTS_PER_MINUTE,
  ProblemReport,
  ProblemReportResponse,
  SCREEN_REPORT_REASONS,
  scrubProblemReport,
  scrubUserText,
} from "./index";
import { AT, ID_A } from "./fixtures";

const screen = { id: ID_A, source: "screen", reason: "display", at: AT, appVersion: "1.6.0", platform: "android" } as const;
const exercise = {
  ...screen,
  source: "exercise",
  reason: "marked_wrong",
  lessonId: "u01.l1",
  exerciseId: "u01.l1.e03",
  exerciseKind: "typeAnswer",
  verdict: "wrong",
} as const;
const ok = (v: unknown) => ProblemReport.safeParse(v).success;

describe("ProblemReport", () => {
  it("exports the agreed constants", () => {
    expect(PROBLEM_REPORT_SOURCES).toEqual(["exercise", "screen"]);
    expect(EXERCISE_REPORT_REASONS).toEqual(["marked_wrong", "several_correct", "none_correct", "unclear", "audio", "other"]);
    expect(SCREEN_REPORT_REASONS).toEqual(["display", "stuck", "text", "other"]);
    expect(PROBLEM_REPORT_VERDICTS).toEqual(["correct", "almost", "wrong"]);
    expect(PROBLEM_REPORT_LIMITS).toEqual({
      note: 300,
      prompt: 300,
      answer: 300,
      appVersion: 32,
      contentVersion: 64,
      route: 120,
      lessonId: 40,
      exerciseId: 80,
      exerciseKind: 40,
    });
    expect(MAX_PROBLEM_REPORT_BODY_BYTES).toBe(4096);
    expect(PROBLEM_REPORTS_PER_MINUTE).toBe(5);
    expect(PROBLEM_REPORTS_PER_DAY).toBe(30);
  });

  it("accepts the smallest screen report and a full exercise report", () => {
    expect(ok(screen)).toBe(true);
    expect(
      ok({
        ...exercise,
        note: "התשובה שלי נכונה",
        contentVersion: "2026-10-10.1",
        route: "/lesson/u01.l1",
        prompt: "איך אומרים שלום?",
        answer: "مرحبا",
      }),
    ).toBe(true);
    expect(ok({ ...screen, lessonId: "u01.l1", exerciseId: "u01.l1.e03", exerciseKind: "tapPairs", route: "/lesson/u01.l1" })).toBe(true);
  });

  it("takes the reason from the list of its source", () => {
    for (const reason of EXERCISE_REPORT_REASONS) expect(ok({ ...exercise, reason }), `exercise ${reason}`).toBe(true);
    for (const reason of SCREEN_REPORT_REASONS) expect(ok({ ...screen, reason }), `screen ${reason}`).toBe(true);
    expect(ok({ ...screen, reason: "marked_wrong" })).toBe(false);
    expect(ok({ ...exercise, reason: "display" })).toBe(false);
    expect(ok({ ...exercise, reason: "nope" })).toBe(false);
    expect(ok({ ...screen, source: "other" })).toBe(false);
  });

  it("needs lessonId, exerciseKind and verdict for an exercise report", () => {
    for (const field of ["lessonId", "exerciseKind", "verdict"] as const) {
      const { [field]: _gone, ...rest } = exercise;
      expect(ok(rest), field).toBe(false);
    }
    const { exerciseId: _e, ...noExerciseId } = exercise;
    expect(ok(noExerciseId)).toBe(true);
    for (const verdict of PROBLEM_REPORT_VERDICTS) expect(ok({ ...exercise, verdict })).toBe(true);
    expect(ok({ ...exercise, verdict: "maybe" })).toBe(false);
  });

  it("enforces the length limits exactly", () => {
    const L = PROBLEM_REPORT_LIMITS;
    const full = { ...exercise, note: "n", prompt: "p", answer: "a", contentVersion: "c", route: "/r" };
    for (const field of ["note", "prompt", "answer", "appVersion", "contentVersion", "route", "lessonId", "exerciseId", "exerciseKind"] as const) {
      const text = field === "route" ? "/" + "a".repeat(L[field] - 1) : "a".repeat(L[field]);
      expect(ok({ ...full, [field]: text }), `${field} at the limit`).toBe(true);
      expect(ok({ ...full, [field]: text + "a" }), `${field} over the limit`).toBe(false);
    }
    expect(ok({ ...screen, appVersion: "" })).toBe(false);
  });

  it("restricts ids, kinds and versions to a plain code alphabet", () => {
    for (const bad of ["u01 l1", "דנה", "a@b.co", "a\nb", ""]) {
      expect(ok({ ...exercise, lessonId: bad }), `lessonId ${JSON.stringify(bad)}`).toBe(false);
      expect(ok({ ...exercise, exerciseKind: bad }), `exerciseKind ${JSON.stringify(bad)}`).toBe(false);
    }
    expect(ok({ ...exercise, contentVersion: "sha256-ab12+/=" })).toBe(true);
    expect(ok({ ...exercise, contentVersion: "has space" })).toBe(false);
  });

  it("needs a client id of the same kind sync events use", () => {
    expect(ok({ ...screen, id: "abc" })).toBe(false);
    expect(ok({ ...screen, id: ID_A.toUpperCase() })).toBe(false);
    const { id: _id, ...noId } = screen;
    expect(ok(noId)).toBe(false);
  });

  it("is strict: no user id, device id, email or screenshot can ride along", () => {
    for (const extra of [{ userId: "u" }, { deviceId: "d" }, { email: "a@b.co" }, { screenshot: "data:" }]) {
      expect(ok({ ...screen, ...extra }), Object.keys(extra)[0]).toBe(false);
    }
  });

  it("needs a UTC timestamp, a known platform and the required fields", () => {
    expect(ok({ ...screen, at: "yesterday" })).toBe(false);
    expect(ok({ ...screen, platform: "windows" })).toBe(false);
    for (const platform of ["android", "ios", "web"]) expect(ok({ ...screen, platform })).toBe(true);
    for (const field of ["source", "reason", "at", "appVersion", "platform"] as const) {
      const { [field]: _gone, ...rest } = screen;
      expect(ok(rest), field).toBe(false);
    }
  });

  it("fits a maximal report in the body limit", () => {
    const L = PROBLEM_REPORT_LIMITS;
    const biggest = {
      ...exercise,
      note: "ש".repeat(L.note),
      prompt: "ש".repeat(L.prompt),
      answer: "ש".repeat(L.answer),
      appVersion: "a".repeat(L.appVersion),
      contentVersion: "c".repeat(L.contentVersion),
      route: "/" + "r".repeat(L.route - 1),
      lessonId: "l".repeat(L.lessonId),
      exerciseId: "e".repeat(L.exerciseId),
      exerciseKind: "k".repeat(L.exerciseKind),
    };
    expect(ok(biggest)).toBe(true);
    const bytes = encodeURIComponent(JSON.stringify(biggest)).replace(/%[0-9A-F]{2}/g, "x").length; // UTF-8 length
    expect(bytes).toBeLessThan(MAX_PROBLEM_REPORT_BODY_BYTES);
  });
});

describe("ProblemReportResponse", () => {
  it("is {ok: true} with an optional duplicate flag", () => {
    expect(ProblemReportResponse.safeParse({ ok: true }).success).toBe(true);
    expect(ProblemReportResponse.safeParse({ ok: true, duplicate: true }).success).toBe(true);
    expect(ProblemReportResponse.safeParse({ ok: false }).success).toBe(false);
    expect(ProblemReportResponse.safeParse({ ok: true, duplicate: false }).success).toBe(false);
  });
});

describe("scrubUserText", () => {
  it("keeps Hebrew and Arabic and the usual punctuation", () => {
    expect(scrubUserText("איך אומרים «שלום»? مرحبا, 3 + 4 = 7")).toBe("איך אומרים «שלום»? مرحبا, 3 + 4 = 7");
  });

  it("removes emails, handles, tokens, bearer strings and long runs", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.c2ln";
    expect(scrubUserText(`כתבו לי ל dana@example.com ${jwt} Bearer abc.def @dana_cohen`)).toBe("כתבו לי ל [email] [token] Bearer [token] @:handle");
    expect(scrubUserText("id 0198f0a2-1b3c-7def-8123-456789abcdef")).toBe("id [id]");
    expect(scrubUserText("טלפון 0501234567890")).toBe("טלפון [num]");
  });

  it("leaves numbers a lesson can show alone", () => {
    expect(scrubUserText("1000000 and 250000")).toBe("1000000 and 250000");
    expect(scrubUserText("2026-10-15 and 1.000.000 and 3 + 4 = 7")).toBe("2026-10-15 and 1.000.000 and 3 + 4 = 7");
  });

  it("removes phone numbers written with dashes, dots or spaces (9 or more digits in all)", () => {
    expect(scrubUserText("התקשרו 054-123-4567 עכשיו")).toBe("התקשרו [num] עכשיו");
    expect(scrubUserText("call 054 123 4567.")).toBe("call [num].");
    expect(scrubUserText("tel 03.123.45.67 or +972 54-123-4567")).toBe("tel [num] or +[num]");
    expect(scrubUserText("٠٥٤-١٢٣-٤٥٦٧")).toBe("[num]");
    expect(scrubUserText("08-1234567 and 054-12345")).toBe("[num] and 054-12345"); // 9 digits vs 8
    const once = scrubUserText("054-123-4567 / 02-123-4567");
    expect(scrubUserText(once)).toBe(once);
  });

  it("is idempotent and truncates to max without cutting a surrogate pair", () => {
    const once = scrubUserText("mail a@b.co or @dana_cohen 0501234567890");
    expect(scrubUserText(once)).toBe(once);
    expect(scrubUserText("ab😀cd", 3)).toBe("ab");
    expect(scrubUserText("abcdef", 4)).toBe("abcd");
  });
});

describe("scrubProblemReport", () => {
  const dirty = {
    ...exercise,
    note: "write to dana@example.com  please",
    prompt: "איך אומרים שלום? @dana_cohen",
    answer: "مرحبا 0501234567890",
    route: "/add/ABCDEFGHJK?x=1",
    appVersion: "dana@example.com",
  } as const;

  it("scrubs every free-text field, keeps the rest and stays a valid report", () => {
    const out = scrubProblemReport(dirty);
    expect(out).toEqual({
      ...exercise,
      note: "write to [email] please",
      prompt: "איך אומרים שלום? @:handle",
      answer: "مرحبا [num]",
      route: "/add/:param",
      appVersion: "[email]",
    });
    expect(ProblemReport.safeParse(out).success).toBe(true);
  });

  it("drops a note that is empty after scrubbing, and omits absent optional fields", () => {
    const out = scrubProblemReport({ ...screen, note: "  ​ " });
    expect("note" in out).toBe(false);
    expect("route" in out).toBe(false);
    expect(scrubProblemReport(screen)).toEqual(screen);
  });

  it("stays within the limits after a short email grows to [email]", () => {
    const tight = scrubProblemReport({ ...exercise, note: "a@b.co ".repeat(60).slice(0, 300) });
    expect(ProblemReport.safeParse(tight).success).toBe(true);
  });
});
