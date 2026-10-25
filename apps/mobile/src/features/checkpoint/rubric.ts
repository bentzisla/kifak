/**
 * A checkpoint rubric line before the attempt (ADR 0021 §4, amended 2026-10-25): its Arabic is what the learner must
 * say from memory, so the pre-screen hides it. Each `{ar:…}` becomes "…"; a run of them joined by "/" or a comma is one
 * "…"; a parenthesis or a trailing ": …" that held only Arabic goes.
 */
export function rubricWithoutArabic(line: string): string {
  return line
    .replace(/\{ar:[^{}]*\}/g, '…')
    .replace(/\s*\(\s*…(?:\s*[/,،]\s*…)*\s*\)/g, '')
    .replace(/…(?:\s*[/,،]\s*…)+/g, '…')
    .replace(/\s*:\s*…[!?.]?$/, '')
    .trim();
}

/** The completion line of an assessed checkpoint: how many answers came from memory and were checked. */
export function fromMemoryLine(c: { assessed: boolean; assessedLines?: number; fromMemory?: number }): string | undefined {
  if (!c.assessed || !c.assessedLines || c.fromMemory === undefined) return undefined;
  return `${c.fromMemory} מתוך ${c.assessedLines} תשובות נאמרו מהזיכרון ונבדקו`;
}
