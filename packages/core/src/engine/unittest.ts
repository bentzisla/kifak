/** Ids of the synthetic unit-test lessons (ADR 0008 §6, built by `buildUnitTest` in progress/testout). */
export const UNIT_TEST_LESSON_PREFIX = 'unittest.';

export function unitTestLessonId(unitId: string): string {
  return `${UNIT_TEST_LESSON_PREFIX}${unitId}`;
}

/** True for the synthetic lessons built by `buildUnitTest`. */
export function isUnitTestLessonId(id: string): boolean {
  return id.startsWith(UNIT_TEST_LESSON_PREFIX);
}

/** `unittest.u12` -> `u12`; undefined for anything else (or an empty or dotted unit part). */
export function unitIdOfUnitTest(id: string): string | undefined {
  if (!isUnitTestLessonId(id)) return undefined;
  const unitId = id.slice(UNIT_TEST_LESSON_PREFIX.length);
  return /^[^.\s]+$/.test(unitId) ? unitId : undefined;
}
