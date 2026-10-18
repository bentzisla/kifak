import type { ChallengeSlice } from './challenge';
import type { ContentSlice } from './content';
import type { PrefsSlice } from './prefs';
import type { ProgressSlice } from './progress';
import type { ReviewSlice } from './review';
import type { SignalsSlice } from './signals';
import type { SyncSlice } from './sync';
import type { TestOutSlice } from './testout';

/**
 * The whole app store: the intersection of every slice. A slice owns its state fields and actions (see its file);
 * to add one (account, sync, friends, content, ...) create `<name>.ts` with its type and `create<Name>Slice`, add the
 * type here and the creator in `./index`. Slices read and write each other's fields through `get()` / `set()`.
 */
export type AppState = ProgressSlice & ReviewSlice & PrefsSlice & ChallengeSlice & ContentSlice & SyncSlice & TestOutSlice & SignalsSlice;
