/*
 * Which route the learner is on, and the last one that was not Profile or Settings: the "דיווח על בעיה" row in Settings
 * reports on the screen the learner came from, not on the settings list (ADR 0011 §3). Pure; `ReportHost` feeds it.
 */

/** Profile and the settings screen (`/settings`, behind Profile's gear) with its sub-screens. Paths come from expo-router's `usePathname` (groups are not in it). */
export function isSettingsRoute(pathname: string): boolean {
  return /^\/(?:profile|settings)(?:\/|$)/.test(pathname);
}

export function createRouteTracker() {
  let current = '/';
  let lastOutside: string | undefined;
  return {
    track(pathname: string): void {
      current = pathname;
      if (!isSettingsRoute(pathname)) lastOutside = pathname;
    },
    /** The route on screen now. */
    current: (): string => current,
    /** The last route that was not Profile or Settings; the current one when there has been none. */
    lastOutsideSettings: (): string => lastOutside ?? current,
  };
}

/** The app's one tracker. */
export const routeTracker = createRouteTracker();
