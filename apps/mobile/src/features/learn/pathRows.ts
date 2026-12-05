import { extensionAnchors, type ExtensionProgress, type GoalProgress, type LineLevel, type LineStation } from '@app/core';

/*
 * The Path tab's line (ADR 0036) as an ordered list of rows: the levels' stations, the units of an open level, each speaking
 * goal right after the last unit it names, a section's refresh after its last unit, the extension lessons of a level in
 * the path after the goal their unit leads to, and the spur of a level whose extension words are beside the path. Each row
 * knows whether it is behind the learner (the line is solid), at the frontier (the unit of the next step) or ahead (dashed).
 */

export type RowPhase = 'behind' | 'frontier' | 'ahead';

export type PathRow =
  | { kind: 'station'; key: string; station: LineStation; open: boolean; phase: RowPhase }
  | { kind: 'unit'; key: string; unitId: string; phase: RowPhase }
  | { kind: 'goal'; key: string; goal: GoalProgress; phase: RowPhase }
  | { kind: 'refresh'; key: string; sectionId: number; phase: RowPhase }
  | { kind: 'extras'; key: string; level: LineLevel; unitId: string; lessons: ExtensionProgress[]; phase: RowPhase }
  | { kind: 'spur'; key: string; level: LineLevel; phase: RowPhase };

export type PathRowsInput = {
  stations: readonly LineStation[];
  goals: readonly GoalProgress[];
  extensions: readonly ExtensionProgress[];
  /** Unit ids in course order (where a goal or an extension lesson sits). */
  unitOrder: readonly string[];
  /** The levels whose extension lessons the learner put in the path (ADR 0036 §6). */
  inPath: ReadonlySet<LineLevel>;
  /** A section's last unit -> the section, for the sections that have lessons (the section refresh, ADR 0009 §3). */
  sectionEnds: ReadonlyMap<string, number>;
  /** The unit of the path's next step; undefined when the path is finished. */
  frontierUnit: string | undefined;
  /** Units that have lessons. A unit not written yet is ahead even on a finished path. */
  writtenUnits: ReadonlySet<string>;
  /** Levels the learner opened (true) or folded (false) by hand; the current level is always open. */
  toggled: ReadonlyMap<LineLevel, boolean>;
};

/** Splits a list of extension lessons by unit, keeping their order. */
function byUnit(lessons: readonly ExtensionProgress[]): { unitId: string; lessons: ExtensionProgress[] }[] {
  const out: { unitId: string; lessons: ExtensionProgress[] }[] = [];
  for (const l of lessons) {
    const last = out.at(-1);
    if (last?.unitId === l.unitId) last.lessons.push(l);
    else out.push({ unitId: l.unitId, lessons: [l] });
  }
  return out;
}

export function pathRows(input: PathRowsInput): PathRow[] {
  const rows: PathRow[] = [];
  let phase: RowPhase = 'behind';
  const goalsAfter = new Map<string, GoalProgress[]>();
  for (const g of input.goals) {
    const list = goalsAfter.get(g.lastUnit);
    if (list) list.push(g);
    else goalsAfter.set(g.lastUnit, [g]);
  }

  for (const station of input.stations) {
    const { level } = station;
    const mine = input.extensions.filter((e) => e.level === level);
    const inPath = input.inPath.has(level);
    // A finished level opens by itself while it holds a lesson Continue plays: a catch-up lesson (ADR 0023), or an open
    // extension lesson of a level in the path (ADR 0036 §6).
    const holdsNext = station.hasCatchUp || (inPath && mine.some((e) => e.state === 'open'));
    const open = station.state === 'current' || (input.toggled.get(level) ?? (station.state === 'done' && holdsNext));
    rows.push({ kind: 'station', key: `station:${level}`, station, open, phase });

    if (open) {
      const anchors = inPath ? extensionAnchors(mine, input.goals, input.unitOrder) : new Map<string, ExtensionProgress[]>();
      const extrasRows = (key: string) =>
        byUnit(anchors.get(key) ?? []).forEach((group) =>
          rows.push({ kind: 'extras', key: `extras:${key}:${group.unitId}`, level, unitId: group.unitId, lessons: group.lessons, phase }),
        );
      for (const unitId of station.units) {
        if (!input.writtenUnits.has(unitId) && phase === 'behind') phase = 'ahead';
        if (unitId === input.frontierUnit) {
          rows.push({ kind: 'unit', key: `unit:${unitId}`, unitId, phase: 'frontier' });
          phase = 'ahead';
        } else {
          rows.push({ kind: 'unit', key: `unit:${unitId}`, unitId, phase });
        }
        const unitGoals = goalsAfter.get(unitId) ?? [];
        for (const g of unitGoals) rows.push({ kind: 'goal', key: `goal:${g.goal.id}`, goal: g, phase });
        const sectionId = input.sectionEnds.get(unitId);
        if (sectionId !== undefined) rows.push({ kind: 'refresh', key: `refresh:${sectionId}`, sectionId, phase });
        for (const g of unitGoals) extrasRows(`goal:${g.goal.id}`);
        extrasRows(`unit:${unitId}`);
      }
    }

    if (mine.length > 0 && !inPath && (open || station.state === 'done')) rows.push({ kind: 'spur', key: `spur:${level}`, level, phase });
  }
  return rows;
}
