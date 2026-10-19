import { describe, expect, it } from 'vitest';
import type { CourseBundle, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { addVoiceRecording, voiceCaptureOf, voiceOverview, type VoiceRecording } from './voice';

const bundle = course as unknown as CourseBundle;

describe('voiceCaptureOf over the real course', () => {
  for (const unit of bundle.units) {
    it(`${unit.id}: the final speak_respond of the story lesson, else of the last lesson that has one`, () => {
      const capture = voiceCaptureOf(unit);
      const hasAny = unit.lessonsData.some((l) => l.exercises.some((e) => e.kind === 'speak_respond'));
      if (!hasAny) {
        expect(capture).toBeUndefined();
        return;
      }
      expect(capture).toBeDefined();
      const lesson = unit.lessonsData.find((l) => l.id === capture!.lessonId)!;
      expect(capture!.unitId).toBe(unit.id);
      expect(lesson.exercises[capture!.exerciseIndex]!.kind).toBe('speak_respond');
      // No later speak_respond in that lesson.
      expect(lesson.exercises.slice(capture!.exerciseIndex + 1).some((e) => e.kind === 'speak_respond')).toBe(false);
      const story = unit.lessonsData.find((l) => l.type === 'story');
      if (story) expect(lesson.id).toBe(story.id);
      else {
        // No later lesson of the unit has a speak_respond.
        const after = unit.lessonsData.slice(unit.lessonsData.indexOf(lesson) + 1);
        expect(after.some((l) => l.exercises.some((e) => e.kind === 'speak_respond'))).toBe(false);
      }
    });
  }

  it('every story lesson (u09-u24) ends with its speak_respond', () => {
    const withStory = bundle.units.filter((u) => u.lessonsData.some((l) => l.type === 'story'));
    expect(withStory.length).toBeGreaterThan(0);
    for (const u of withStory) {
      const c = voiceCaptureOf(u)!;
      const lesson = u.lessonsData.find((l) => l.id === c.lessonId)!;
      expect(c.exerciseIndex).toBe(lesson.exercises.length - 1);
    }
  });
});

describe('voiceCaptureOf', () => {
  const lesson = (id: string, kinds: string[], type: Lesson['type'] = 'frame'): Lesson =>
    ({ id, type, newItems: [], reviewItems: [], exercises: kinds.map((kind) => ({ kind })) }) as unknown as Lesson;

  it('falls back to an earlier lesson when the last one has no speak_respond', () => {
    const unit = { id: 'u99', lessonsData: [lesson('u99.l1', ['speak_respond', 'speak']), lesson('u99.l2', ['speak'])] };
    expect(voiceCaptureOf(unit)).toEqual({ unitId: 'u99', lessonId: 'u99.l1', exerciseIndex: 0 });
  });

  it('prefers the story lesson', () => {
    const unit = {
      id: 'u99',
      lessonsData: [lesson('u99.l5', ['speak_respond', 'speak_respond', 'speak']), lesson('u99.l6', ['story', 'read_select', 'speak_respond'], 'story')],
    };
    expect(voiceCaptureOf(unit)).toEqual({ unitId: 'u99', lessonId: 'u99.l6', exerciseIndex: 2 });
  });

  it('undefined without any speak_respond', () => {
    expect(voiceCaptureOf({ id: 'u99', lessonsData: [lesson('u99.l1', ['speak'])] })).toBeUndefined();
  });
});

describe('addVoiceRecording', () => {
  const rec = (unitId: string, recordedAt: number) => ({ unitId, file: `${unitId}-${recordedAt}.m4a`, bytes: 100, recordedAt });

  it('first, then latest, replacing the previous latest', () => {
    let s = addVoiceRecording([], rec('u01', 1));
    expect(s.list).toEqual([{ ...rec('u01', 1), slot: 'first' }]);
    expect(s.remove).toEqual([]);
    s = addVoiceRecording(s.list, rec('u01', 2));
    expect(s.list.map((r) => [r.slot, r.recordedAt])).toEqual([
      ['first', 1],
      ['latest', 2],
    ]);
    s = addVoiceRecording(s.list, rec('u01', 3));
    expect(s.list.map((r) => [r.slot, r.recordedAt])).toEqual([
      ['first', 1],
      ['latest', 3],
    ]);
    expect(s.remove).toEqual(['u01-2.m4a']);
  });

  it('above the cap drops the oldest latest, never a first, never the new one', () => {
    let list: VoiceRecording[] = [];
    for (const [u, t] of [['u01', 1], ['u02', 2], ['u01', 3], ['u02', 4]] as const) list = addVoiceRecording(list, rec(u, t), 4).list;
    expect(list).toHaveLength(4);
    const s = addVoiceRecording(list, rec('u03', 5), 4);
    expect(s.remove).toEqual(['u01-3.m4a']);
    expect(s.list.filter((r) => r.slot === 'first').map((r) => r.unitId)).toEqual(['u01', 'u02', 'u03']);
    // Only firsts and the new latest left above the cap: nothing more is dropped.
    const t = addVoiceRecording([{ ...rec('u01', 1), slot: 'first' }, { ...rec('u02', 2), slot: 'first' }], rec('u02', 6), 1);
    expect(t.remove).toEqual([]);
    expect(t.list).toHaveLength(3);
  });
});

describe('voiceOverview', () => {
  const r = (unitId: string, slot: 'first' | 'latest', recordedAt: number): VoiceRecording => ({ unitId, slot, file: `${unitId}.${slot}`, bytes: 1, recordedAt });

  it('units in course order, early vs now across two units', () => {
    const list = [r('u03', 'first', 5), r('u01', 'first', 1), r('u01', 'latest', 9), r('u03', 'latest', 7)];
    const o = voiceOverview(list, ['u01', 'u02', 'u03']);
    expect(o.units.map((u) => [u.unitId, u.first.recordedAt, u.latest?.recordedAt])).toEqual([
      ['u01', 1, 9],
      ['u03', 5, 7],
    ]);
    expect(o.earlyVsNow).toEqual({ early: r('u01', 'first', 1), now: r('u03', 'latest', 7) });
  });

  it('no early vs now with one unit; the latest unit without a latest uses its first', () => {
    expect(voiceOverview([r('u01', 'first', 1), r('u01', 'latest', 2)], ['u01']).earlyVsNow).toBeUndefined();
    expect(voiceOverview([r('u01', 'first', 1), r('u02', 'first', 2)], ['u01', 'u02']).earlyVsNow?.now).toEqual(r('u02', 'first', 2));
  });
});
