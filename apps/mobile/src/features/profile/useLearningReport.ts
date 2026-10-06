import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, useEffect } from 'react';

import {
  addLocalDays,
  learningReport,
  type LearningReport,
} from '@app/core';
import { getRepo, today } from '@/data/store/helpers';
import { importanceOfId } from '@/data/importance';
import { weekStartOf } from '@/data/sync/clientStats';

/**
 * Hook that loads and returns the weekly learning report.
 * Re-loads each time the Profile screen gains focus.
 * Returns undefined while loading, and keeps the previous value on error.
 */
export function useLearningReport(): LearningReport | undefined {
  const [report, setReport] = useState<LearningReport | undefined>();
  const isMountedRef = useRef(true);

  // Guard against setting state after unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      const load = async () => {
        try {
          const repo = getRepo();
          const [cards, events] = await Promise.all([
            repo.getCards(),
            repo.listEvents({ types: ['session'] }),
          ]);

          if (cancelled) return;

          const now = new Date();
          const todayStr = today(now);
          const weekFirst = weekStartOf(todayStr);
          const weekLast = addLocalDays(weekFirst, 6);

          const result = learningReport({
            cards,
            importanceOf: importanceOfId,
            events,
            weekFirst,
            weekLast,
            now,
          });

          if (isMountedRef.current && !cancelled) {
            setReport(result);
          }
        } catch (error) {
          console.warn('[useLearningReport]', error);
          // Keep previous value on error
        }
      };

      void load();

      return () => {
        cancelled = true;
      };
    }, [])
  );

  return report;
}
