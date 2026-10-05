import { UpdateMeRequest, type MeResponse } from "@app/sync-protocol";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { toMeUser } from "../auth/view";
import { db } from "../db/client";
import { users } from "../db/schema";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readValidated, SMALL_BODY_BYTES } from "../lib/body";
import { cleanText } from "../lib/text";

/** /v1/me. Every handler acts on `c.get("userId")` (from the token); no id is read from the path or the body. */
export function meRoutes() {
  const r = new Hono<AppEnv>();

  // The token's user can be gone if the account was deleted a moment ago from another device.
  const gone = (c: Context<AppEnv>) => apiError(c, 401, "unauthorized", "Sign in again.");

  r.get("/", async (c) => {
    const [user] = await db(c.env).select().from(users).where(eq(users.id, c.get("userId"))).limit(1);
    if (!user) return gone(c);
    return c.json<MeResponse>({ user: toMeUser(user) });
  });

  r.patch("/", async (c) => {
    const body = await readValidated(c, UpdateMeRequest, SMALL_BODY_BYTES);
    const d = db(c.env);
    const userId = c.get("userId");

    let displayName: string | undefined;
    if (body.displayName !== undefined) {
      displayName = cleanText(body.displayName); // control and bidi-override characters are dropped, not stored
      if (!displayName) return apiError(c, 400, "bad_request", "Malformed request.");
    }

    // Only the whitelisted field is ever written, and marking it custom keeps it across later Google sign-ins.
    const [user] =
      displayName === undefined
        ? await d.select().from(users).where(eq(users.id, userId)).limit(1)
        : await d.update(users).set({ displayName, displayNameCustom: true }).where(eq(users.id, userId)).returning();
    if (!user) return gone(c);
    return c.json<MeResponse>({ user: toMeUser(user) });
  });

  // Hard delete. The foreign keys cascade to events, auth sessions, prefs and stats, so no row of the user is left,
  // and the access token stops working at once because its session row is gone. No response body.
  r.delete("/", async (c) => {
    await db(c.env).delete(users).where(eq(users.id, c.get("userId")));
    return c.body(null, 204);
  });

  return r;
}
