import { importanceOf, type ImportanceOf } from '@app/core';

import { lexicon } from './content';

/**
 * The importance tier (1 = everyday core ... 5 = rare, ADR 0008 §2) of a lexicon item, read from the CURRENT lexicon
 * (`lexicon` is rebuilt when the learner's gender changes or content packs are applied, so this is never cached).
 * An id that is not in the lexicon, or an item without the field, is tier 3 - the stock FSRS scheduler.
 *
 * It is the `ImportanceOf` that scheduling (`review`), picking (`pickPracticeItems`, `pickExtraPracticeItems`,
 * `pickWarmup`) and `reviewPressure` take.
 */
export const importanceOfId: ImportanceOf = (itemId) => importanceOf(lexicon[itemId]);
