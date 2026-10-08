export type GroupMode = 'unit' | 'abc';

export type WordSection<T> = {
  /** `u05`; undefined for the flat A-B list and for items whose unit is unknown. */
  unitId: string | undefined;
  rows: T[];
};

type Groupable = { he: string; ar: string; unitId: string | undefined; order: number };

/** `u07` -> 7. */
export function unitNumber(unitId: string): number | undefined {
  const m = /^u(\d+)$/i.exec(unitId);
  return m ? Number(m[1]) : undefined;
}

/**
 * By unit: one section per unit in path order, rows in the order their lessons come. A-B: one flat section sorted by
 * Hebrew (by Arabic when the Arabic side is shown first).
 */
export function groupWords<T extends Groupable>(rows: readonly T[], mode: GroupMode, arabicFirst = false): WordSection<T>[] {
  if (rows.length === 0) return [];
  if (mode === 'abc') {
    const key = (r: T) => (arabicFirst ? r.ar : r.he);
    const locale = arabicFirst ? 'ar' : 'he';
    return [{ unitId: undefined, rows: [...rows].sort((a, b) => key(a).localeCompare(key(b), locale)) }];
  }
  const byUnit = new Map<string | undefined, T[]>();
  for (const row of [...rows].sort((a, b) => a.order - b.order)) {
    const list = byUnit.get(row.unitId);
    if (list) list.push(row);
    else byUnit.set(row.unitId, [row]);
  }
  return [...byUnit].map(([unitId, list]) => ({ unitId, rows: list }));
}
