import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import type { CourseBundle } from '@app/content-schema';

import { bundledUnitIds } from './content';
import { bundledSlots } from './packs/baseline';

/**
 * What the app binary bundles is `generated/content/app-course.json` (`pnpm build-content`; APP_BUNDLE=full is the whole
 * course, APP_BUNDLE=section1 only Section 0/1 units). Everything else works off `bundledUnitIds` and the pack loader.
 */
const read = (name: string): { text: string; course: CourseBundle } => {
  const text = readFileSync(fileURLToPath(new URL(`../../../../generated/content/${name}`, import.meta.url).href), 'utf8');
  return { text, course: JSON.parse(text) as CourseBundle };
};
const ids = (c: CourseBundle) => c.units.map((u) => u.id);

const app = read('app-course.json');
const whole = read('course.json');

describe('bundled scope', () => {
  it('bundledUnitIds are the units of app-course.json, in order', () => {
    expect(bundledUnitIds).toEqual(ids(app.course));
    expect(bundledUnitIds.length).toBeGreaterThan(0);
  });

  it('app-course.json is either course.json itself or its Section 0/1 units with everything else whole', () => {
    if (app.text === whole.text) return;
    const inSection1 = new Set(whole.course.course.sections.filter((s) => s.id <= 1).flatMap((s) => s.units.map((u) => u.id)));
    expect(ids(app.course)).toEqual(ids(whole.course).filter((id) => inSection1.has(id)));
    expect(ids(app.course).length).toBeLessThan(ids(whole.course).length);
    expect(app.course.lexicon).toEqual(whole.course.lexicon);
    expect(app.course.course).toEqual(whole.course.course);
    expect(app.course.characters).toEqual(whole.course.characters);
    expect(app.course.version).toBe(whole.course.version);
  });

  it('the pack baseline claims exactly the bundled units (the others are downloads)', () => {
    const slots = bundledSlots();
    expect(Object.keys(slots.units).sort()).toEqual([...bundledUnitIds].sort());
    for (const id of Object.keys(slots.audio)) expect(bundledUnitIds).toContain(id);
  });
});
