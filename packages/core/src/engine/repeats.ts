import type { Exercise, LexiconItem } from '@app/content-schema';
import { normalizeArabic } from '../answer-match';

/**
 * Two exercises in a row that put the same prompt in front of the learner feel like one exercise shown twice (a
 * `listen_select` of a chunk followed by a `listen_type` of the same recording; a `tile_build` and a `type_ar` of the
 * same Hebrew sentence). `promptKey` names what the learner is shown or hears, and `separateRepeats` moves the later
 * exercise down the queue until another one sits between them. Pure.
 */

const ITEM_ID = /^[wcfg]\./;

function arabicKey(text: string): string {
  return `ar:${normalizeArabic(text)}`;
}

/**
 * The prompt of an exercise as the learner meets it, or undefined when the kind has no repeatable prompt.
 * Arabic prompts (`listen_select`, `listen_type`, `read_select`, `type_translit`) share one namespace (hearing a
 * phrase and then reading the same phrase is the same prompt); Hebrew prompts (`tile_build`, `type_ar`,
 * `say_he_to_ar`, `translate_select`, `tile_build_he`) another. `speak` is left out on purpose: "listen, then say it" is a legitimate pair.
 */
export function promptKey(exercise: Exercise, lexicon: Record<string, LexiconItem> = {}): string | undefined {
  const itemOrText = (v: string | { ar: string }): string | undefined => {
    if (typeof v !== 'string') return arabicKey(v.ar);
    if (!ITEM_ID.test(v)) return undefined;
    const item = lexicon[v];
    return item ? arabicKey(item.text.ar) : `item:${v}`;
  };
  switch (exercise.kind) {
    case 'listen_select':
      return itemOrText(exercise.prompt);
    case 'listen_type':
      return itemOrText(exercise.audio);
    case 'read_select':
      return arabicKey(exercise.prompt.ar);
    case 'type_translit':
      return arabicKey(exercise.prompt.ar);
    case 'tile_build':
    case 'type_ar':
    case 'say_he_to_ar':
    case 'translate_select':
      return `he:${exercise.promptHe.replace(/\s+/g, ' ').trim()}`;
    case 'tile_build_he':
      return `he:${exercise.answerHe.replace(/\s+/g, ' ').trim()}`;
    default:
      return undefined;
  }
}

/**
 * Reorders `queue[from..]` so that no two neighbours share a prompt key (the entry before `from` counts as the neighbour
 * of `queue[from]`). An entry that repeats its predecessor moves to just after the nearest later entry that does not
 * repeat it and does not make it repeat its new successor; the rest keep their order, and nothing moves earlier, so an
 * item is never tested before its introduction card. When no such place exists the entry stays (an unavoidable repeat,
 * for example the retry of the last exercise). Returns the same array when nothing needs moving.
 */
export function separateRepeats<T>(queue: readonly T[], keyOf: (entry: T) => string | undefined, from = 0): readonly T[] {
  const out = [...queue];
  let moved = false;
  let guard = out.length * out.length + 1;
  let i = Math.max(1, from);
  while (i < out.length && guard-- > 0) {
    const key = keyOf(out[i]!);
    if (key === undefined || key !== keyOf(out[i - 1]!)) {
      i += 1;
      continue;
    }
    let target = -1;
    for (let j = i + 1; j < out.length; j++) {
      if (keyOf(out[j]!) === key) continue;
      const after = out[j + 1];
      if (after !== undefined && keyOf(after) === key) continue;
      target = j;
      break;
    }
    if (target < 0) {
      i += 1;
      continue;
    }
    const [entry] = out.splice(i, 1);
    out.splice(target, 0, entry!);
    moved = true;
    // Position i now holds the entry that followed the moved one: compare it with its new predecessor.
  }
  return moved ? out : queue;
}
