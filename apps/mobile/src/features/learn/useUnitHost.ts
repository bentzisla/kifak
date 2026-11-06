import { useMemo } from 'react';

import { getLesson, getUnit } from '@/data';
import { hasCharacterArt } from '@/features/characters/art';
import type { CharacterState } from '@/features/characters/types';

import { unitHost } from './unitHost';

/** The unit's number in its id (`u07` → 7, `r01` → 1), or 0. */
function unitNumber(unitId: string): number {
  const m = /(\d+)/.exec(unitId);
  return m ? Number(m[1]) : 0;
}

/** Who hosts a unit with no character of its own, in turn, so the reading part does not show one face on every cover. */
const GUIDES = ['samira', 'karim', 'judy', 'shir', 'gilad', 'sawwaq'] as const;
const POSES: readonly CharacterState[] = ['happy', 'idle', 'talking', 'celebrate'];

/** The pose of a unit's cover character: it changes from unit to unit (Ben, 2026-11-06: "the same expression in every part"). */
export function unitPose(unitId: string): CharacterState {
  return POSES[unitNumber(unitId) % POSES.length]!;
}

/**
 * The character who hosts a unit (`unitHost`), for its cover on the path and the Continue card on Today. A unit with no
 * character of its own (the reading units) is hosted by one of the cast in turn, Samira first.
 */
export function useUnitHost(unitId: string | undefined): string | undefined {
  return useMemo(() => {
    const unit = unitId ? getUnit(unitId) : undefined;
    return unit ? (unitHost(unit.lessons.map(getLesson), unit.checkpoint?.turns, hasCharacterArt) ?? GUIDES[(unitNumber(unit.id) + GUIDES.length - 1) % GUIDES.length]!.toString()) : undefined;
  }, [unitId]);
}
