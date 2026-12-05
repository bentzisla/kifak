import { useRouter, type Href } from 'expo-router';
import { useCallback } from 'react';

import { useAppStore } from '@/data';

/** How a screen moves to what Continue starts: on top of itself (Today, the path), or in its place (the level end). */
export type ContinueNav = 'push' | 'replace';

type Go = (href: Href) => void;

/**
 * ADR 0009 §3: the section refresh at the end of a section comes before the next new step. The gate only closes while a
 * refresh can be built, so a build that still fails is a bug: it is logged and the step is NOT opened in its place.
 */
export async function startSectionRefresh(go: Go): Promise<void> {
  const opened = await useAppStore.getState().startSectionRefresh(new Date());
  if (opened) go('/review');
  else console.warn('[refresh] the section refresh is due but no review could be built');
}

/** ADR 0019 §2: a review step inside the unit, while the review queue is heavy. Built only when one stands. */
export async function startReviewStep(go: Go): Promise<void> {
  const opened = await useAppStore.getState().startReviewStep(new Date());
  if (opened) go('/review');
  else console.warn('[review step] a review step stands but no review could be built');
}

/**
 * Runs Continue: asks the store where it goes now (`continueAction`, docs/02 §3) and opens it. An extension lesson of a
 * level the learner put in the path (ADR 0036 §6) is played off the path's steps (step -1). A finished path opens
 * nothing (with `replace`, it goes back to Today).
 */
export function useRunContinue(): (how?: ContinueNav) => Promise<void> {
  const router = useRouter();
  return useCallback(
    async (how: ContinueNav = 'push') => {
      const go: Go = (href) => (how === 'push' ? router.push(href) : router.replace(href));
      const state = useAppStore.getState();
      const action = state.continueAction();
      switch (action.kind) {
        case 'refresh':
          return startSectionRefresh(go);
        case 'review':
          return startReviewStep(go);
        case 'lesson':
          return go({ pathname: '/lesson/[id]', params: { id: action.lessonId, step: String(state.path.nextIndex) } });
        case 'catchUp': {
          const index = state.steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === action.lessonId);
          return go({ pathname: '/lesson/[id]', params: { id: action.lessonId, step: String(index) } });
        }
        case 'extra':
          return go({ pathname: '/lesson/[id]', params: { id: action.lessonId, step: '-1' } });
        case 'checkpoint':
          return go({ pathname: '/checkpoint/[unitId]', params: { unitId: action.unitId } });
        case 'finished':
          if (how === 'replace') go('/learn');
          return;
      }
    },
    [router],
  );
}
