/*
 * Builds a `ProblemReport` (packages/sync-protocol/src/problemReport.ts) from what the app knows (ADR 0011 §4). Pure: the
 * id, the time and the environment (app version, platform, content version) are passed in, so it runs in unit tests.
 *
 * What goes out is fixed by the schema (strict): there is no field for a device id or an email. The screenshot the learner
 * may attach (ADR 0011 §4a) is not built here: the queue keeps it beside the report and adds it when sending. The free
 * text (note, question, answer) is cut to its limit and scrubbed on the device with `scrubProblemReport` (emails, tokens
 * and long digit runs removed; the Worker scrubs again), the route with `scrubRoute` (ids become `:param`). Lesson and
 * exercise ids are forced into the plain code alphabet the schema accepts. A builder that cannot produce a report the
 * Worker would accept returns null.
 */
import {
  EXERCISE_REPORT_REASONS,
  PROBLEM_REPORT_LIMITS,
  ProblemReport,
  SCREEN_REPORT_REASONS,
  scrubProblemReport,
  scrubRoute,
  type ClientErrorPlatform,
  type ProblemReportVerdict,
} from '@app/sync-protocol';

import { clip } from './describe';

export type ExerciseReason = (typeof EXERCISE_REPORT_REASONS)[number];
export type ScreenReason = (typeof SCREEN_REPORT_REASONS)[number];

/** Where this report comes from: the build and the content the learner has. */
export type ReportEnv = {
  appVersion: string;
  platform: ClientErrorPlatform;
  contentVersion?: string;
};

/** What the lesson player knows about the exercise on screen. */
export type ExerciseFacts = {
  lessonId: string;
  /** Position-based, e.g. `u03.l2#4`; the content has no exercise ids of its own. */
  exerciseId?: string;
  exerciseKind: string;
  prompt?: string;
  answer?: string;
  verdict?: ProblemReportVerdict;
  /** A tip exercise's text, for the report sheet only (the wire carries it clipped inside `prompt`). */
  tip?: { titleHe: string; bodyHe: string };
};

type Common = { id: string; now: Date; env: ReportEnv; note?: string; route?: string };

const CODE_BAD = /[^A-Za-z0-9._:#/+=-]/g;

/** A value for a field of the code alphabet (lesson id, exercise id, kind, content version): other characters become `-`. */
export function toCode(value: string | undefined, max: number): string | undefined {
  if (value === undefined) return undefined;
  const code = value.replace(CODE_BAD, '-').slice(0, max);
  return code === '' ? undefined : code;
}

/** The reasons the sheet offers: `marked_wrong` ("my answer was right") only after a wrong or almost verdict. */
export function offeredReasons(source: 'exercise', verdict: ProblemReportVerdict | undefined): ExerciseReason[];
export function offeredReasons(source: 'screen'): ScreenReason[];
export function offeredReasons(source: 'exercise' | 'screen', verdict?: ProblemReportVerdict): string[] {
  if (source === 'screen') return [...SCREEN_REPORT_REASONS];
  return EXERCISE_REPORT_REASONS.filter((r) => r !== 'marked_wrong' || verdict === 'wrong' || verdict === 'almost');
}

function assemble(source: 'exercise' | 'screen', reason: string, c: Common, facts: ExerciseFacts | undefined): ProblemReport | null {
  const L = PROBLEM_REPORT_LIMITS;
  const note = c.note === undefined ? '' : clip(c.note.trim(), L.note);
  const prompt = facts?.prompt === undefined ? '' : clip(facts.prompt, L.prompt);
  const answer = facts?.answer === undefined ? '' : clip(facts.answer, L.answer);
  const route = c.route === undefined ? undefined : scrubRoute(c.route, L.route);
  const raw = {
    id: c.id,
    source,
    reason,
    ...(note === '' ? {} : { note }),
    at: c.now.toISOString(),
    appVersion: c.env.appVersion.slice(0, L.appVersion),
    platform: c.env.platform,
    ...(toCode(c.env.contentVersion, L.contentVersion) === undefined ? {} : { contentVersion: toCode(c.env.contentVersion, L.contentVersion) }),
    ...(route === undefined || route === '' ? {} : { route }),
    ...(facts === undefined
      ? {}
      : {
          ...(toCode(facts.lessonId, L.lessonId) === undefined ? {} : { lessonId: toCode(facts.lessonId, L.lessonId) }),
          ...(toCode(facts.exerciseId, L.exerciseId) === undefined ? {} : { exerciseId: toCode(facts.exerciseId, L.exerciseId) }),
          ...(toCode(facts.exerciseKind, L.exerciseKind) === undefined ? {} : { exerciseKind: toCode(facts.exerciseKind, L.exerciseKind) }),
          ...(prompt === '' ? {} : { prompt }),
          ...(answer === '' ? {} : { answer }),
          ...(facts.verdict === undefined ? {} : { verdict: facts.verdict }),
        }),
  };
  const parsed = ProblemReport.safeParse(raw);
  if (!parsed.success) return null;
  const scrubbed = ProblemReport.safeParse(scrubProblemReport(parsed.data));
  return scrubbed.success ? scrubbed.data : null;
}

/** A report on the exercise the learner just answered. */
export function buildExerciseReport(i: Common & { reason: ExerciseReason; facts: ExerciseFacts }): ProblemReport | null {
  if (!(EXERCISE_REPORT_REASONS as readonly string[]).includes(i.reason)) return null;
  if (i.reason === 'marked_wrong' && i.facts.verdict !== 'wrong' && i.facts.verdict !== 'almost') return null;
  return assemble('exercise', i.reason, i, i.facts);
}

/** A report on the screen the learner is on; inside a lesson `facts` adds the lesson and the exercise. */
export function buildScreenReport(i: Common & { reason: ScreenReason; facts?: ExerciseFacts }): ProblemReport | null {
  if (!(SCREEN_REPORT_REASONS as readonly string[]).includes(i.reason)) return null;
  return assemble('screen', i.reason, i, i.facts);
}

/** What the sheet was opened for. */
export type ReportTarget =
  | { source: 'exercise'; facts: ExerciseFacts; route?: string }
  /** `facts`: set inside a lesson (the exercise on screen, with its answer and verdict if it was answered). */
  | { source: 'screen'; route: string; facts?: ExerciseFacts };

/** The reasons to offer for `target`. */
export function reasonsOf(target: ReportTarget): string[] {
  return target.source === 'exercise' ? offeredReasons('exercise', target.facts.verdict) : offeredReasons('screen');
}

/** The report for what the learner picked in the sheet; null when it would not be a valid one. */
export function buildFromTarget(target: ReportTarget, input: { reason: string; note?: string; id: string; now: Date; env: ReportEnv }): ProblemReport | null {
  const common = { id: input.id, now: input.now, env: input.env, note: input.note, route: target.route };
  return target.source === 'exercise'
    ? buildExerciseReport({ ...common, reason: input.reason as ExerciseReason, facts: target.facts })
    : buildScreenReport({ ...common, reason: input.reason as ScreenReason, facts: target.facts });
}
