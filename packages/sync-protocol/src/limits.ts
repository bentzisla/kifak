/** Bump on a breaking wire change; the server rejects requests from a schemaVersion it does not know. */
export const SYNC_SCHEMA_VERSION = 1;

/** Events per POST /v1/sync push. */
export const MAX_PUSH_EVENTS = 200;
/** Events per pull page; the client keeps asking while hasMore is true. */
export const MAX_PULL_EVENTS = 500;
/** XP a single finished session can earn (friends see XP, so the server clamps cheating). */
export const MAX_XP_PER_SESSION = 50;
/** Finished sessions accepted per local day. */
export const MAX_SESSIONS_PER_DAY = 40;
/** Review entries batched into one session event. */
export const MAX_REVIEWS_PER_SESSION = 300;
