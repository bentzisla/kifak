import type { SessionSummary } from '@app/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SessionOutcome } from '@/data';

import { recordAndHandOff, useLastResult, type LastLessonResult } from './result';

const summary: SessionSummary = { accuracy: 1, xp: 15, newItemsLearned: [], itemGrades: [], graded: 3, firstTryCorrect: 3, longestCorrectRun: 0 };
const outcome = { xp: 17 } as unknown as SessionOutcome;
const build = (o: SessionOutcome | undefined): LastLessonResult => ({ lessonId: 'u01.l1', summary, stepIndex: 2, outcome: o });

beforeEach(() => useLastResult.setState({ last: undefined }));

describe('recordAndHandOff (PLY-10)', () => {
  it('hands a saved result to Lesson Complete', async () => {
    await recordAndHandOff(async () => outcome, build, 'lesson');
    expect(useLastResult.getState().last).toEqual({ lessonId: 'u01.l1', summary, stepIndex: 2, outcome });
  });

  it('says when saving failed, and its retry saves it and clears the failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const record = vi.fn<() => Promise<SessionOutcome>>().mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(outcome);

    await recordAndHandOff(record, build, 'lesson');

    const failed = useLastResult.getState().last!;
    expect(failed.outcome).toBeUndefined();
    expect(failed.saveFailed).toBeDefined();
    expect(await failed.saveFailed!.retry()).toBe(true);
    expect(record).toHaveBeenCalledTimes(2);
    expect(useLastResult.getState().last).toEqual({ lessonId: 'u01.l1', summary, stepIndex: 2, outcome });
    warn.mockRestore();
  });

  it('a retry that fails again keeps the failure and its retry', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const record = vi.fn<() => Promise<SessionOutcome>>().mockRejectedValue(new Error('disk full'));
    await recordAndHandOff(record, build, 'lesson');

    expect(await useLastResult.getState().last!.saveFailed!.retry()).toBe(false);
    expect(useLastResult.getState().last!.saveFailed).toBeDefined();
    warn.mockRestore();
  });
});
