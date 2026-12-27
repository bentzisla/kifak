import type { Exercise, Gender } from '@app/content-schema';
import type { Answer, CheckResult, InputMode } from '@app/core';

import type { CardRef } from '@/data';

import type { DraftPart } from './retryDraft';

export type ExerciseKind = Exercise['kind'];
export type ExerciseOf<K extends ExerciseKind> = Extract<Exercise, { kind: K }>;

/** The button an exercise puts in the fixed bottom bar of the lesson screen (dialogue "הבא", story "המשך"). */
export interface ExerciseFooter {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

/**
 * Common contract of every exercise component. A component renders the exercise, keeps its own draft state and
 * reports it as a core `Answer` (or `undefined` while there is no valid answer). It never grades anything:
 * grading is `submit()` of the core engine, driven by the player shell.
 */
export interface ExerciseProps<K extends ExerciseKind = ExerciseKind> {
  exercise: ExerciseOf<K>;
  /** Gender of the addressee (prefs.addressGender). */
  gender: Gender;
  /** Hebrew transliteration under Arabic (global switch, already resolved by the shell). */
  showTranslit: boolean;
  onAnswerChange: (answer: Answer | undefined) => void;
  /** True once the answer was submitted (input locked while the FeedbackSheet is up). */
  disabled: boolean;

  // ---- optional extras supplied by the shell -------------------------------------------------------
  /**
   * A re-queued typing exercise (`type_ar`, `listen_type`, `type_translit`): the learner's wrong answer from the last time
   * it was shown, with an empty place for each word the feedback marked (`retryDraft`), so only those are typed again (Ben,
   * 2026-11-02).
   */
  previousTyped?: { parts: DraftPart[]; mode: InputMode };
  /** Present after submit: components use it only to mark the correct / wrong option. */
  result?: CheckResult;
  /** Enter on a text field: ask the shell to press "בדיקה". */
  onSubmit?: () => void;
  /** Lesson id, for exercises that need unit data (grammar_tip). A remedy card carries the id of ITS lesson. */
  lessonId?: string;
  /** This is the unit's final `speak_respond` (`voiceCaptureOf`): the learner's recording of it is kept on the device (ADR 0016 §4). */
  voiceUnitId?: string;
  /** The card or exercise a "עזר לי" / "לא הבנתי" press is about (ADR 0018 §5). Absent (a review, a warm-up): no buttons. */
  cardRef?: CardRef;
  /** Session-level "I can't speak now": speak lines of a dialogue are answered `{kind:'skipped'}` automatically. */
  skipSpeaking?: boolean;
  /**
   * A reading unit's drill (ADR 0025 §10): the question is how the Arabic is read, not what it means, so the prompts say
   * so and nothing reads the answer aloud before it is given.
   */
  readingDrill?: boolean;
  /** "לא יכול/ה לדבר עכשיו" was pressed in a speak exercise. */
  onCantSpeak?: () => void;
  /** "לא יכול/ה להקשיב עכשיו" was pressed in a listening exercise. */
  onCantListen?: () => void;
  /** Challenge level 3 (ADR 0008 §4): the slow-audio button is not shown until the first wrong answer. */
  hideSlowAudio?: boolean;
  /**
   * 0..1 progress inside the current exercise, before it is submitted. Stories (one long dialogue) use this
   * so the lesson bar moves on each line.
   */
  onIntraProgress?: (ratio: number) => void;
  /**
   * Kinds that pace themselves (dialogue, story) own the bottom bar: they report their button here (null = none for now).
   * The shell shows it where "בדיקה" lives. Use `useExerciseFooter`.
   */
  setFooter?: (footer: ExerciseFooter | null) => void;
  /** Scrolls the lesson body to its end. Paced exercises call it when a line or a check is added, never on every layout. */
  scrollToEnd?: () => void;
  /** Sound is off (the preference, or "I can't listen now"): no playback, no replay controls, nothing that needs listening. */
  skipListening?: boolean;
}
