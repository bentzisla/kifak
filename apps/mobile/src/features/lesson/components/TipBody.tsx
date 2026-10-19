import { splitRich } from '@app/core';
import { StyleSheet, Text, View } from 'react-native';

import { AppText, arabicFaceScale, fonts, inlineArabicFontSize, lineHeightWithInlineArabic, space, type, useTheme } from '@/ui';

import { rowFromRight } from './layout';
import { GlossWord } from './WordGloss';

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

/** Hand-written lines stay as they are; a long one-paragraph body is split into one sentence per line. */
export function tipLines(text: string): string[] {
  const lines = text.includes('\n') ? text.split('\n') : text.split(/(?<=[.?!])\s+(?=\S)/);
  return lines.map((l) => l.trim()).filter(Boolean);
}

/**
 * Tip body text: one line per sentence; a line starting with "- " is a list item (bullet on the right edge).
 * Arabic is marked `{ar:…}` (added automatically when missing) so each run keeps its own direction.
 * Inside a lesson, those Arabic words open a gloss; outside one they stay inline.
 */
/** One tip line. `{ar:…}` words are tappable inside a lesson; elsewhere they stay inline Arabic. */
function RichLine({ line, variant, color }: { line: string; variant: 'heBody' | 'heSmall'; color?: string }) {
  const { theme } = useTheme();
  const ui = type[variant];
  const textColor = (color && theme.colors[color as keyof typeof theme.colors]) || theme.colors.text;
  const parts = splitRich(line);
  // Inline Arabic follows the shared rule (`ui/inlineArabic.ts`): its own size, and room for it in the line.
  const scale = arabicFaceScale();
  const arSize = inlineArabicFontSize(ui.fontSize, scale);
  const lineHeight = parts.some((p) => p.type === 'ar') ? lineHeightWithInlineArabic(ui.fontSize, ui.lineHeight, scale) : ui.lineHeight;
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
        return ws.map((w, j) => (
          <Text key={`${i}-${j}`}>
            {j > 0 ? ' ' : ''}
            <GlossWord
              token={w}
              style={{ fontFamily: type.arS.fontFamily, fontSize: arSize, lineHeight, color: textColor, writingDirection: 'rtl' }}
            />
          </Text>
        ));
      })}
    </Text>
  );
}

export function TipBody({
  text,
  variant = 'heBody',
  color,
  relaxed,
}: {
  text: string;
  variant?: 'heBody' | 'heSmall';
  color?: string;
  /** More air between lines, for a full-screen card. */
  relaxed?: boolean;
}) {
  return (
    <View style={[styles.wrap, relaxed && styles.relaxed]}>
      {tipLines(text).map((raw, i) => {
        const item = raw.startsWith('- ');
        const line = RLM + markArabic(item ? raw.slice(2) : raw);
        if (!item) return <RichLine key={i} line={line} variant={variant} color={color} />;
        return (
          <View key={i} style={styles.item}>
            <AppText variant={variant} color="primary">
              •
            </AppText>
            <View style={{ flex: 1 }}>
              <RichLine line={line} variant={variant} color={color} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s2, alignSelf: 'stretch' },
  relaxed: { gap: space.s4 },
  item: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: space.s2 },
  text: { textAlign: 'auto' },
});
