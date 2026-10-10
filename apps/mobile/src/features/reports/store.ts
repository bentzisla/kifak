/*
 * UI state of the problem report feature: which report sheet is open (for what), the screen-report entry points, and the
 * short confirmation after sending. A zustand store of its own, so the root layout, the lesson player and the settings
 * row talk to the same sheet without importing each other.
 */
import { create } from 'zustand';

import type { ReportTarget } from './build';
import { currentLessonContext } from './registry';
import { routeTracker } from './routes';

export const useReportSheet = create<{ target: ReportTarget | null; open(target: ReportTarget): void; close(): void }>()((set) => ({
  target: null,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
}));

/** A screen report for the screen on display; inside a lesson it carries the exercise on screen. */
export function openScreenReport(): void {
  const facts = currentLessonContext();
  useReportSheet.getState().open({ source: 'screen', route: routeTracker.current(), ...(facts ? { facts } : {}) });
}

/** The Settings row: a screen report for the screen the learner was on before Profile / Settings. */
export function openSettingsScreenReport(): void {
  useReportSheet.getState().open({ source: 'screen', route: routeTracker.lastOutsideSettings() });
}

/** The exercise link of the feedback sheet. */
export function openExerciseReport(target: Extract<ReportTarget, { source: 'exercise' }>): void {
  useReportSheet.getState().open(target);
}

type ReportToastState = { toast: { id: number; text: string } | null };
export const useReportToast = create<ReportToastState>()(() => ({ toast: null }));
let toastCounter = 0;
export function showReportToast(text: string): void {
  toastCounter += 1;
  useReportToast.setState({ toast: { id: toastCounter, text } });
}
