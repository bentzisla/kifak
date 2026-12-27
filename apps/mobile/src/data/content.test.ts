import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CourseBundle } from '@app/content-schema';

import { applyPacks, buildPath, bundledUnitIds, characterVoicesOf, course, getLesson, getUnit, isMansSentence, lexicon, onContentChanged, readingLessons, setContentGender, soundLessons } from './content';
import type { CorePack, UnitPack } from './packs/types';

/** content.ts is the one place the app reads the course from: downloaded packs must show up through its unchanged API. */

type Unit = CourseBundle['units'][number];
const clone = <T>(o: T): T => JSON.parse(JSON.stringify(o)) as T;

const bundledCourse = course;
const bundledLexicon = lexicon;
// The first unit on the guided path (u00, Section 0, is bundled but off the path).
const firstId = bundledUnitIds.find((id) => id !== 'u00')!;
const lastId = bundledUnitIds[bundledUnitIds.length - 1]!;
const bundledSteps = buildPath(true);

const newUnit = (id: string, over: Partial<Unit> = {}): UnitPack => {
  const unit = clone(course.units.find((u) => u.id === lastId)!);
  unit.id = id;
  unit.lessonsData = unit.lessonsData.slice(0, 2).map((l, i) => ({ ...l, id: `${id}.l${i + 1}` }));
  unit.lessons = unit.lessonsData.map((l) => l.id);
  delete (unit as { checkpoint?: unknown }).checkpoint;
  return { packVersion: 1, unit: { ...unit, ...over } };
};

afterEach(() => {
  applyPacks({ units: [] });
  setContentGender('m');
});

