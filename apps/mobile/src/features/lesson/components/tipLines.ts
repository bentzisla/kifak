const MARKER = /(\{(?:ar|b):[^}]*\})/;

/**
 * Hand-written lines stay as they are; a long one-paragraph body is split into one sentence per line. A sentence end inside
 * a `{ar:…}` / `{b:…}` span never splits it: `{ar:ما فهمت. كمان مرّة}` is one span (Ben's report 2026-10-25, u08.l6, where
 * the split left both halves as raw markup).
 */
export function tipLines(text: string): string[] {
  if (text.includes('\n')) return noteLines(text);
  const lines: string[] = [''];
  for (const part of text.split(MARKER)) {
    if (MARKER.test(part) && part.startsWith('{')) {
      lines[lines.length - 1] += part;
      continue;
    }
    const pieces = part.split(/(?<=[.?!])\s+(?=\S)/);
    lines[lines.length - 1] += pieces[0];
    lines.push(...pieces.slice(1));
    // A sentence that ends right before the next span: the span starts a new line.
    if (/[.?!]\s+$/.test(part)) lines.push('');
  }
  return lines.map((l) => l.trim()).filter(Boolean);
}

/** The author's own lines and no more: the "למה?" note after an answer keeps a one-paragraph text as one line. */
export function noteLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

/** True when one of the author's lines is a list item ("- "), which is drawn with a bullet. */
export function hasListItems(text: string): boolean {
  return noteLines(text).some((l) => l.startsWith('- '));
}
