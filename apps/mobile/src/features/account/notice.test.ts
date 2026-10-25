import { describe, expect, it } from 'vitest';

import { copy } from './copy';
import { accountNoticeOf } from './notice';

describe('accountNoticeOf', () => {
  it('shows nothing when no note is waiting', () => {
    expect(accountNoticeOf({ deletedElsewhere: false, keptOnSignOut: false, accountMerged: false })).toBeNull();
  });

  it('says the account was deleted on another device, and that the progress stayed', () => {
    expect(accountNoticeOf({ deletedElsewhere: true, keptOnSignOut: false, accountMerged: false })).toEqual({ take: 'deletedElsewhere', body: copy.deletedElsewhere, icon: 'info' });
  });

  it('says the account progress was merged into this device', () => {
    expect(accountNoticeOf({ deletedElsewhere: false, keptOnSignOut: false, accountMerged: true })).toEqual({ take: 'accountMerged', body: copy.signInMerged, icon: 'checkCircle' });
  });

  it('says the progress was kept because part of it had not been sent', () => {
    expect(accountNoticeOf({ deletedElsewhere: false, keptOnSignOut: true, accountMerged: false })).toEqual({ take: 'keptOnSignOut', body: copy.keptOnSignOut, icon: 'info' });
  });

  it('puts the deleted account first', () => {
    expect(accountNoticeOf({ deletedElsewhere: true, keptOnSignOut: false, accountMerged: true })?.take).toBe('deletedElsewhere');
  });
});
