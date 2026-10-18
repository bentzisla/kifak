import { UpdateMeRequest, validateHandle, type HandleProblem, type MeResponse } from "@app/sync-protocol";
import { eq, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { toMeUser } from "../auth/view";
import { db } from "../db/client";
import { deletedRefreshTokens, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { isBlockedHandle } from "../friends/handleBlocklist";
import { apiError } from "../http";
import { readValidated, SMALL_BODY_BYTES } from "../lib/body";
import { cleanText, hasLetterOrDigit } from "../lib/text";

const HANDLE_MESSAGES: Record<HandleProblem, string> = {
  short: "A handle needs at least 3 characters.",
  long: "A handle has at most 20 characters.",
  chars: "Use Latin letters, digits and underscores starting with a letter, or Hebrew letters only.",
  mixed: "Do not mix Hebrew and Latin letters in a handle.",
};

/** A SQLite UNIQUE violation, possibly wrapped by Drizzle (the SQLite message is on the innermost cause). */
function isUniqueViolation(err: unknown): boolean {
  for (let e = err, depth = 0; e instanceof Error && depth < 4; e = e.cause, depth++) {
    if (/UNIQUE constraint failed/i.test(e.message)) return true;
  }
  return false;
}

/** /v1/me. Every handler acts on `c.get("userId")` (from the token); no id is read from the path or the body. */
export function meRoutes(deps: AppDeps) {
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

    // Only these whitelisted fields are ever written; nothing from the body names another user or column.
    const changes: Partial<Pick<typeof users.$inferInsert, "displayName" | "displayNameCustom" | "handle" | "visibility" | "searchable">> = {};
    if (body.displayName !== undefined) {
      // Control and format characters (zero-width, bidi marks and overrides, ...) are dropped, not stored, and what is left
      // must have a letter or a digit: a name of only emoji, punctuation or invisible characters would show as nothing.
      const displayName = cleanText(body.displayName);
      if (!hasLetterOrDigit(displayName)) return apiError(c, 400, "invalid_name", "Use at least one letter or digit in your name.");
      changes.displayName = displayName;
      changes.displayNameCustom = true; // keeps the name across later Google sign-ins
    }
    if (body.handle !== undefined) {
      const checked = validateHandle(body.handle);
      if (!checked.ok) return apiError(c, 400, "handle_invalid", HANDLE_MESSAGES[checked.reason]);
      if (isBlockedHandle(checked.handle)) return apiError(c, 400, "handle_invalid", "That handle is not available.");
      changes.handle = checked.handle; // lower-case Latin, or Hebrew as it is
    }
    if (body.visibility !== undefined) changes.visibility = body.visibility;
    if (body.searchable !== undefined) changes.searchable = body.searchable;

    try {
      const [user] =
        Object.keys(changes).length === 0
          ? await d.select().from(users).where(eq(users.id, userId)).limit(1)
          : await d.update(users).set(changes).where(eq(users.id, userId)).returning();
      if (!user) return gone(c);
      return c.json<MeResponse>({ user: toMeUser(user) });
    } catch (err) {
      // The handle is the only unique column this route writes. Never logged or echoed: the error text holds the query.
      if (isUniqueViolation(err)) return apiError(c, 409, "handle_taken", "That handle is taken.");
      throw err;
    }
  });

  // Hard delete. The foreign keys cascade to events, auth sessions, prefs and stats, so no row of the user is left,
  // and the access token stops working at once because its session row is gone. No response body.
  //
  // First, in the same transaction, the hashes of the account's still usable refresh tokens (current and previous) go
  // into deleted_refresh_tokens with their expiry: another signed-in device then gets `account_deleted` from
  // /v1/auth/refresh and keeps its progress as a guest, instead of "sign in again" making it a new, empty account.
  // Only hashes and expiry times are copied, nothing that names the person.
  r.delete("/", async (c) => {
    const d = db(c.env);
    const userId = c.get("userId");
    const nowIso = deps.now().toISOString();
    await d.batch([
      d
        .insert(deletedRefreshTokens)
        .select(
          sql`SELECT h, expires_at FROM (
            SELECT refresh_hash AS h, expires_at, revoked_at FROM auth_sessions WHERE user_id = ${userId}
            UNION ALL
            SELECT prev_refresh_hash, expires_at, revoked_at FROM auth_sessions WHERE user_id = ${userId}
          ) WHERE h IS NOT NULL AND revoked_at IS NULL AND expires_at > ${nowIso}`,
        )
        .onConflictDoNothing(),
      d.delete(users).where(eq(users.id, userId)),
    ]);
    return c.body(null, 204);
  });

  return r;
}
