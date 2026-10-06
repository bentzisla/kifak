import type { AcceptInviteResponse, CreateInviteResponse, InviteInfoResponse } from "@app/sync-protocol";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { db } from "../db/client";
import { inviteCodes, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { followUser } from "../friends/follow";
import { followRefused, notFound, overBudget } from "../friends/http";
import { newInviteCode, parseInviteCode } from "../friends/inviteCode";
import { notBlockedWith, relationJoins, relationOf } from "../friends/relations";
import type { RateLimiter } from "../lib/rateLimit";

/** Looking up or accepting codes, per signed-in user per minute: a code is not guessable, and this keeps a script from trying. */
const LOOKUPS_PER_MINUTE = 30;
/** Tries to find a free code before giving up (a clash is a 1-in-10^14 event, so this is never reached in practice). */
const CODE_ATTEMPTS = 5;

/** The origin invite links are built on: the configured public origin, else the origin this request came to. */
function publicOrigin(c: Context<AppEnv>): string {
  try {
    const configured = new URL(c.env.APP_ORIGIN);
    if (configured.protocol === "https:" || configured.protocol === "http:") return configured.origin;
  } catch {
    // Not configured (empty) or not a URL: fall back to the request's own origin.
  }
  return new URL(c.req.url).origin;
}

/** /v1/invites: the caller's permanent invite code, and what a code leads to. Everything here needs a token. */
export function inviteRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  // Creates the caller's code the first time and returns the same one afterwards.
  r.post("/", async (c) => {
    const me = c.get("userId");
    const d = db(c.env);
    const findOwn = async () => (await d.select({ code: inviteCodes.code }).from(inviteCodes).where(eq(inviteCodes.userId, me)).limit(1))[0]?.code;

    let code = await findOwn();
    for (let attempt = 0; code === undefined && attempt < CODE_ATTEMPTS; attempt++) {
      // `ON CONFLICT DO NOTHING` covers both a code that is taken and a second request of this user racing this one;
      // when nothing was inserted, the code is either ours (the race) or someone else's (try another).
      const [inserted] = await d
        .insert(inviteCodes)
        .values({ code: newInviteCode(), userId: me, createdAt: deps.now().toISOString() })
        .onConflictDoNothing()
        .returning({ code: inviteCodes.code });
      code = inserted?.code ?? (await findOwn());
    }
    if (code === undefined) throw new Error("no free invite code");
    return c.json<CreateInviteResponse>({ code, url: `${publicOrigin(c)}/i/${code}` });
  });

  // Drops the caller's code (F10): the old link stops working at once (the landing page and /accept answer as for an unknown
  // code), and the next POST mints a new one. Follows already made through the old code stay. 204 whether or not there
  // was a code, so it is safe to repeat.
  r.delete("/", async (c) => {
    await db(c.env).delete(inviteCodes).where(eq(inviteCodes.userId, c.get("userId")));
    return c.body(null, 204);
  });

  // What the code leads to, for the landing screen. Unknown codes and inviters in a block with the caller are the same 404.
  r.get("/:code", async (c) => {
    const code = parseInviteCode(c.req.param("code"));
    if (code === null) return notFound(c);
    const me = c.get("userId");
    const limited = overBudget(c, limiter, `invite:${me}`, LOOKUPS_PER_MINUTE, 60_000, deps.now().getTime());
    if (limited) return limited;

    const rel = relationJoins(me);
    const [row] = await db(c.env)
      .select({ id: users.id, displayName: users.displayName, handle: users.handle, ...rel.columns })
      .from(inviteCodes)
      .innerJoin(users, eq(users.id, inviteCodes.userId))
      .leftJoin(rel.mine, rel.mineOn(users.id))
      .leftJoin(rel.theirs, rel.theirsOn(users.id))
      .where(and(eq(inviteCodes.code, code), notBlockedWith(me, users.id)))
      .limit(1);
    if (!row) return notFound(c);
    return c.json<InviteInfoResponse>({
      inviter: { id: row.id, displayName: row.displayName, handle: row.handle },
      relation: row.id === me ? "self" : relationOf(row.mine, row.theirs),
    });
  });

  // Follow the inviter, under the same rules as POST /v1/follows/:id except that a private inviter does NOT make it a request:
  // the inviter handed out their own link, which is the approval (new accounts are private by default, so without this
  // nobody could connect through a link without a second step). A block either way is the same 404 as an unknown code,
  // and it comes before the caller's own `handle_required`.
  r.post("/:code/accept", async (c) => {
    const code = parseInviteCode(c.req.param("code"));
    if (code === null) return notFound(c);
    const me = c.get("userId");
    const limited = overBudget(c, limiter, `invite:${me}`, LOOKUPS_PER_MINUTE, 60_000, deps.now().getTime());
    if (limited) return limited;

    const d = db(c.env);
    const [invite] = await d.select({ userId: inviteCodes.userId }).from(inviteCodes).where(eq(inviteCodes.code, code)).limit(1);
    if (!invite) return notFound(c);
    if (invite.userId === me) return apiError(c, 400, "self_invite", "This is your own invite.");

    const result = await followUser(d, me, invite.userId, deps.now().toISOString(), true);
    return result.ok
      ? c.json<AcceptInviteResponse>({ userId: invite.userId, relation: result.relation })
      : followRefused(c, result.error, "self_invite");
  });

  return r;
}
