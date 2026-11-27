import { I18nManager, Platform } from 'react-native';

/**
 * Direction helpers. The UI is Hebrew RTL, but on a first native launch `forceRTL` has not taken effect yet
 * (I18nManager.isRTL false), so rows that must start at the RIGHT edge are made explicit instead of relying on
 * `row`. On web the root layout sets `dir="rtl"` on <html>, which CSS flex already honours, so web counts as RTL.
 * (docs/03-design-system.md §9.3: first tile = rightmost.)
 */
const isRtl = Platform.OS === 'web' ? true : I18nManager.isRTL;
export const rowFromRight: 'row' | 'row-reverse' = isRtl ? 'row' : 'row-reverse';
/** `alignItems` value that aligns to the start (right) edge. */
export const alignStart: 'flex-start' | 'flex-end' = isRtl ? 'flex-start' : 'flex-end';
/**
 * `textAlign` for text that starts at the RIGHT edge. React Native swaps `left` and `right` under an RTL layout, so once
 * `forceRTL` is active `'right'` is drawn at the LEFT edge on Android (a learner report: the u22 story text hugged the
 * left). There the natural alignment (`auto`: right for Hebrew and Arabic) is used; the web, and a first launch before
 * `forceRTL` takes effect (an LTR layout), keep a plain `'right'`.
 */
export const textAlignStart: 'auto' | 'right' = Platform.OS !== 'web' && I18nManager.isRTL ? 'auto' : 'right';

/**
 * The style key of a bubble's bottom corner on a PHYSICAL side (the "tail" corner next to the speaker's portrait). Android
 * swaps left and right under `forceRTL`, so there the logical start/end key is used (start = right); the web and an LTR
 * first launch draw left and right as written.
 */
export function bottomCorner(side: 'right' | 'left'): 'borderBottomRightRadius' | 'borderBottomLeftRadius' | 'borderBottomStartRadius' | 'borderBottomEndRadius' {
  if (Platform.OS !== 'web' && I18nManager.isRTL) return side === 'right' ? 'borderBottomStartRadius' : 'borderBottomEndRadius';
  return side === 'right' ? 'borderBottomRightRadius' : 'borderBottomLeftRadius';
}

/** The top-corner twin of `bottomCorner` (a speech bubble whose tail is at the top, beside the portrait). */
export function topCorner(side: 'right' | 'left'): 'borderTopRightRadius' | 'borderTopLeftRadius' | 'borderTopStartRadius' | 'borderTopEndRadius' {
  if (Platform.OS !== 'web' && I18nManager.isRTL) return side === 'right' ? 'borderTopStartRadius' : 'borderTopEndRadius';
  return side === 'right' ? 'borderTopRightRadius' : 'borderTopLeftRadius';
}

/**
 * The style key that places an absolutely positioned view at the END (left) edge of the Hebrew layout. The web and an LTR
 * first launch draw `left` as written; a native RTL layout swaps it, so there the logical `end` is used (end = left).
 */
export const endEdge: 'left' | 'end' = Platform.OS !== 'web' && I18nManager.isRTL ? 'end' : 'left';
/** The padding key on the END (left) side of the Hebrew layout, by the same rule as `endEdge`. */
export const endPadding: 'paddingLeft' | 'paddingEnd' = endEdge === 'left' ? 'paddingLeft' : 'paddingEnd';
/** The margin on the end side, as `endPadding`. */
export const endMargin: 'marginLeft' | 'marginEnd' = endEdge === 'left' ? 'marginLeft' : 'marginEnd';
/** The opposite of `endEdge`: the right side in Hebrew, where a row starts. */
export const startEdge: 'right' | 'start' = endEdge === 'left' ? 'right' : 'start';
/** The margin on the start (right) side, as `endMargin`. */
export const startMargin: 'marginRight' | 'marginStart' = endEdge === 'left' ? 'marginRight' : 'marginStart';
/** The padding on the start (right) side, as `endPadding`. */
export const startPadding: 'paddingRight' | 'paddingStart' = endEdge === 'left' ? 'paddingRight' : 'paddingStart';
