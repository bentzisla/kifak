import { createApp } from "./app";
import { sweepAuthSessions } from "./auth/sweep";
import type { Env } from "./env";
import { sweepNudges } from "./friends/sweepNudges";
import { sweepFollowRequests } from "./friends/sweepRequests";
import { sweepProblemReports } from "./problemReports/sweep";
import { sweepUsage } from "./usage/sweep";

const app = createApp();

export default {
  fetch: app.fetch,

  /**
   * The daily Cron Trigger (`triggers.crons` in wrangler.jsonc): deletes the auth sessions that expired or were revoked
   * long ago, for every user (F16). The time is the one the trigger was scheduled for, so a late run still uses its own
   * cut-offs. The same run deletes the nudges older than NUDGE_RETENTION_DAYS (ADR 0010), the follow requests unanswered for 60 days and the problem reports handled more
   * than 180 days ago or created more than 365 days ago (ADR 0011), and folds the anonymous usage days older than 180 days into monthly totals before deleting them (ADR 0029 §3). A failure is not caught: the invocation is then recorded as failed in the dashboard, and the next day's run
   * does the same work again. The one log line holds a count, nothing personal.
   */
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      sweepAuthSessions(env, new Date(controller.scheduledTime)).then((deleted) => {
        console.log(JSON.stringify({ type: "session_sweep", deleted }));
      }),
    );
    ctx.waitUntil(
      sweepNudges(env, new Date(controller.scheduledTime)).then((deleted) => {
        console.log(JSON.stringify({ type: "nudge_sweep", deleted }));
      }),
    );
    ctx.waitUntil(
      sweepFollowRequests(env, new Date(controller.scheduledTime)).then((deleted) => {
        console.log(JSON.stringify({ type: "follow_request_sweep", deleted }));
      }),
    );
    ctx.waitUntil(
      sweepProblemReports(env, new Date(controller.scheduledTime)).then((deleted) => {
        console.log(JSON.stringify({ type: "problem_report_sweep", deleted }));
      }),
    );
    ctx.waitUntil(
      sweepUsage(env, new Date(controller.scheduledTime)).then((deleted) => {
        console.log(JSON.stringify({ type: "usage_sweep", deleted }));
      }),
    );
  },
} satisfies ExportedHandler<Env>;
