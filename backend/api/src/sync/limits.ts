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
 * A session counts for what FRIENDS see (streak, XP total, week, activity charts) only if the Worker received it at most
 * this many days after its `localDay` (UTC date of the receipt minus `localDay`). Offline-first (ADR 0007): a phone that
 * was offline for days still syncs its sessions, they are stored and come back on the learner's own pulls unchanged,
 * but one received later than this does not feed the friend numbers, so a client cannot back-date sessions to fake a
 * streak. 3 days covers a long weekend offline plus the time zone slack (a `localDay` can trail the UTC date by a day)
 * and is more than the 2-day drift the Worker accepts between `createdAt` and `localDay`, so a session is never
 * excluded for the clock alone. A faker can still fill the last 3 days once.
 */
export const FRIEND_COUNT_GRACE_DAYS = 3;

/**
 * Per-user lifetime storage cap. `events` is the only table that grows without a natural bound and a Workers Free D1
 * database holds 500 MB in all (auth and friends tables included), but this cap is deliberately NOT what protects the
 * database: abuse is bounded by the daily budgets below (at most 300 events and 1 MB per user per UTC day) and by the
 * 400 MB global guard. The lifetime cap only has to stop pathological growth, so it must sit far above a real learner:
 * a finished session is about 2 KB with 15 reviews and 4 KB with 30 (measured), so 40 MB is about 10,000 to 20,000
 * sessions, decades of daily use. (It was 4 MB: a year or so, after which events were rejected for good, and the app
 * never sends a rejected event again, so a long-time learner would have silently stopped syncing.)
 */
export const MAX_EVENTS_PER_USER = 100_000;
export const MAX_EVENT_BYTES_PER_USER = 40 * 1024 * 1024;

/**
 * Largest event, in UTF-8 bytes of the stored (re-serialised) JSON, by type. A session with the most reviews the
 * schema allows and ordinary item ids is about 40 KB; a prefs event is a few hundred bytes (the schema allows no free
 * text beyond a 40-character name); a baseline holds one card per learned item (about 230 bytes each, so 512 KB holds about 2,300 cards).
 */
export const MAX_EVENT_PAYLOAD_BYTES = { session: 64 * 1024, prefs: 2 * 1024, baseline: 512 * 1024 } as const;

/** A baseline is written once, when an install that predates sync migrates; a few (a reinstall, a second device) are normal. */
export const MAX_BASELINES_PER_USER = 3;

/** Prefs events a user may add per UTC day (a settings change is one event; the newest value wins anyway). */
export const MAX_PREFS_PER_USER_PER_DAY = 100;

/**
 * New events (all types) one user may add per UTC day. The sessions cap (40 per local day) already bounds honest use;
 * this bounds an account that spreads events over many back-dated days. Events over it are DEFERRED, not rejected:
 * the Worker answers neither "accepted" nor "rejected" for them, so the app keeps them unsynced and sends them again.
 */
export const MAX_NEW_EVENTS_PER_USER_PER_DAY = 300;

/**
 * New payload bytes (the stored JSON of all types) one user may add per UTC day: 1 MB, about 250 sessions of 4 KB. Deferred
 * like the event budget. Together with the event budget it caps what an account can add to a day, so 100 abusive accounts
 * add at most 100 MB a day and the 400 MB guard stops them; an honest learner (a few sessions of 2 to 4 KB a day, or a
 * first sync of a long history spread over some days) never meets it. The biggest single event is 512 KB (a baseline), so
 * an event that is deferred for bytes always fits on a fresh day.
 */
export const MAX_NEW_BYTES_PER_USER_PER_DAY = 1024 * 1024;

/** Sync requests per user per minute (in memory, per isolate, like the other limits). */
export const SYNC_REQUESTS_PER_MINUTE = 10;

/**
 * No new event is stored while the database is above this size (Workers Free allows 500 MB per D1 database): auth and
 * friends writes must keep working. The size comes free with every D1 batch (`meta.size_after`, see db/client.ts).
 * Events are deferred like those over the daily budget, so nothing is lost on the device.
 */
export const MAX_DB_BYTES_FOR_EVENTS = 400 * 1024 * 1024;

/**
 * Soft cap on the payload bytes of one pull page (the page is also capped at MAX_PULL_EVENTS events). The page
 * always holds at least one event, so an oversized one still gets through; `hasMore` tells the client to continue.
 */
export const PULL_PAGE_BYTE_BUDGET = 2 * 1024 * 1024;

/** The streak query reads at most this many distinct active days (newest first). */
export const STREAK_LOOKBACK_DAYS = 400;

/** The friend profile's activity chart covers this many local days, ending on the learner's last active day. */
export const ACTIVITY_DAYS = 30;

/** Israel's time zone: a new learner's `weekStart` is the Sunday of the current week there. */
export const SERVER_TIME_ZONE = "Asia/Jerusalem";
