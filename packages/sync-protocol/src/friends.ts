import { z } from "zod";
import { LocalDay, NonNegInt, StepId } from "./primitives";

/*
 * Wire format of the friends API (ADR 0007 §6, docs/screens/{friends,friend-profile,add-friend}.md).
 *
 * Two rules shape every type here:
 *  - No XP in a list row. `FriendRow` has no XP field, so no UI can rank people by it. Only the single-person
 *    summary carries `totalXp` (a small caption on the profile).
 *  - Nothing here carries an email, a Google subject or any other account identifier. Ids are opaque.
 */

// ---- Ids and codes ---------------------------------------------------------------------------------------------

/** Users are created with a UUID, so anything else cannot name a user. Used for path params and request bodies. */
export const USER_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const UserId = z.string().regex(USER_ID_PATTERN, "not a user id");

/** Unambiguous: no 0, 1, I, L or O. 31 symbols x 10 positions is about 49 bits. Codes are shown and matched in upper case. */
export const INVITE_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const INVITE_CODE_LENGTH = 10;
export const InviteCode = z.string().regex(new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`), "not an invite code");

// ---- Handles (shared by the app's form and the Worker) --------------------------------------------------------------

export const HANDLE_MIN_LENGTH = 3;
export const HANDLE_MAX_LENGTH = 20;
const HANDLE_LATIN = /^[a-z][a-z0-9_]{2,19}$/;
const HANDLE_HEBREW = /^[א-ת]{3,20}$/;

/** Trimmed, NFC, lower-cased: how a handle is stored and compared (Hebrew has no case, so it is unchanged). */
export const normalizeHandle = (input: string): string => input.normalize("NFC").trim().toLowerCase();

export type HandleProblem = "short" | "long" | "chars" | "mixed";

/**
 * A handle is either Latin (a letter, then letters, digits or underscores, 3 to 20 in all, stored lower-case) or
 * Hebrew letters only (3 to 20, no niqqud). Mixing the two is refused. This checks the shape only: reserved and
 * offensive handles are refused by the Worker (backend/api/src/friends/handleBlocklist.ts).
 */
export function validateHandle(input: string): { ok: true; handle: string } | { ok: false; reason: HandleProblem } {
  const handle = normalizeHandle(input);
  if (/[^a-z0-9_א-ת]/.test(handle)) return { ok: false, reason: "chars" };
  const hebrew = /[א-ת]/.test(handle);
  const latin = /[a-z0-9_]/.test(handle);
  if (hebrew && latin) return { ok: false, reason: "mixed" };
  if (handle.length < HANDLE_MIN_LENGTH) return { ok: false, reason: "short" };
  if (handle.length > HANDLE_MAX_LENGTH) return { ok: false, reason: "long" };
  if (HANDLE_LATIN.test(handle) || HANDLE_HEBREW.test(handle)) return { ok: true, handle };
  return { ok: false, reason: "chars" }; // Latin that does not start with a letter
}

// ---- People ----------------------------------------------------------------------------------------------------------

/** How the caller stands with someone else. `follows_you`: they follow the caller (actively) and the caller does not follow them. */
export const Relation = z.enum(["none", "following", "requested", "follows_you"]);
export type Relation = z.infer<typeof Relation>;
/** Where the person can be the caller themselves (a summary or an invite of one's own). */
export const PeerRelation = z.enum(["none", "following", "requested", "follows_you", "self"]);
export type PeerRelation = z.infer<typeof PeerRelation>;

export const PersonRow = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  handle: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});
export type PersonRow = z.infer<typeof PersonRow>;

/** An incoming follow request (no avatar: the person is not a follower yet). */
export const RequestRow = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  handle: z.string().nullable(),
});
export type RequestRow = z.infer<typeof RequestRow>;

/**
 * What the Friends tab shows about a person the caller follows (active follows only). No XP by design.
 * `weekDaysMask` bit i (0 = Sunday) is set when the person was active on day i of the week that starts on `weekStart`;
 * a reader whose current Sunday is later than `weekStart` shows the week as empty. `streakCurrent` is the run that ends on
 * `lastActiveDay` (show 0 when that day is before yesterday).
 */
export const FriendRow = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  handle: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  streakCurrent: NonNegInt,
  lastActiveDay: LocalDay.nullable(),
  weekDaysMask: z.int().min(0).max(127),
  weekStart: LocalDay,
  strengthenedWeek: NonNegInt,
  currentStepId: StepId.nullable(),
  completedLessons: NonNegInt,
  /**
   * True when this person follows the caller back (both follows active): the people one may nudge (ADR 0010). Optional so
   * that an older server (which does not send it) still parses; a reader treats a missing flag as false.
   */
  mutual: z.boolean().optional(),
});
export type FriendRow = z.infer<typeof FriendRow>;

// ---- Requests and responses ------------------------------------------------------------------------------------------

/**
 * GET /v1/users/search?handle=<q>: no avatar in search results. `private` = the account needs approval to follow. At most 10
 * people: the exact handle from 3 characters, plus handles that start with the text only from 5 characters.
 */
export const SearchRow = z.object({
  id: z.string().min(1),
  displayName: z.string(),
  handle: z.string(),
  relation: Relation,
  private: z.boolean(),
});
export type SearchRow = z.infer<typeof SearchRow>;
export const SearchResponse = z.object({ users: z.array(SearchRow) });
export type SearchResponse = z.infer<typeof SearchResponse>;

/** POST /v1/follows/:userId: `requested` when the account is private and the follow waits for approval. */
export const FollowResponse = z.object({ relation: z.enum(["following", "requested"]) });
export type FollowResponse = z.infer<typeof FollowResponse>;

/** GET /v1/following. `requests` are the incoming pending follows (at most 200, the per-account cap). `followersCount` counts active followers (capped at 1000). */
export const FollowingResponse = z.object({
  following: z.array(FriendRow),
  requests: z.array(RequestRow),
  followersCount: NonNegInt,
});
export type FollowingResponse = z.infer<typeof FollowingResponse>;

/**
 * GET /v1/followers: active followers, newest first, at most 200 a page. `nextCursor` is present only when more follow: pass
 * it back as `?cursor=` for the next page (an older app ignores it and keeps showing the first 200).
 */
export const FollowersResponse = z.object({ followers: z.array(PersonRow), nextCursor: z.string().max(100).optional() });
export type FollowersResponse = z.infer<typeof FollowersResponse>;

/** GET /v1/blocks: the people the caller blocked (no avatars), newest first (at most 200). */
export const BlocksResponse = z.object({ blocked: z.array(PersonRow) });
export type BlocksResponse = z.infer<typeof BlocksResponse>;

/**
 * One active day of the friend day chart (ADR 0010): `d` the local day, `xp` the XP of that day, `n` the number of sessions
 * (every kind) on it. Only on the single-person summary; a list row has no XP.
 */
export const RecentDay = z.object({ d: LocalDay, xp: NonNegInt, n: NonNegInt });
export type RecentDay = z.infer<typeof RecentDay>;

const summaryBase = {
  id: z.string().min(1),
  displayName: z.string(),
  handle: z.string().nullable(),
  /** True when the account needs approval for new followers. */
  private: z.boolean(),
};

/** GET /v1/users/:id/summary for the person themselves or an active follower: the friend row plus the profile caption numbers. */
export const FullSummary = FriendRow.extend({
  ...summaryBase,
  relation: PeerRelation,
  locked: z.literal(false),
  streakLongest: NonNegInt,
  /** A small caption on the profile; it is not in any list and nothing may sort by it. */
  totalXp: NonNegInt,
  /**
   * The days with a session among the 30 that end on `lastActiveDay` (ascending, no repeats, no XP). A reader draws the
   * days before its own "today" from it: days after `lastActiveDay` have no session by definition. Optional so that an
   * older server (which does not send it) and an older client (which ignores it) still work; the profile then falls back
   * to the week dots of `weekDaysMask`.
   */
  activity30: z.array(LocalDay).max(30).optional(),
  /**
   * The days with a session among the 7 that end on `lastActiveDay`, oldest first, with each day's XP and session count (days
   * without a session are absent). Optional for the same reason as `activity30` (an older server does not send it, an older
   * client ignores it, and a person whose stats were not computed since the column was added has none).
   */
  recentDays: z.array(RecentDay).max(7).optional(),
});
export type FullSummary = z.infer<typeof FullSummary>;

/** Everyone else: no stats and no avatar. */
export const LockedSummary = z.object({
  ...summaryBase,
  relation: Relation,
  locked: z.literal(true),
});
export type LockedSummary = z.infer<typeof LockedSummary>;

export const UserSummary = z.discriminatedUnion("locked", [FullSummary, LockedSummary]);
export type UserSummary = z.infer<typeof UserSummary>;

/** POST /v1/invites: the caller's code and the link to share. It stays the same until `DELETE /v1/invites` (204, no body) drops it; the next POST then mints a new one. */
export const CreateInviteResponse = z.object({ code: InviteCode, url: z.string() });
export type CreateInviteResponse = z.infer<typeof CreateInviteResponse>;

/** GET /v1/invites/:code. */
export const InviteInfoResponse = z.object({
  inviter: z.object({ id: z.string().min(1), displayName: z.string(), handle: z.string().nullable() }),
  relation: PeerRelation,
});
export type InviteInfoResponse = z.infer<typeof InviteInfoResponse>;

/**
 * POST /v1/invites/:code/accept: the caller followed the inviter. Through an invite the follow is `following` even when the
 * inviter's account is private (handing out the link is the approval); `requested` stays in the type for a follow that is
 * still waiting, and a client must handle both.
 */
export const AcceptInviteResponse = z.object({
  userId: z.string().min(1),
  relation: z.enum(["following", "requested"]),
});
export type AcceptInviteResponse = z.infer<typeof AcceptInviteResponse>;

export const MAX_REPORT_NOTE = 300;
export const ReportReason = z.enum(["handle", "name", "other"]);
export type ReportReason = z.infer<typeof ReportReason>;
/** POST /v1/reports. `userId` is the person reported (never the caller's identity: that comes from the token). */
export const ReportRequest = z.object({
  userId: UserId,
  reason: ReportReason,
  note: z.string().max(MAX_REPORT_NOTE).optional(),
});
export type ReportRequest = z.infer<typeof ReportRequest>;
