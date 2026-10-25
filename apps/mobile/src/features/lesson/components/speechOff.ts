import type { SpeechFailure } from '@/features/speech';

/** What the speaking flow tells the learner when it runs record & compare instead of the speech check, and what it offers. */
export interface SpeechOffNote {
  text: string;
  /** `enable`: turn prefs.speechCheck back on; `retry`: back to the recognizer (a refused permission is asked again on the
   * next mic tap); `settings`: the system settings (Android will not ask for the permission again). */
  action?: { kind: 'enable' | 'retry' | 'settings'; label: string };
}

/**
 * Why the automatic speech check is not running, for a learner who has the microphone on (Ben's report 2026-10-25, u08.l6:
 * a fresh install with a one-time microphone grant fell back to record & compare without a word, and looked like the
 * transcript feature was gone). `undefined` when the recognizer runs.
 */
export function speechOffNote(s: {
  prefOn: boolean;
  available: boolean;
  fellBack: boolean;
  failure?: SpeechFailure;
  /** The device probe's Hebrew reason (features/speech `getSpeechStatus().label`). */
  statusLabel?: string;
}): SpeechOffNote | undefined {
  if (!s.prefOn) return { text: 'הבדיקה האוטומטית של הדיבור כבויה', action: { kind: 'enable', label: 'להפעיל' } };
  if (!s.available) return { text: `אין זיהוי דיבור בטלפון${s.statusLabel ? ` (${s.statusLabel})` : ''}. אפשר לבדוק בהגדרות` };
  if (!s.fellBack) return undefined;
  switch (s.failure) {
    case 'permission':
      return { text: 'לא ניתנה הרשאה לזיהוי דיבור', action: { kind: 'retry', label: 'לאשר' } };
    case 'blocked':
      return { text: 'אין הרשאה לזיהוי דיבור. אפשר לתת אותה בהגדרות הטלפון', action: { kind: 'settings', label: 'פתיחת ההגדרות' } };
    case 'nothing':
      return { text: 'זיהוי הדיבור לא שמע כלום', action: { kind: 'retry', label: 'לנסות שוב' } };
    default:
      return { text: 'זיהוי הדיבור לא עבד הפעם', action: { kind: 'retry', label: 'לנסות שוב' } };
  }
}
