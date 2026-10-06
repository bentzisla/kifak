import { createApp } from "./app";
import { sweepAuthSessions } from "./auth/sweep";
import type { Env } from "./env";

const app = createApp();

export default {
  fetch: app.fetch,

  /**
   * The daily Cron Trigger (`triggers.crons` in wrangler.jsonc): deletes the auth sessions that expired or were revoked
   * long ago, for every user (F16). The time is the one the trigger was scheduled for, so a late run still uses its own
   * cut-offs. A failure is not caught: the invocation is then recorded as failed in the dashboard, and the next day's run
   * does the same work again. The one log line holds a count, nothing personal.
   */
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      sweepAuthSessions(env, new Date(controller.scheduledTime)).then((deleted) => {
        console.log(JSON.stringify({ type: "session_sweep", deleted }));
      }),
    );
  },
} satisfies ExportedHandler<Env>;
