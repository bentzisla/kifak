import { describe, expect, it } from 'vitest';

import { copy } from './copy';
import { accountNoticeOf } from './notice';

describe('accountNoticeOf', () => {
  it('shows nothing when no note is waiting', () => {
    expect(accountNoticeOf({ deletedElsewhere: false, accountMerged: false })).toBeNull();
  });

  it('says the account was deleted on another device, and that the progress stayed', () => {
    expect(accountNoticeOf({ deletedElsewhere: true, accountMerged: false })).toEqual({ take: 'deletedElsewhere', body: copy.deletedElsewhere, icon: 'info' });
  });

  it('says the account progress was merged into this device', () => {
    expect(accountNoticeOf({ deletedElsewhere: false, accountMerged: true })).toEqual({ take: 'accountMerged', body: copy.signInMerged, icon: 'checkCircle' });
  });

  it('puts the deleted account first', () => {
    expect(accountNoticeOf({ deletedElsewhere: true, accountMerged: true })?.take).toBe('deletedElsewhere');
  });
});
