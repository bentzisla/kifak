import { useMemo } from 'react';

import { getLesson, getUnit } from '@/data';
import { hasCharacterArt } from '@/features/characters/art';

import { unitHost } from './unitHost';

/** The character who hosts a unit (`unitHost`), for its cover on the path and the Continue card on Today. */
export function useUnitHost(unitId: string | undefined): string | undefined {
  return useMemo(() => {
    const unit = unitId ? getUnit(unitId) : undefined;
    return unit ? unitHost(unit.lessons.map(getLesson), unit.checkpoint?.turns, hasCharacterArt) : undefined;
  }, [unitId]);
}
