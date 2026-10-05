/**
 * heTranslit vs auto-transliterator comparison (docs/05 §3, docs/04 §4).
 * Severity is decided by the caller (warning in v1).
 */
import { arabicToHebrew, normalizeTranslit } from '../translit/index.mjs';

/**
 * Walk a content tree; call onMismatch(where, ar, expected, got) for each ArText
 * whose heTranslit does not match after normalizeTranslit.
 * Skips msaContrast trees and nodes with translitOverride: true.
 */
export function checkTranslitTree(node, where, onMismatch) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => checkTranslitTree(v, `${where}[${i}]`, onMismatch));
    return;
  }
  if (!node || typeof node !== 'object') return;

  if (node.translitOverride === true) {
    // Still walk children except this node's own ar/heTranslit pair
    for (const [k, v] of Object.entries(node)) {
      if (k === 'msaContrast' || k === 'ar' || k === 'heTranslit' || k === 'arVocalized') continue;
      checkTranslitTree(v, where ? `${where}.${k}` : k, onMismatch);
    }
    return;
  }

  // Only Arabic-script text is checkable (a Latin chat-spelling "b7kiiki" is not).
  if (typeof node.ar === 'string' && typeof node.heTranslit === 'string' && /[ء-ي]/.test(node.ar)) {
    const expectedRaw = arabicToHebrew(node.ar, { vocalized: node.arVocalized });
    const expected = normalizeTranslit(expectedRaw);
    const got = normalizeTranslit(node.heTranslit);
    // Skip empty / blank-only frames after normalize
    if (expected && got && expected !== got) {
      onMismatch(where, node.ar, expected, got);
    }
  }

  for (const [k, v] of Object.entries(node)) {
    if (k === 'msaContrast') continue;
    checkTranslitTree(v, where ? `${where}.${k}` : k, onMismatch);
  }
}