describe('content source', () => {
  it("knows the sentences a man says: masculine for a male learner, never an instruction to him (AskBubble's face)", () => {
    expect(isMansSentence('אני לא בטוח')).toBe(true); // c.mish_mit2akked, as a generated review asks it
    expect(isMansSentence('אמור בקול')).toBe(false);
    expect(isMansSentence('ארץ (מדינה)')).toBe(false);
    setContentGender('f');
    expect(isMansSentence('אני לא בטוחה')).toBe(false);
    expect(isMansSentence('אני לא בטוח')).toBe(false);
  });

  it('keeps Section 0 (u00) off the guided path, and soundLessons lists its lessons', () => {
    expect(buildPath(true).some((st) => st.kind === 'lesson' && st.lessonId.startsWith('u00.'))).toBe(false);
    expect(buildPath(false)[0]).toEqual({ kind: 'lesson', lessonId: 'u01.l1' });
    expect(soundLessons().map((l) => l.id)).toEqual(['u00.l1', 'u00.l2', 'u00.l3']);
  });

  it('puts the reading units before u01 only when includeSection0 is on (ADR 0025 §3)', () => {
    const reading = readingLessons().map((l) => l.id);
    expect(reading.slice(0, 4)).toEqual(['r01.l1', 'r01.l2', 'r01.l3', 'r01.l4']);
    const on = buildPath(true).map((st) => (st.kind === 'lesson' ? st.lessonId : st.kind));
    expect(on.slice(0, reading.length)).toEqual(reading);
    expect(on[reading.length]).toBe('u01.l1');
    expect(buildPath(false).some((st) => st.kind === 'lesson' && st.lessonId.startsWith('r'))).toBe(false);
  });

  it('serves the bundled course until packs are applied', () => {
    expect(course.units.map((u) => u.id)).toEqual(bundledUnitIds);
    expect(getUnit(firstId)).toBe(course.units[bundledUnitIds.indexOf(firstId)]);
    expect(applyPacks({ units: [] }).ignored).toEqual([]);
    expect(course).toBe(bundledCourse);
  });

  it('characterVoicesOf reads the unit flag of a lesson, checkpoint or unit test (ADR 0015 §1a)', () => {
    expect(characterVoicesOf(`${firstId}.l1`)).toBe(false);
    expect(characterVoicesOf(undefined)).toBe(false);
    expect(characterVoicesOf('review.2026-10-23')).toBe(false);
    applyPacks({ units: [newUnit(firstId, { characterVoices: true })] });
    expect(characterVoicesOf(`${firstId}.l1`)).toBe(true);
    expect(characterVoicesOf(`checkpoint.${firstId}`)).toBe(true);
    expect(characterVoicesOf(`unittest.${firstId}`)).toBe(true);
    // Every unit from u27 on has the flag; an earlier one may too (ADR 0015 §1c: u18 since 1.10.59).
    const unflagged = course.units.filter((u) => !u.characterVoices && /^u\d+$/.test(u.id) && Number(u.id.slice(1)) >= 27).map((u) => u.id);
    expect(unflagged).toEqual([]);
  });

  it('serves a downloaded unit through getUnit, getLesson, course and buildPath, and tells the listeners', () => {
    const edited = newUnit(firstId, { titleHe: 'כותרת חדשה' });
    const keep = edited.unit.lessonsData.map((l) => l.id);
    const listener = vi.fn();
    const off = onContentChanged(listener);

    const report = applyPacks({ units: [edited] });
    expect(report.used.units).toEqual([firstId]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getUnit(firstId)!.titleHe).toBe('כותרת חדשה');
    expect(course.units[bundledUnitIds.indexOf(firstId)]!.titleHe).toBe('כותרת חדשה');
    expect(course.units.map((u) => u.id)).toEqual(bundledUnitIds);
    expect(getLesson(keep[0]!)).toEqual(edited.unit.lessonsData[0]);
    expect(buildPath(true).filter((s) => s.kind === 'lesson' && keep.includes(s.lessonId))).toHaveLength(keep.length);
    expect(getUnit(bundledUnitIds[2]!)).toEqual(bundledCourse.units[2]);

    // applying nothing puts the bundle back (a rollback)
    applyPacks({ units: [] });
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getUnit(firstId)!.titleHe).toBe(bundledCourse.units[bundledUnitIds.indexOf(firstId)]!.titleHe);
    expect(course).toBe(bundledCourse);
    expect(buildPath(true)).toEqual(bundledSteps);

    off();
    applyPacks({ units: [edited] });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('does not tell the listeners when nothing changed', () => {
    const listener = vi.fn();
    const off = onContentChanged(listener);
    applyPacks({ units: [] });
    expect(listener).not.toHaveBeenCalled();
    off();
  });

  it('adds a unit the bundle does not have: the core pack puts it in the course, its pack gives it lessons, buildPath walks it', () => {
    const added = newUnit('u99');
    const core: CorePack = {
      packVersion: 1,
      version: 'next',
      characters: bundledCourse.characters,
      course: {
        ...clone(bundledCourse.course),
        sections: [
          ...clone(bundledCourse.course.sections),
          { ...clone(bundledCourse.course.sections[0]!), id: 99, units: [{ id: 'u99', titleHe: 'יחידה חדשה' }] },
        ],
      },
    };
    applyPacks({ core, units: [added] });
    expect(course.version).toBe('next');
    expect(course.units.map((u) => u.id)).toEqual([...bundledUnitIds, 'u99']);
    expect(getUnit('u99')).toBeDefined();
    expect(getLesson('u99.l1')).toBeDefined();
    const steps = buildPath(true);
    expect(steps.slice(-2)).toEqual([
      { kind: 'lesson', lessonId: 'u99.l1' },
      { kind: 'lesson', lessonId: 'u99.l2' },
    ]);
    expect(steps.length).toBe(bundledSteps.length + 2);
  });

  it('serves a downloaded lexicon through the `lexicon` export', () => {
    const [id, item] = Object.entries(bundledLexicon)[0]!;
    const edited = { ...item, he: ['מהשרת'] };
    applyPacks({ lexicon: { packVersion: 1, lexicon: { [id]: edited } }, units: [] });
    expect(lexicon[id]).toEqual(edited);
    // A downloaded lexicon may be older than the app: bundled items it does not have stay available.
    expect(Object.keys(lexicon).sort()).toEqual(Object.keys(bundledLexicon).sort());
    applyPacks({ units: [] });
    expect(lexicon).toBe(bundledLexicon);
  });

  it('resolves gendered Hebrew in downloaded content for the learner, also after the gender changes', () => {
    applyPacks({ units: [newUnit(firstId, { titleHe: 'אתה {מוכן|מוכנה}' })] });
    expect(getUnit(firstId)!.titleHe).toBe('אתה מוכן');
    setContentGender('f');
    expect(getUnit(firstId)!.titleHe).toBe('אתה מוכנה');
    applyPacks({ units: [newUnit(firstId, { titleHe: 'את {עסוק|עסוקה}' })] });
    expect(getUnit(firstId)!.titleHe).toBe('את עסוקה');
  });

  it('ignores packs it cannot read and keeps the bundle', () => {
    const report = applyPacks({ units: [{ packVersion: 2, unit: newUnit(firstId).unit }] });
    expect(report.ignored).toHaveLength(1);
    expect(course).toBe(bundledCourse);
  });

  it('keeps notifying the other listeners when one throws', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const bad = vi.fn(() => {
      throw new Error('boom');
    });
    const good = vi.fn();
    const offs = [onContentChanged(bad), onContentChanged(good)];
    applyPacks({ units: [newUnit(firstId)] });
    expect(bad).toHaveBeenCalled();
    expect(good).toHaveBeenCalled();
    offs.forEach((off) => off());
    warn.mockRestore();
  });
});
