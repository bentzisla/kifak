import * as Haptics from 'expo-haptics';

import { playEarcon } from './useArabicAudio';

/**
 * Start and end cues of listening to the learner (Ben, 2026-10-24: the system beep was gone and nothing said when the
 * microphone opened or closed). The same for the speech recognizer and record & compare:
 *  - before the microphone opens: a rising earcon, played to its END first, so it is never in the recording;
 *  - the microphone is open: a firm tap (no screen-reader announcement: TalkBack/VoiceOver speech would be recorded; the
 *    mic button's label already says "מקשיב");
 *  - the microphone has closed: a light tap and a falling earcon.
 * The earcons follow `prefs.audioOn`; the taps always play (best effort, a no-op on web).
 */
const tap = (style: Haptics.ImpactFeedbackStyle) => {
  try {
    void Haptics.impactAsync(style).catch(() => undefined);
  } catch {
    // no haptics here
  }
};

export const cueBeforeListening = (): Promise<void> => playEarcon('on');

export const cueListening = (): void => tap(Haptics.ImpactFeedbackStyle.Medium);

export const cueListenEnd = (): void => {
  tap(Haptics.ImpactFeedbackStyle.Light);
  void playEarcon('off');
};
