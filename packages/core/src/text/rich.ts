export type RichPart = { type: 'text' | 'ar' | 'b'; text: string };

const RICH = /\{(ar|b):([^{}|]*)\}/g;

/**
 * Inline markup in Hebrew content copy: `{ar:يا}` is Arabic (shown in the Arabic face), `{b:שם}` is emphasis.
 * Plain text without markup comes back as a single text part. No pipes inside: `{a|b}` is learner-gendered Hebrew (heG).
 */
export function splitRich(s: string): RichPart[] {
  const out: RichPart[] = [];
  let last = 0;
  for (const m of s.matchAll(RICH)) {
    if (m.index > last) out.push({ type: 'text', text: s.slice(last, m.index) });
    out.push({ type: m[1] as 'ar' | 'b', text: m[2]! });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ type: 'text', text: s.slice(last) });
  return out;
}

/** Any left-over French quotes or half-written markup: the validator rejects these in Hebrew copy. */
export const BAD_RICH_RE = /[«»]|\{(?:ar|b):[^}]*$|\{(?!ar:|b:)[^{}|]*:[^{}]*\}/;
export const stripRich = (s: string): string => splitRich(s).map((p) => p.text).join('');
