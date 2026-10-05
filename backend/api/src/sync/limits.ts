/*
 * Limits of POST /v1/sync that belong to the Worker. The ones the app must also know (events per push, XP per
 * session, sessions per day, events per pull page) live in @app/sync-protocol.
 */

/** Largest request body. A full push is 200 events; a baseline with every card is the biggest single event. */
export const MAX_SYNC_BODY_BYTES = 1024 * 1024;

/** An event may not claim to be written more than this far ahead of the server clock (device clocks drift). */
export const MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;

/** Nothing in this product was written before this: events older than it are junk (a clock reset to 1970, say). */
export const EARLIEST_EVENT_MS = Date.parse("2025-01-01T00:00:00.000Z");

/**
 * A session's `localDay` is the learner's calendar day, so it is within a day of the UTC date of `createdAt`
 * whatever the time zone (offsets are within -12..+14 hours). Two days is that plus slack for a session that
 * crossed midnight. Without this a client could stamp sessions on far-future days to fake a long streak.
 */
export const MAX_LOCAL_DAY_DRIFT_DAYS = 2;

/**
 * Per-user storage quota. `events` is the only table that grows without a natural bound and D1's free storage is
 * shared by every user, so one account must not be able to fill it. Honest use is a few KB per session: these are
 * years of heavy use, not a limit anyone should meet.
 */
export const MAX_EVENTS_PER_USER = 50_000;
export const MAX_EVENT_BYTES_PER_USER = 64 * 1024 * 1024;

/**
 * Soft cap on the payload bytes of one pull page (the page is also capped at MAX_PULL_EVENTS events). The page
 * always holds at least one event, so an oversized one still gets through; `hasMore` tells the client to continue.
 */
export const PULL_PAGE_BYTE_BUDGET = 2 * 1024 * 1024;

/** The streak query reads at most this many distinct active days (newest first). */
export const STREAK_LOOKBACK_DAYS = 400;

/** Israel's time zone: a new learner's `weekStart` is the Sunday of the current week there. */
export const SERVER_TIME_ZONE = "Asia/Jerusalem";
