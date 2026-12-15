import { LINE_CEFR_LEVELS, LINE_LEVELS, type LineCefrLevel, type LineLevel } from '@app/core';
import type { StateCreator } from 'zustand';

import { buildPath } from '../content';
import {
  defaultNudgePrefs,
  loadEggDiscoveries,
  saveAudioSpeed,
  saveEggDiscoveries,
  saveExtrasInPath,
  saveHintCostSeen,
  saveStoryTapSeen,
  saveLevelEndsSeen,
  saveNudgePrefs,
  type AudioSpeed,
  type NudgePrefs,
} from '../deviceState';
import { newId } from '../ids';
import { saveUsageConsent } from '../usage';
import { loadPathState } from '../persist';
import { defaultPrefs, type UserPrefs } from '../repo';
import { prefsEventFor } from '../sync';
import { getRepo, goalFor } from './helpers';
import type { AppState } from './types';

/** The learner's preferences (onboarding choices and settings). */
export type PrefsSlice = {
  prefs: UserPrefs;

  completeOnboarding(prefs: Partial<UserPrefs>): Promise<void>;
  /**
   * Merges `partial` into the prefs and saves them. `updatePrefs({ challenge: 'gentle' | 'adaptive' })` is the
   * Settings "challenge" switch (ADR 0008 §4): it takes effect on the next `sessionOptionsFor`, and switching to
   * gentle keeps the stored accuracy windows, so switching back resumes where the learner was.
   */
  updatePrefs(partial: Partial<UserPrefs>): Promise<void>;
  /**
   * Counts one more find of the hidden Profile card and returns how many finds there were before this one (0 = the
   * first). A device-local number in the key/value store (like the challenge state): it never syncs and needs no migration.
   */
  recordEggDiscovery(): Promise<number>;

  /** Device-only nudge switches (ADR 0010 §2): receiving nudges, and the unlocked free-text option. Never synced. */
  nudgePrefs: NudgePrefs;
  setNudgePrefs(partial: Partial<NudgePrefs>): Promise<void>;

  /** A hint was taken once on this device after its cost was said: later hints open at once. Device-only, never synced. */
  hintCostSeen: boolean;
  markHintCostSeen(): Promise<void>;
  /** The learner has tapped a word in a story: the "tap a word" bubble does not show again. */
  storyTapSeen: boolean;
  markStoryTapSeen(): Promise<void>;

  /** How fast Arabic clips play (Settings, full scan #20). Device-only, never synced. */
  audioSpeed: AudioSpeed;
  setAudioSpeed(speed: AudioSpeed): Promise<void>;

  /**
   * The learner's switch for the anonymous usage data (ADR 0029 §4): on by default. Device-only, never synced. Off
   * deletes what was noted and the analytics id at once; on again starts with a new id.
   */
  usageConsent: boolean;
  setUsageConsent(on: boolean): Promise<void>;

  /**
   * ADR 0036 §6: the levels whose extension lessons are in the learner's path (Continue plays them once the goal of their
   * unit is reached), in line order; every other level keeps them beside the path, the default. Device-only, never synced.
   */
  extrasInPath: LineLevel[];
  setExtrasInPath(level: LineLevel, on: boolean): Promise<void>;

  /** ADR 0036 §7: the levels whose level end was shown (it shows once each). Device-only, never synced. */
  levelEndsSeen: LineCefrLevel[];
  markLevelEndSeen(level: LineCefrLevel): Promise<void>;
};

export const createPrefsSlice: StateCreator<AppState, [], [], PrefsSlice> = (set, get) => ({
  prefs: { ...defaultPrefs },
  nudgePrefs: { ...defaultNudgePrefs },
  hintCostSeen: false,
  storyTapSeen: false,
  audioSpeed: 'normal',
  usageConsent: true,
  extrasInPath: [],
  levelEndsSeen: [],

  async completeOnboarding(partial) {
    const prefs: UserPrefs = { ...get().prefs, ...partial, onboarded: true };
    const r = getRepo();
    // The choices are saved, the path starts, and the account fields among them become a `prefs` event (so they reach
    // the account and the learner's other devices): one transaction, either all of it or none.
    await r.transaction(async () => {
      await r.savePrefs(prefs);
      await r.setPath({ nextIndex: 0, includeSection0: prefs.includeSection0 });
      const event = prefsEventFor(partial, new Date(), newId());
      if (event) await r.appendEvent(event);
    });
    set({ prefs, steps: buildPath(prefs.includeSection0), path: { nextIndex: 0 } });
    get().scheduleSync();
  },

  async updatePrefs(partial) {
    const current = get().prefs;
    const prefs: UserPrefs = { ...current, ...partial };
    // Only what actually changed is an event: saving the same value again must not spend a write on the server.
    const changed = Object.fromEntries(Object.entries(partial).filter(([key, value]) => !Object.is((current as Record<string, unknown>)[key], value)));
    const r = getRepo();
    let synced = false;
    await r.transaction(async () => {
      await r.savePrefs(prefs);
      const event = prefsEventFor(changed, new Date(), newId());
      if (event) {
        await r.appendEvent(event);
        synced = true;
      }
    });
    set({ prefs, goalXp: await goalFor(r, prefs.dailyGoalMinutes, new Date()) });
    // The reading units on or off the path (ADR 0025 §3, the settings switch): the path is rebuilt and Continue re-derived
    // from the completed steps, so no progress is lost either way.
    if ('includeSection0' in changed) {
      const steps = buildPath(prefs.includeSection0);
      const path = await loadPathState(r, steps);
      await r.setPath({ nextIndex: path.nextIndex, includeSection0: prefs.includeSection0 });
      set({ steps, path });
    }
    if (synced) get().scheduleSync();
  },

  async recordEggDiscovery() {
    const r = getRepo();
    const before = await loadEggDiscoveries(r);
    await saveEggDiscoveries(r, before + 1);
    return before;
  },

  async markStoryTapSeen() {
    if (get().storyTapSeen) return;
    set({ storyTapSeen: true });
    await saveStoryTapSeen(getRepo());
  },

  async markHintCostSeen() {
    if (get().hintCostSeen) return;
    set({ hintCostSeen: true });
    await saveHintCostSeen(getRepo());
  },

  async setAudioSpeed(speed) {
    set({ audioSpeed: speed });
    await saveAudioSpeed(getRepo(), speed);
  },

  async setUsageConsent(on) {
    set({ usageConsent: on });
    await saveUsageConsent(getRepo(), on);
  },

  async setExtrasInPath(level, on) {
    const current = get().extrasInPath;
    if (current.includes(level) === on) return;
    const next = LINE_LEVELS.filter((l) => (l === level ? on : current.includes(l)));
    set({ extrasInPath: next });
    await saveExtrasInPath(getRepo(), next);
  },

  async markLevelEndSeen(level) {
    const current = get().levelEndsSeen;
    if (current.includes(level)) return;
    const next = LINE_CEFR_LEVELS.filter((l) => l === level || current.includes(l));
    set({ levelEndsSeen: next });
    await saveLevelEndsSeen(getRepo(), next);
  },

  async setNudgePrefs(partial) {
    const next: NudgePrefs = { ...get().nudgePrefs, ...partial };
    set({ nudgePrefs: next });
    await saveNudgePrefs(getRepo(), next);
  },
});
