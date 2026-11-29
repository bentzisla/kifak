import type { ArText } from '@app/content-schema';
import { splitRich } from '@app/core';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, fonts, inlineArabicFontSize, lineHeightWithInlineArabic, space, type, useTheme } from '@/ui';

import { translitFollows } from '../inlineTranslit';
import { explanationTranslit } from '../text';
import { rowFromRight } from './layout';
import { tipLines } from './tipLines';
import { useSectionTranslit } from './useTranslitFade';
import { GlossWord } from './WordGloss';

/** The transliteration of an Arabic run quoted in Hebrew copy, or nothing (transliteration off, a lone letter). */
export type RunTranslit = (run: string) => string | undefined;

/**
 * Transliteration for the Arabic quoted in an explanation, following the learner's setting like a tile does
 * (`useSectionTranslit`): `showTranslit` is what the screen resolved, the store's setting when not given. `context` is
 * the exercise's own Arabic, whose authored transliteration wins.
 */
export function useRunTranslit(showTranslit?: boolean, context?: readonly ArText[]): RunTranslit | undefined {
  const pref = useAppStore((s) => s.prefs.translit);
  const gender = useAppStore((s) => s.prefs.addressGender) ?? 'm';
  const on = useSectionTranslit(showTranslit ?? pref ?? true);
  return useMemo(() => (on ? (run: string) => explanationTranslit(run, gender, context) : undefined), [on, gender, context]);
}

/** Right-to-left mark: forces the paragraph direction to RTL even when the line starts with Arabic. */
export const RLM = '\u200f';

const MARKER = /(\{(?:ar|b):[^}]*\})/;
const ARABIC_RUN = /[؀-ۿ]+(?:[ ]+[؀-ۿ]+)*/g;

/** Wraps bare Arabic runs in `{ar:…}` so each keeps its own direction; existing markers are left alone. */
export function markArabic(s: string): string {
  return s
    .split(MARKER)
    .map((part) => (part.startsWith('{') && MARKER.test(part) ? part : part.replace(ARABIC_RUN, (m) => `{ar:${m}}`)))
    .join('');
}


/**
 * Tip body text: one line per sentence; a line starting with "- " is a list item (bullet on the right edge).
 * Arabic is marked `{ar:…}` (added automatically when missing) so each run keeps its own direction.
 * Inside a lesson, those Arabic words open a gloss; outside one they stay inline.
 */
/**
 * One line of Hebrew copy with `{ar:…}` / `{b:…}` markup. `{ar:…}` words are tappable inside a lesson (elsewhere they stay
 * inline Arabic), and each Arabic run is followed by its transliteration in brackets when `translit` gives one (Ben's
 * report 2026-11-03: an explanation in Arabic alone is lost on a learner who does not read the script), unless the copy
 * already gives it in brackets right after the run (`translitFollows`).
 */
export function RichLine({
  line,
  variant,
  color,
  translit,
  style,
}: {
  line: string;
  variant: 'heBody' | 'heSmall';
  color?: string;
  translit?: RunTranslit;
  /** The type in place of the variant's (a heading drawn with RichLine). */
  style?: { fontFamily: string; fontSize: number; lineHeight: number };
}) {
  const { theme } = useTheme();
  const ui = style ?? type[variant];
  const textColor = (color && theme.colors[color as keyof typeof theme.colors]) || theme.colors.text;
  const parts = splitRich(line);
  // Inline Arabic follows the shared rule (`ui/inlineArabic.ts`): its own size, and room for it in the line.
  const arSize = inlineArabicFontSize(ui.fontSize);
  const lineHeight = parts.some((p) => p.type === 'ar') ? lineHeightWithInlineArabic(ui.fontSize, ui.lineHeight) : ui.lineHeight;
  return (
    <Text style={[styles.text, { fontFamily: ui.fontFamily, fontSize: ui.fontSize, lineHeight, color: textColor, writingDirection: 'rtl' }]}>
      {parts.map((p, i) => {
        if (p.type === 'b') {
          return (
            <Text key={i} style={{ fontFamily: fonts.fontUi[700] }}>
              {p.text}
            </Text>
          );
        }
        if (p.type !== 'ar') return <Text key={i}>{p.text}</Text>;
        const ws = p.text.split(/\s+/).filter(Boolean);
        // The copy's own "(תעתיק)" right after the Arabic stands alone, so the word is not transliterated twice.
        const tr = translitFollows(parts, i) ? undefined : translit?.(p.text);
        return (
          <Text key={i}>
            {ws.map((w, j) => (
              <Text key={j}>
                {j > 0 ? ' ' : ''}
                <GlossWord
                  token={w}
                  quiet
                  style={{ fontFamily: type.arS.fontFamily, fontSize: arSize, lineHeight, color: textColor, writingDirection: 'rtl' }}
                />
              </Text>
            ))}
            {tr ? (
              <Text testID="inline-translit" style={{ fontFamily: type.trS.fontFamily, color: theme.colors.textSecondary }}>
                {` (${tr})`}
              </Text>
            ) : null}
          </Text>
        );
      })}
    </Text>
  );
}

export function TipBody({
  text,
  variant = 'heBody',
  color,
  relaxed,
  context,
}: {
  text: string;
  variant?: 'heBody' | 'heSmall';
  color?: string;
  /** More air between lines, for a full-screen card. */
  relaxed?: boolean;
  /** The card's own Arabic (its examples), whose transliteration wins for the Arabic quoted in the text. Memoized. */
  context?: readonly ArText[];
}) {
  const translit = useRunTranslit(undefined, context);
  return (
    <View style={[styles.wrap, relaxed && styles.relaxed]}>
      <RichLines lines={tipLines(text)} variant={variant} color={color} translit={translit} />
    </View>
  );
}

/**
 * Lines of Hebrew copy, one `RichLine` each, as children of the caller's view: a line starting with "- " is a list item
 * (bullet on the right edge), the same in a tip card and in the "למה?" note after an answer.
 */
export function RichLines({
  lines,
  variant,
  color,
  translit,
  style,
}: {
  lines: readonly string[];
  variant: 'heBody' | 'heSmall';
  color?: string;
  translit?: RunTranslit;
  /** The type in place of the variant's, for every line and its bullet (the deep lesson's tutor text). */
  style?: { fontFamily: string; fontSize: number; lineHeight: number };
}) {
  return (
    <>
      {lines.map((raw, i) => {
        const item = raw.startsWith('- ');
        const line = RLM + markArabic(item ? raw.slice(2) : raw);
        if (!item) return <RichLine key={i} line={line} variant={variant} color={color} translit={translit} style={style} />;
        return (
          <View key={i} style={styles.item}>
            <AppText variant={variant} color="primary" style={style && { fontSize: style.fontSize, lineHeight: style.lineHeight }}>
              •
            </AppText>
            <View style={{ flex: 1 }}>
              <RichLine line={line} variant={variant} color={color} translit={translit} style={style} />
            </View>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2, alignSelf: 'stretch' },
  relaxed: { gap: space.s4 },
  item: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: space.s2 },
  text: { textAlign: 'auto' },
});
