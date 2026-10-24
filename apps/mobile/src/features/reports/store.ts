/*
 * UI state of the problem report feature: which report sheet is open (for what, with which screenshot), the screen-report
 * entry points, and the short confirmation after sending. A zustand store of its own, so the root layout, the lesson
 * player and the settings row talk to the same sheet without importing each other.
 */
import { create } from 'zustand';

import type { ReportTarget } from './build';
import { currentLessonContext } from './registry';
import { routeTracker } from './routes';
import { captureScreenForReport } from './screenCapture';
import type { ReportShot } from './shotPlan';

type SheetState = {
  target: ReportTarget | null;
  /** The screen as it was just before the sheet opened (ADR 0011 §4a); null when there is none to offer. */
  shot: ReportShot | null;
  /** A screenshot is being taken; the sheet opens when it is done. A second entry meanwhile is ignored. */
  capturing: boolean;
  open(target: ReportTarget, shot?: ReportShot | null): void;
  close(): void;
};

export const useReportSheet = create<SheetState>()((set) => ({
  target: null,
  shot: null,
  capturing: false,
  open: (target, shot = null) => set({ target, shot, capturing: false }),
  close: () => set({ target: null, shot: null, capturing: false }),
}));

/**
 * Takes the screenshot first and then opens the sheet, so the sheet is not in the picture. The wait is bounded
 * (`CAPTURE_TIMEOUT_MS`); without a screenshot the sheet opens all the same.
 */
async function openWithShot(target: ReportTarget): Promise<void> {
  const state = useReportSheet.getState();
  if (state.target || state.capturing) return;
  useReportSheet.setState({ capturing: true });
  let shot: ReportShot | null = null;
  try {
    shot = await captureScreenForReport();
  } catch {
    shot = null;
  }
  const now = useReportSheet.getState();
  // Closed meanwhile (signed out), or another sheet won: leave it.
  if (!now.capturing || now.target) return;
  now.open(target, shot);
}

/** A screen report for the screen on display; inside a lesson it carries the exercise on screen. */
export function openScreenReport(): void {
  const facts = currentLessonContext();
  void openWithShot({ source: 'screen', route: routeTracker.current(), ...(facts ? { facts } : {}) });
}

/**
 * The Settings row: a screen report for the screen the learner was on before Profile / Settings. No screenshot: the
 * screen on display is Settings, not the one reported.
 */
export function openSettingsScreenReport(): void {
  useReportSheet.getState().open({ source: 'screen', route: routeTracker.lastOutsideSettings() });
}

/** The exercise link of the feedback sheet: the screenshot shows the exercise with its feedback. */
export function openExerciseReport(target: Extract<ReportTarget, { source: 'exercise' }>): void {
  void openWithShot(target);
}

type ReportToastState = { toast: { id: number; text: string } | null };
export const useReportToast = create<ReportToastState>()(() => ({ toast: null }));
let toastCounter = 0;
export function showReportToast(text: string): void {
  toastCounter += 1;
  useReportToast.setState({ toast: { id: toastCounter, text } });
}
