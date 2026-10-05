import type { StateCreator } from 'zustand';

import { buildPath } from '../content';
import { defaultPrefs, type UserPrefs } from '../repo';
import { getRepo, goalFor } from './helpers';
import type { AppState } from './types';

/** The learner's preferences (onboarding choices and settings). */
export type PrefsSlice = {
  prefs: UserPrefs;

  completeOnboarding(prefs: Partial<UserPrefs>): Promise<void>;
  updatePrefs(partial: Partial<UserPrefs>): Promise<void>;
};

export const createPrefsSlice: StateCreator<AppState, [], [], PrefsSlice> = (set, get) => ({
  prefs: { ...defaultPrefs },

  async completeOnboarding(partial) {
    const prefs: UserPrefs = { ...get().prefs, ...partial, onboarded: true };
    const r = getRepo();
    await r.savePrefs(prefs);
    await r.setPath({ nextIndex: 0, includeSection0: prefs.includeSection0 });
    set({ prefs, steps: buildPath(prefs.includeSection0), path: { nextIndex: 0 } });
  },

  async updatePrefs(partial) {
    const prefs: UserPrefs = { ...get().prefs, ...partial };
    await getRepo().savePrefs(prefs);
    set({ prefs, goalXp: await goalFor(getRepo(), prefs.dailyGoalMinutes, new Date()) });
  },
});
