import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { deriveSummary, type CardJson, type LocalDay } from '@app/core';
import { loadSpokenByDay } from '@/data/deviceState';
import { getRepo, today } from '@/data/store/helpers';

/** What the language measures of Profile read from the active store (ADR 0016 §2, §4). */
export type ProfileMeasuresData = {
  /** When it was read, and the learner's local day then. */
  now: Date;
  today: LocalDay;
  cards: Record<string, CardJson>;
  /** Days with a finished session (or baseline XP), ascending: the days `recordActivity` counts (`deriveSummary`). */
  activeDays: LocalDay[];
  /** Speaking answers said aloud per local day, device-only (`spoken_by_day`). */
  spokenByDay: Record<LocalDay, number>;
};

/**
 * Loads the cards, the active days of the event log and the device's speaking counts, each time Profile gains focus
 * (a finished lesson changes all three). Undefined while loading; keeps the previous value when a read fails.
 */
export function useProfileMeasures(): ProfileMeasuresData | undefined {
  const [data, setData] = useState<ProfileMeasuresData | undefined>();

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = async () => {
        try {
          const repo = getRepo();
          const [cards, events, spokenByDay] = await Promise.all([
            repo.getCards(),
            repo.listEvents({ types: ['session', 'baseline'] }),
            loadSpokenByDay(repo),
          ]);
          const now = new Date();
          const day = today(now);
          if (!cancelled) setData({ now, today: day, cards, activeDays: deriveSummary(events, day).activeDays, spokenByDay });
        } catch (error) {
          console.warn('[useProfileMeasures]', error);
        }
      };
      void load();
      return () => {
        cancelled = true;
      };
    }, []),
  );

  return data;
}
