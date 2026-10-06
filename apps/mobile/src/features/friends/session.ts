/*
 * Ties the Friends store to the account (pure, so it is tested with a stand-in store).
 *
 * The Friends data belongs to the signed-in account and to nobody else: the moment the account stops being signed in,
 * the in-memory state is dropped. The offline copy on disk goes too when the learner signed out or the account is gone
 * (`signed-out`, `unavailable`); after a plain expiry (`expired`: the session was refused) the copy of that same
 * account stays, so it is still there when they sign in again, and nobody else can read it (it is keyed by user id).
 *
 * Entering is not done here: the store is entered by the screens that need it, so a guest, or a signed-in learner who
 * never opens the Friends tab, makes no friends request at all.
 */
import type { FriendsState } from './store';

type AccountSlice = { status: string; user?: { id: string } | null };
type AccountLike = {
  subscribe(listener: (state: AccountSlice, previous: AccountSlice) => void): () => void;
};
type FriendsLike = { getState(): Pick<FriendsState, 'leave'> };

/**
 * The offline copy is removed by the id of the account that was signed in (`previous.user`), not by what the Friends
 * store happens to have entered: signing out on the account screen of a fresh app run, where no friends screen has been
 * opened yet, must delete the copy too.
 */
export function bindFriendsToAccount(account: AccountLike, friends: FriendsLike): () => void {
  return account.subscribe((state, previous) => {
    if (previous.status !== 'signed-in' || state.status === 'signed-in') return;
    void friends.getState().leave({
      clearCache: state.status === 'signed-out' || state.status === 'unavailable',
      userId: previous.user?.id ?? null,
    });
  });
}
