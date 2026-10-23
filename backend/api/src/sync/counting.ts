import { dayDiff } from "@app/core";
import { FRIEND_COUNT_GRACE_DAYS } from "./limits";

/**
 * Whether a newly stored event counts for what friends see (audit B7). Only a session can fail: it counts when it was
 * received (UTC date `receivedDay`) at most FRIEND_COUNT_GRACE_DAYS after its `localDay`. A `localDay` in the future
 * (a time zone ahead of UTC) is fine. Decided once, at first receipt: a re-push of a stored event changes nothing.
 */
export function countsForFriends(localDay: string | null, receivedDay: string): boolean {
  if (localDay === null) return true;
  return dayDiff(localDay, receivedDay) <= FRIEND_COUNT_GRACE_DAYS;
}
