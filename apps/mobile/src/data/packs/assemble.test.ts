import type { CourseBundle } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { assembleCourse, assembleCourseWithReport } from './assemble';
import { makeBundle } from './testing/fixtures';
import { SUPPORTED_SCHEMA_VERSION, type CorePack, type LexiconPack, type UnitPack } from './types';

const bundled = makeBundle({ version: 'bundled', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']], lexiconNote: 'old' });

const deepFreeze = <T>(o: T): T => {
  if (o && typeof o === 'object') for (const v of Object.values(o)) deepFreeze(v);
  return Object.freeze(o);
};

const unitPack = (b: CourseBundle, id: string, packVersion = 1): UnitPack => ({ packVersion, unit: b.units.find((u) => u.id === id)! });
const corePack = (b: CourseBundle, packVersion = 1): CorePack => ({ packVersion, course: b.course, characters: b.characters, version: b.version });
const lexiconPack = (b: CourseBundle, packVersion = 1): LexiconPack => ({ packVersion, lexicon: b.lexicon });
const ids = (b: CourseBundle) => b.units.map((u) => u.id);
const lessonNote = (b: CourseBundle, id: string) => (b.units.find((u) => u.id === id)!.lessonsData[0] as unknown as { note: string }).note;

describe('assembleCourse', () => {
  it('returns the bundled course itself when there is nothing downloaded', () => {
    expect(assembleCourse(bundled, { units: [] })).toBe(bundled);
    expect(assembleCourseWithReport(bundled, { units: [] }).ignored).toEqual([]);
  });

  it('replaces a unit and keeps the others as they are', () => {
    const server = makeBundle({ version: 'bundled', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']], edited: ['u02'] });
    const out = assembleCourse(bundled, { units: [unitPack(server, 'u02')] });
    expect(ids(out)).toEqual(['u01', 'u02', 'u03']);
    expect(lessonNote(out, 'u02')).toBe('edited');
    expect(out.units[0]).toBe(bundled.units[0]);
    expect(out.units[2]).toBe(bundled.units[2]);
    expect(out.lexicon).toBe(bundled.lexicon);
    expect(out.course).toBe(bundled.course);
  });

  it('adds a unit the bundle does not have, at its place in the course order of the downloaded core', () => {
    const server = makeBundle({ version: 'new', units: ['u01', 'u02', 'u03', 'u04'], sections: [['u01', 'u02'], ['u03', 'u04']] });
    const out = assembleCourse(bundled, { core: corePack(server), units: [unitPack(server, 'u04')] });
    expect(ids(out)).toEqual(['u01', 'u02', 'u03', 'u04']);
    expect(out.course.sections.flatMap((s) => s.units.map((u) => u.id))).toEqual(['u01', 'u02', 'u03', 'u04']);
  });

  it('keeps course order whatever the order the packs were loaded in', () => {
    const server = makeBundle({ version: 'new', units: ['u00', 'u01', 'u02', 'u03'], sections: [['u00', 'u01'], ['u02', 'u03']], edited: ['u00', 'u03'] });
    const out = assembleCourse(bundled, { core: corePack(server), units: [unitPack(server, 'u03'), unitPack(server, 'u00')] });
    expect(ids(out)).toEqual(['u00', 'u01', 'u02', 'u03']);
    expect(lessonNote(out, 'u00')).toBe('edited');
    expect(lessonNote(out, 'u03')).toBe('edited');
  });

  it('puts a unit that no section lists after the listed ones', () => {
    const server = makeBundle({ version: 'x', units: ['u01', 'u02', 'u03', 'u09'], sections: [['u01', 'u02', 'u03']] });
    const out = assembleCourse(bundled, { units: [unitPack(server, 'u09')] });
    expect(ids(out)).toEqual(['u01', 'u02', 'u03', 'u09']);
  });

  it('replaces course, characters and version with the downloaded core', () => {
    const server = makeBundle({ version: 'v2', units: ['u01'], sections: [['u03', 'u01']], courseNote: 'n' });
    const out = assembleCourse(bundled, { core: corePack(server), units: [] });
    expect(out.version).toBe('v2');
    expect(out.course).toBe(server.course);
    expect(out.characters).toBe(server.characters);
    // units are re-ordered by the new course
    expect(ids(out)).toEqual(['u03', 'u01', 'u02']);
    expect(out.lexicon).toBe(bundled.lexicon);
  });

  it('keeps bundled items that an older downloaded lexicon does not have', () => {
    const older = makeBundle({ units: ['u01'], lexiconNote: 'server' });
    const newer = { ...bundled, lexicon: { ...bundled.lexicon, 'w.only_in_app': { ...Object.values(bundled.lexicon)[0]!, id: 'w.only_in_app' } } };
    const out = assembleCourse(newer, { lexicon: lexiconPack(older), units: [] });
    expect(out.lexicon['w.only_in_app']).toBe(newer.lexicon['w.only_in_app']);
    for (const [id, item] of Object.entries(older.lexicon)) expect(out.lexicon[id]).toBe(item); // the downloaded item wins where both have it
  });

  it('replaces the lexicon with the downloaded one', () => {
    const server = makeBundle({ units: ['u01', 'u02', 'u03'], lexiconNote: 'new' });
    const out = assembleCourse(bundled, { lexicon: lexiconPack(server), units: [] });
    expect(out.lexicon).toBe(server.lexicon);
    expect(out.units).toEqual(bundled.units);
    expect(out.version).toBe('bundled');
  });

  it('does not mutate its inputs', () => {
    const b = deepFreeze(makeBundle({ units: ['u01', 'u02'] }));
    const server = deepFreeze(makeBundle({ version: 'n', units: ['u01', 'u02', 'u03'], edited: ['u01'] }));
    const packs = deepFreeze({ core: corePack(server), lexicon: lexiconPack(server), units: [unitPack(server, 'u01'), unitPack(server, 'u03')] });
    expect(() => assembleCourse(b, packs)).not.toThrow();
  });

  describe('version guard', () => {
    const server = makeBundle({ version: 'new', units: ['u01', 'u02', 'u03', 'u04'], sections: [['u01', 'u02', 'u03', 'u04']], edited: ['u01', 'u04'] });

    it('ignores a pack whose packVersion is newer than the app understands, and says why', () => {
      const report = assembleCourseWithReport(bundled, {
        core: corePack(server, 2),
        lexicon: lexiconPack(server, 2),
        units: [unitPack(server, 'u01', 2), unitPack(server, 'u04', 1)],
      });
      expect(report.bundle.version).toBe('bundled');
      expect(report.bundle.lexicon).toBe(bundled.lexicon);
      expect(lessonNote(report.bundle, 'u01')).toBe('');
      expect(ids(report.bundle)).toEqual(['u01', 'u02', 'u03', 'u04']); // the valid u04 pack still counts (it is listed after, no section has it)
      expect(report.used).toEqual({ core: false, lexicon: false, units: ['u04'] });
      expect(report.ignored.map((i) => i.pack)).toEqual(['core', 'lexicon', 'unit:u01']);
      for (const i of report.ignored) expect(i.reason).toMatch(/packVersion 2 is newer than this app understands \(1\)/);
    });

    it('ignores every pack when the manifest schemaVersion is newer', () => {
      const report = assembleCourseWithReport(bundled, { core: corePack(server), lexicon: lexiconPack(server), units: [unitPack(server, 'u04')], schemaVersion: SUPPORTED_SCHEMA_VERSION + 1 });
      expect(report.bundle).toBe(bundled);
      expect(report.ignored).toHaveLength(1);
      expect(report.ignored[0]!.reason).toContain(`schemaVersion ${SUPPORTED_SCHEMA_VERSION + 1} is newer than this app understands (${SUPPORTED_SCHEMA_VERSION})`);
    });

    it('accepts the current schemaVersion', () => {
      const report = assembleCourseWithReport(bundled, { units: [unitPack(server, 'u01')], schemaVersion: SUPPORTED_SCHEMA_VERSION });
      expect(report.ignored).toEqual([]);
      expect(lessonNote(report.bundle, 'u01')).toBe('edited');
    });

    it('ignores packs of the wrong shape or without a packVersion instead of failing', () => {
      const report = assembleCourseWithReport(bundled, {
        core: { packVersion: 1, version: 3 } as unknown as CorePack,
        lexicon: { packVersion: 1 } as unknown as LexiconPack,
        units: [
          { packVersion: 1, unit: { id: 'u01' } } as unknown as UnitPack,
          { unit: server.units[0] } as unknown as UnitPack,
          null as unknown as UnitPack,
        ],
      });
      expect(report.bundle).toBe(bundled);
      expect(report.ignored.map((i) => i.pack)).toEqual(['core', 'lexicon', 'unit:u01', 'unit:u01', 'unit:?']);
    });
  });
});

describe('assembleCourseWithReport: exercise kinds the app does not know', () => {
  it('leaves a unit with a future exercise kind out and keeps the bundled unit', () => {
    const server = makeBundle({ version: 'bundled', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']], edited: ['u02'] });
    const pack = unitPack(server, 'u02');
    (pack.unit.lessonsData[0] as unknown as { exercises: unknown[] }).exercises = [{ id: 'x', kind: 'some_future_kind' }];
    const report = assembleCourseWithReport(bundled, { units: [pack, unitPack(server, 'u03')] });
    expect(report.ignored).toEqual([{ pack: 'unit:u02', reason: expect.stringContaining('some_future_kind') }]);
    expect(report.used.units).toEqual(['u03']);
    expect(report.bundle.units.find((u) => u.id === 'u02')).toBe(bundled.units[1]);
  });

  it('holds extension lessons (ADR 0035 §3) to the same rule', () => {
    const server = makeBundle({ version: 'bundled', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']], edited: ['u02'] });
    const pack = unitPack(server, 'u02');
    const extra = { ...(pack.unit.lessonsData[0] as object), id: 'u02.l9', exercises: [{ id: 'x', kind: 'some_future_kind' }] };
    pack.unit = { ...pack.unit, extrasData: [extra as never] };
    const report = assembleCourseWithReport(bundled, { units: [pack] });
    expect(report.ignored).toEqual([{ pack: 'unit:u02', reason: expect.stringContaining('some_future_kind') }]);
  });

  it('accepts a unit whose exercises are all known kinds', () => {
    const server = makeBundle({ version: 'bundled', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']], edited: ['u02'] });
    const pack = unitPack(server, 'u02');
    (pack.unit.lessonsData[0] as unknown as { exercises: unknown[] }).exercises = [{ id: 'x', kind: 'story' }];
    expect(assembleCourseWithReport(bundled, { units: [pack] }).used.units).toEqual(['u02']);
  });
});

describe('assembleCourseWithReport: speaking goals (ADR 0036 §2)', () => {
  const goal = (id: string) => ({ id, level: 'A1' as const, he: 'לברך', units: ['u01'], say: ['w.x'] });
  const withGoals = { ...bundled, speakingGoals: [goal('a1.bundled')] };

  it('takes the goals of a downloaded core', () => {
    const server = makeBundle({ version: 'v2', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']] });
    const out = assembleCourse(withGoals, { core: { ...corePack(server), speakingGoals: [goal('a1.server')] }, units: [] });
    expect(out.speakingGoals?.map((g) => g.id)).toEqual(['a1.server']);
  });

  it('keeps the bundled goals when the core has none, or nothing replaces the core', () => {
    const server = makeBundle({ version: 'v2', units: ['u01', 'u02', 'u03'], sections: [['u01', 'u02'], ['u03']], edited: ['u02'] });
    expect(assembleCourse(withGoals, { core: corePack(server), units: [] }).speakingGoals?.map((g) => g.id)).toEqual(['a1.bundled']);
    expect(assembleCourse(withGoals, { units: [unitPack(server, 'u02')] }).speakingGoals?.map((g) => g.id)).toEqual(['a1.bundled']);
  });
});
