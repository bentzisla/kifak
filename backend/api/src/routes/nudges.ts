import {
  MAX_NUDGES_PER_SENDER_PER_DAY,
  NudgeRequest,
  NudgesSeenRequest,
  type CreateNudgeResponse,
  type NudgesResponse,
} from "@app/sync-protocol";
import { dayDiff } from "@app/core";
import { and, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import { nudges, userStats, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { notFound } from "../friends/http";
import { notBlockedWith, relationJoins } from "../friends/relations";
import { readJson, readValidated, SMALL_BODY_BYTES } from "../lib/body";
import { cleanText } from "../lib/text";

/** Unseen nudges GET returns (the newest). */
const MAX_NUDGES_SHOWN = 20;
/** `today` may differ from the server's UTC date by this many days either way (time zones justify 1; 2 is the margin). */
const MAX_TODAY_DRIFT_DAYS = 2;

/**
 * Nudges (ADR 0010 §2): a fixed message from one person to a friend who follows them back, while that friend has not
 * studied yet today. Authenticated and rate limited like the other friends routes (the gate); the caller is always the
 * token's user.
 *
 * Every refusal that depends on the OTHER person (no such account, not mutual, a block either way) is the same 404, so the
 * answer reveals neither which ids are accounts nor who blocked whom. The refusals that are about the caller's own
 * state (the friend already studied, already nudged today, over the daily limit) are told.
 */
export function nudgeRoutes(deps: AppDeps) {
  const r = new Hono<AppEnv>();

  /**
   * Send a nudge. One read for the target (user, both follow rows, blocks and stats in one join), one for the sender's
   * count of the day (the index `idx_nudges_from_day`), one insert. `today` is the sender's own local day.
   */
  r.post("/", async (c) => {
    // The text is trimmed before it is validated: a client's trailing space or newline must not fail the one-line rule.
    const raw = await readJson(c, SMALL_BODY_BYTES);
    const parsed = NudgeRequest.safeParse(
      typeof raw === "object" && raw !== null && typeof (raw as { text?: unknown }).text === "string"
        ? { ...raw, text: (raw as { text: string }).text.trim() }
        : raw,
    );
    if (!parsed.success) return apiError(c, 400, "bad_request", "Malformed request.");
    const body = parsed.data;
    const me = c.get("userId");
    // `today` keys the one-per-day and 20-a-day limits and the already-studied check, so it must be a real day: a sender
    // who may pick any day gets a fresh allowance for each.
    if (Math.abs(dayDiff(deps.now().toISOString().slice(0, 10), body.today)) > MAX_TODAY_DRIFT_DAYS) {
      return apiError(c, 400, "bad_local_day", "That day is not today.");
    }
    if (body.userId === me) return notFound(c);
    const text = body.text === undefined ? undefined : cleanText(body.text);
    if (body.template === "custom" && !text) return apiError(c, 400, "bad_request", "Malformed request.");

    const d = db(c.env);
    const rel = relationJoins(me);
    const [target] = await d
      .select({ lastActiveDay: userStats.lastActiveDay, ...rel.columns })
      .from(users)
      .leftJoin(userStats, eq(userStats.userId, users.id))
      .leftJoin(rel.mine, rel.mineOn(users.id))
      .leftJoin(rel.theirs, rel.theirsOn(users.id))
      .where(and(eq(users.id, body.userId), notBlockedWith(me, users.id)))
      .limit(1);
    if (!target || target.mine !== "active" || target.theirs !== "active") return notFound(c);

    // "Today" is the sender's claim, so it only ever makes the checks STRICTER than the server's own clock: a sender who claims
    // a later day than the server's UTC date (to nudge a friend who already studied) is held to the server's date, and the
    // limits below count the sender's nudges by the server's UTC day as well as by the claimed one (B4).
    const serverDay = deps.now().toISOString().slice(0, 10);
    const activeSince = body.today < serverDay ? body.today : serverDay;
    if (target.lastActiveDay !== null && target.lastActiveDay >= activeSince) {
      return apiError(c, 409, "already_active", "They already studied today.");
    }

    const [sent] = await d
      .select({ total: sql<number>`count(*)`, toThem: sql<number>`coalesce(sum(${nudges.toId} = ${body.userId}), 0)` })
      .from(nudges)
      .where(and(eq(nudges.fromId, me), or(eq(nudges.senderDay, body.today), gte(nudges.createdAt, `${serverDay}T00:00:00.000Z`))));
    if (Number(sent?.toThem ?? 0) > 0) return apiError(c, 409, "already_nudged", "You already nudged them today.");
    if (Number(sent?.total ?? 0) >= MAX_NUDGES_PER_SENDER_PER_DAY) return apiError(c, 429, "nudge_limit", "You sent as many nudges today as the app allows.");

    const id = crypto.randomUUID();
    await d.insert(nudges).values({
      id,
      fromId: me,
      toId: body.userId,
      template: body.template,
      text: body.template === "custom" ? (text ?? null) : null,
      senderDay: body.today,
      createdAt: deps.now().toISOString(),
    });
    return c.json<CreateNudgeResponse>({ id }, 201);
  });

  /**
   * The caller's unseen nudges, newest first, with the sender's name (one indexed read: `idx_nudges_to` is
   * (to_id, seen_at, created_at)). A sender in a block with the caller, either direction, is left out.
   */
  r.get("/", async (c) => {
    const me = c.get("userId");
    const rows = await db(c.env)
      .select({
        id: nudges.id,
        template: nudges.template,
        text: nudges.text,
        createdAt: nudges.createdAt,
        fromId: users.id,
        displayName: users.displayName,
        handle: users.handle,
        avatarUrl: users.avatarUrl,
      })
      .from(nudges)
      .innerJoin(users, eq(users.id, nudges.fromId))
      .where(and(eq(nudges.toId, me), isNull(nudges.seenAt), notBlockedWith(me, nudges.fromId)))
      .orderBy(desc(nudges.createdAt))
      .limit(MAX_NUDGES_SHOWN);
    return c.json<NudgesResponse>({
      nudges: rows.map((row) => ({
        id: row.id,
        from: { id: row.fromId, displayName: row.displayName, handle: row.handle, avatarUrl: row.avatarUrl },
        template: row.template as NudgesResponse["nudges"][number]["template"],
        text: row.text,
        createdAt: row.createdAt,
      })),
    });
  });

  /** Mark the caller's own nudges with these ids as seen. Ids of anyone else's nudges, or unknown ones, change nothing; always 204. */
  r.post("/seen", async (c) => {
    const body = await readValidated(c, NudgesSeenRequest, SMALL_BODY_BYTES);
    await db(c.env)
      .update(nudges)
      .set({ seenAt: deps.now().toISOString() })
      .where(and(eq(nudges.toId, c.get("userId")), isNull(nudges.seenAt), inArray(nudges.id, body.ids)));
    return c.body(null, 204);
  });

  return r;
}
