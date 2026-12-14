import { describe, expect, it } from 'vitest';

import { recallButtonsShown, recallLineHe, recallResultAction } from './components/recallRetry';
import { FOLLOW_MS, followUntil, isNearEnd, shouldFollow } from './autoScroll';
import { judgeLineAttempt } from './dialogueRetry';
import { selfOkAnswer, sttAnswer } from './components/speakRetry';

describe('the answers of the speak flow carry the recognizer misses (speak, speak_respond, dialogue speak lines)', () => {
  it('no miss: the plain answer, as before', () => {
    expect(sttAnswer('شكرا', 0)).toEqual({ kind: 'stt', transcript: 'شكرا' });
    expect(selfOkAnswer(0)).toEqual({ kind: 'self', ok: true });
  });

  it('a pass or "אמרתי נכון" after misses names how many, so the engine records it as not first-try', () => {
    expect(sttAnswer('شكرا', 2)).toEqual({ kind: 'stt', transcript: 'شكرا', priorMisses: 2 });
    expect(selfOkAnswer(1)).toEqual({ kind: 'self', ok: true, priorMisses: 1 });
  });
});

describe('a dialogue line is answered until it is right', () => {
  it('the first attempt is the graded answer', () => {
    expect(judgeLineAttempt({ hasFirst: false, verdict: 'correct', skipped: false })).toEqual({ recordAsAnswer: true, resolves: true });
    expect(judgeLineAttempt({ hasFirst: false, verdict: 'wrong', skipped: false })).toEqual({ recordAsAnswer: true, resolves: false });
  });

  it('a miss leaves the line open; the next attempt is not a new answer', () => {
    expect(judgeLineAttempt({ hasFirst: true, verdict: 'wrong', skipped: false })).toEqual({ recordAsAnswer: false, resolves: false });
    expect(judgeLineAttempt({ hasFirst: true, verdict: 'correct', skipped: false })).toEqual({ recordAsAnswer: false, resolves: true });
  });

  it('a say line (recall) is done after its one answer, even a wrong one (ADR 0021)', () => {
    expect(judgeLineAttempt({ hasFirst: false, verdict: 'wrong', skipped: false, recall: true })).toEqual({ recordAsAnswer: true, resolves: true });
    expect(judgeLineAttempt({ hasFirst: false, verdict: 'correct', skipped: false, recall: true })).toEqual({ recordAsAnswer: true, resolves: true });
  });

  it('almost resolves the line, and a skipped line is done at once', () => {
    expect(judgeLineAttempt({ hasFirst: false, verdict: 'almost', skipped: false }).resolves).toBe(true);
    expect(judgeLineAttempt({ hasFirst: false, verdict: 'wrong', skipped: true }).resolves).toBe(true);
  });
});

describe('the retry rule of the recall flow (say_he_to_ar)', () => {
  it('a first-attempt pass is submitted, a first-attempt miss waits for a choice', () => {
    expect(recallResultAction(0, true)).toBe('submit');
    expect(recallResultAction(0, false)).toBe('wait');
  });

  it('a result after "לנסות שוב" is practice: never submitted, even when it passes', () => {
    expect(recallResultAction(1, true)).toBe('wait');
    expect(recallResultAction(2, false)).toBe('wait');
  });

  it('the buttons (אמרתי נכון, לנסות שוב, המשך) follow a miss and every practice result, not a first pass', () => {
    expect(recallButtonsShown(0, false)).toBe(true);
    expect(recallButtonsShown(0, true)).toBe(false);
    expect(recallButtonsShown(1, true)).toBe(true);
    expect(recallButtonsShown(1, false)).toBe(true);
  });

  it('the line over the buttons: a miss, a practice pass, a practice miss', () => {
    expect(recallLineHe(0, false, undefined)).toBe('לא בדיוק. הנה איך אומרים');
    expect(recallLineHe(1, true, undefined)).toBe('יפה, ככה אומרים');
    expect(recallLineHe(2, false, undefined)).toBe('עדיין לא בדיוק. אפשר לנסות שוב');
  });

  it('only "אמרתי נכון" says that the learner marked it right', () => {
    expect(recallLineHe(0, false, 'self')).toBe('סימנת שאמרת נכון');
    expect(recallLineHe(2, false, 'self')).toBe('סימנת שאמרת נכון');
  });

  it('"המשך" is graded wrong, so its line never says "סימנת שאמרת נכון" (a learner report, 2026-12-13), nor offers another try', () => {
    expect(recallLineHe(0, false, 'continue')).toBe('לא בדיוק. הנה איך אומרים');
    expect(recallLineHe(1, true, 'continue')).toBe('יפה, ככה אומרים');
    expect(recallLineHe(2, false, 'continue')).toBe('עדיין לא בדיוק');
    for (const attempt of [0, 1, 3]) for (const passed of [true, false]) expect(recallLineHe(attempt, passed, 'continue')).not.toContain('סימנת');
  });
});

describe('following the newest line', () => {
  it('a request opens a follow window that closes after FOLLOW_MS', () => {
    const until = followUntil(1000);
    expect(until).toBe(1000 + FOLLOW_MS);
    expect(shouldFollow(1000, until)).toBe(true);
    expect(shouldFollow(1000 + FOLLOW_MS - 1, until)).toBe(true);
    expect(shouldFollow(1000 + FOLLOW_MS, until)).toBe(false);
  });

  it('the window outlasts the 700 ms typing row of a dialogue line', () => {
    expect(FOLLOW_MS).toBeGreaterThan(700 + 80);
  });

  it('nothing follows before any request', () => {
    expect(shouldFollow(5000, 0)).toBe(false);
  });

  it('near the end means the last pixels are visible, within the slack', () => {
    expect(isNearEnd(1000, 400, 600)).toBe(true); // exactly at the end
    expect(isNearEnd(1000, 360, 600)).toBe(true); // 40 px short
    expect(isNearEnd(1000, 300, 600)).toBe(false); // 100 px short
    expect(isNearEnd(300, 0, 600)).toBe(true); // content shorter than the view
  });
});
