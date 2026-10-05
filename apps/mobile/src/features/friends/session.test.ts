import { create } from 'zustand';
import { describe, expect, it } from 'vitest';

import { bindFriendsToAccount } from './session';
import { flush, friendRow, harness, uid } from './testing/harness';

type Status = 'unavailable' | 'signed-out' | 'signing-in' | 'signed-in' | 'expired';

/** A stand-in for the account store: only its status matters here. */
const fakeAccount = (status: Status = 'signed-in') => create<{ status: Status }>()(() => ({ status }));

async function setup(status: Status = 'signed-in') {
  const t = await harness({ handler: () => ({ status: 200, json: { following: [friendRow(1)], requests: [], followersCount: 0 } }) });
  const account = fakeAccount(status);
  bindFriendsToAccount(account, t.store);
  await t.state().enter(uid(1));
  await t.state().refresh();
  await flush();
  return { ...t, account };
}

describe('Friends follow the account', () => {
  it('signing out clears the state and the offline copy', async () => {
    const t = await setup();
    expect(t.state().following).toHaveLength(1);
    expect(t.cache.map.has(uid(1))).toBe(true);

    t.account.setState({ status: 'signed-out' });
    await flush();
    expect(t.state()).toMatchObject({ userId: null, following: [], lastFetchedAt: null });
    expect(t.cache.map.has(uid(1))).toBe(false);
    expect(t.cache.removed).toEqual([uid(1)]);
  });

  it('a deleted account clears too', async () => {
    const t = await setup();
    t.account.setState({ status: 'unavailable' });
    await flush();
    expect(t.cache.map.has(uid(1))).toBe(false);
  });

  it('an expired session hides the data but keeps the copy for the same account to come back to', async () => {
    const t = await setup();
    t.account.setState({ status: 'expired' });
    await flush();
    expect(t.state()).toMatchObject({ userId: null, following: [] });
    expect(t.cache.map.has(uid(1))).toBe(true);
  });

  it('does nothing for changes that are not leaving a signed-in session', async () => {
    const t = await setup();
    t.account.setState({ status: 'signed-in' });
    expect(t.state().following).toHaveLength(1);
    const guest = fakeAccount('signed-out');
    let left = 0;
    bindFriendsToAccount(guest, { getState: () => ({ leave: async () => void (left += 1) }) });
    guest.setState({ status: 'signing-in' });
    guest.setState({ status: 'signed-in' });
    expect(left).toBe(0);
  });
});
