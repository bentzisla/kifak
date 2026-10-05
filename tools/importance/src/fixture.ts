import type { CourseBundle, Exercise, LexiconItem } from '@app/content-schema';

/** Tiny hand-built bundles for the scorer tests. Not valid course content: only the fields the tool reads. */

type Bundle = Pick<CourseBundle, 'lexicon' | 'units'>;

export function item(id: string, ar: string, introducedIn: string, extra: Partial<LexiconItem> = {}): LexiconItem {
  const kind = ({ w: 'word', c: 'chunk', f: 'frame', g: 'grammar' } as const)[id[0] as 'w' | 'c' | 'f' | 'g'];
  return {
    id,
    kind,
    text: { ar, heTranslit: 'x' },
    he: [`he ${id}`],
    audio: [],
    introducedIn,
    reviewStatus: 'draft',
    ...extra,
  };
}

export const intro = (id: string): Exercise => ({ kind: 'intro_card', item: id });
export const speak = (ar: string): Exercise => ({ kind: 'speak', target: { ar, heTranslit: 'x' } });
export const read = (ar: string): Exercise => ({ kind: 'read_select', prompt: { ar, heTranslit: 'x' }, options: ['a', 'b'], answer: 0 });

export function unit(
  id: string,
  lessons: Record<string, Exercise[]>,
  checkpoint?: Exercise & { kind: 'dialogue' },
): Bundle['units'][number] {
  return {
    id,
    section: 1,
    titleHe: id,
    goalHe: id,
    frames: [],
    newItems: [],
    lessons: Object.keys(lessons),
    ...(checkpoint ? { checkpoint: { promptHe: 'x', rubricHe: [], turns: checkpoint.lines } } : {}),
    lessonsData: Object.entries(lessons).map(([key, exercises]) => ({
      id: `${id}.${key}`,
      type: 'intro' as const,
      newItems: [],
      reviewItems: [],
      exercises,
    })),
  };
}

export function bundle(items: LexiconItem[], units: Bundle['units']): Bundle {
  return { lexicon: Object.fromEntries(items.map((i) => [i.id, i])), units };
}
