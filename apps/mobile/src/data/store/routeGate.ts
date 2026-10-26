import { sectionRefreshState, type SectionRefreshInput } from './refresh';
import { reviewStepState } from './reviewStep';

/**
 * Whether the route of path step `stepIndex` must send the learner back to Learn first: the step is the current one,
 * and the section refresh (ADR 0009 §3) or, before a lesson, a review step inside the unit (ADR 0019 §2) comes before it.
 * A link cannot open the next step around them.
 *
 * The lesson and checkpoint routes ask this ONCE, when they open (audit PLY-01), never as a live selector: the gates
 * depend on the clock and on the cards (review pressure grows as cards fall due), so a store write in the middle of a
 * lesson (the app coming back to the foreground, a sync, a setting) could turn one and throw the lesson in progress
 * away. A gate that turns meanwhile applies at the next Continue.
 */
export function gateBeforeStep(state: SectionRefreshInput, stepIndex: number, now: Date, route: 'lesson' | 'checkpoint'): boolean {
  if (stepIndex !== state.path.nextIndex) return false;
  if (sectionRefreshState(state, now).gate.kind === 'refresh') return true;
  return route === 'lesson' && reviewStepState(state, now).gate.kind === 'review';
}
