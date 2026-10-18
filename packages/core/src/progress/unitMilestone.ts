import type { ArText, Gender, Lesson, LexiconItem, Unit } from '@app/content-schema';
import { isUserTaskLine, itemsForArabic, resolveGender } from '../engine/answers';
import { heG } from '../text/gendered';
import { sayableSentence, type SayableSentence } from './lessonRecap';
import { unitOfStep, type PathStep } from './path';

/*
 * The unit milestone (ADR 0016 §4, §5): finishing the last step of a unit says what the learner can now do and plays the
 * unit's best sentence. Pure: the Lesson Complete screen passes the path, the unit and the lexicon in.
 */

/** The most "you can now…" lines the milestone shows (the unit card has more). */
export const UNIT_MILESTONE_CAN_DO_MAX = 3;

export type UnitFinish = {
  unitId: string;
  /** What the finishing step is: the unit's last lesson, or its checkpoint (a unit with a checkpoint is finished by it). */
  by: 'lesson' | 'checkpoint';
};

/**
 * The unit the step at `index` finishes: the step is the last one of its unit on the path (`steps`), which is the unit's
 * checkpoint when it has one, else its last lesson. Undefined for any other step or an index outside the path. Replaying a
 * finished step gives the same answer, since only the position matters.
 */
export function unitFinishedByStep(steps: readonly PathStep[], index: number): UnitFinish | undefined {
  const step = steps[index];
  if (!step) return undefined;
  const unitId = unitOfStep(step);
  if (!unitId) return undefined;
  for (let i = index + 1; i < steps.length; i++) if (unitOfStep(steps[i]!) === unitId) return undefined;
  return { unitId, by: step.kind === 'checkpoint' ? 'checkpoint' : 'lesson' };
}

/** What the milestone plays: the Arabic, for the learner's gender, and what it means (or the situation it answers). */
export type MilestoneSentence = Pick<SayableSentence, 'source' | 'text' | 'he' | 'situationHe'>;

/** The first turn the learner speaks in a unit's checkpoint. */
function checkpointSentence(unit: Pick<Unit, 'checkpoint'>, lexicon: Record<string, LexiconItem>, gender: Gender): MilestoneSentence | null {
  const line = unit.checkpoint?.turns.find((l) => isUserTaskLine(l) && l.text.ar);
  if (!line) return null;
  const source: ArText = line.text;
  const text = resolveGender(source, gender);
  const id = itemsForArabic([text.ar], lexicon)[0];
  const meaning = id ? lexicon[id]?.he[0] : undefined;
  return {
    source,
    text,
    ...(meaning ? { he: heG(meaning, gender) } : {}),
    ...(!meaning && line.hintHe ? { situationHe: heG(line.hintHe, gender) } : {}),
  };
}

/**
 * The unit's best sentence. Finished by a checkpoint: its first speaking turn. Finished by a lesson: the "now you can say"
 * sentence of the unit's last lesson, or of the latest earlier lesson that has one. Null when there is none. Never throws.
 */
export function unitBestSentence(
  unit: Pick<Unit, 'checkpoint'> & { lessonsData: readonly Lesson[] },
  by: UnitFinish['by'],
  lexicon: Record<string, LexiconItem>,
  gender: Gender,
): MilestoneSentence | null {
  try {
    if (by === 'checkpoint') {
      const fromCheckpoint = checkpointSentence(unit, lexicon, gender);
      if (fromCheckpoint) return fromCheckpoint;
    }
    for (let i = unit.lessonsData.length - 1; i >= 0; i--) {
      const s = sayableSentence(unit.lessonsData[i]!, lexicon, gender);
      if (s) return s;
    }
    return null;
  } catch {
    return null;
  }
}

/** "סיימת את יחידה 3 · בית קפה" (the unit number is left out when unknown). "סיימת" is the same for both genders. */
export function unitFinishedTitleHe(unitNumber: number | undefined, titleHe: string): string {
  return `סיימת את יחידה${unitNumber !== undefined ? ` ${unitNumber}` : ''} · ${titleHe}`;
}

/** "עכשיו אתה יכול:" / "עכשיו את יכולה:". */
export const unitCanDoHeadingHe = (gender: Gender): string => heG('עכשיו {אתה יכול|את יכולה}:', gender);

/** The unit's can-do lines the milestone shows, gendered Hebrew resolved, at most `UNIT_MILESTONE_CAN_DO_MAX`. */
export function unitMilestoneCanDo(unit: Pick<Unit, 'canDoHe'>, gender: Gender, shorten: (line: string) => string = (l) => l): string[] {
  return (unit.canDoHe ?? []).slice(0, UNIT_MILESTONE_CAN_DO_MAX).map((l) => heG(shorten(l), gender));
}
