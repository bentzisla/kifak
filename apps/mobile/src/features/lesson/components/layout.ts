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
