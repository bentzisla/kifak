import type { ArText } from '@app/content-schema';
import type { WordGloss } from '@app/core';
import { createContext, useContext, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Icon, radius, space, type, useTheme } from '@/ui';

import { rowFromRight } from './layout';

export interface GlossApi {
  lookup: (token: string) => WordGloss | undefined;
  /** Raw token of the gloss currently open, if any. */
  activeToken: string | null;
  toggle: (token: string) => void;
}

const GlossContext = createContext<GlossApi | null>(null);

export function GlossProvider({ api, children }: { api: GlossApi; children: ReactNode }) {
  return <GlossContext.Provider value={api}>{children}</GlossContext.Provider>;
}

export function useGloss(): GlossApi | null {
  return useContext(GlossContext);
}

/**
 * Set by a selectable control (an answer card): a tap anywhere on it, words included, belongs to the control, so
 * its words open their gloss on long-press instead. `onTap` is the control's own action, because a Text that has
 * `onLongPress` becomes the touch responder on native and would swallow the tap before the parent Pressable saw it.
 */
const LongPressGlossContext = createContext<{ onTap?: () => void } | null>(null);

export function GlossOnLongPress({ onTap, children }: { onTap?: () => void; children: ReactNode }) {
  return <LongPressGlossContext.Provider value={{ onTap }}>{children}</LongPressGlossContext.Provider>;
}

const sizeKey = { S: 'arS', M: 'arM', L: 'arL', XL: 'arXL' } as const;
const trKey = { S: 'trS', M: 'trM', L: 'trL', XL: 'trL' } as const;

function wordsOf(s: string): string[] {
  return s.split(/\s+/).filter(Boolean);
}

/** Display word plus the clean token used for lexicon lookup. Vocalized text is paired when it lines up. */
export function glossTokens(text: ArText, showTranslit: boolean): { token: string; display: string }[] {
  const clean = wordsOf(text.ar);
  const vocal = text.arVocalized ? wordsOf(text.arVocalized) : undefined;
  if (showTranslit && vocal && vocal.length === clean.length) {
    return clean.map((token, i) => ({ token, display: vocal[i]! }));
  }
  const source = showTranslit && vocal ? vocal : clean;
  return source.map((w) => ({ token: w, display: w }));
}

/**
 * One Arabic word. Known, introduced words are tappable; anything unresolved stays plain text
 * so a tap never shows a guessed meaning.
 */
export function GlossWord({
  token,
  display,
  style,
  always = false,
}: {
  token: string;
  display?: string;
  style: StyleProp<TextStyle>;
  /** Draw the gloss affordance even when this token has no meaning, so a choice list cannot mark the answer by leaving it plain. */
  always?: boolean;
}) {
  const api = useGloss();
  const longPress = useContext(LongPressGlossContext);
  const { theme } = useTheme();
  const shown = display ?? token;
  const gloss = api?.lookup(token);
  if (!api || (!gloss && !always)) return <Text style={style}>{shown}</Text>;
  const on = !!gloss && api.activeToken === token;
  // React Native Web has no Text long-press; a right-click / touch-hold (contextmenu) stands in for it there.
  const webLongPress =
    Platform.OS === 'web' && longPress
      ? {
          onContextMenu: (e: { preventDefault?: () => void; stopPropagation?: () => void }) => {
            e.preventDefault?.();
            e.stopPropagation?.();
            api.toggle(token);
          },
        }
      : null;
  return (
    <Text
      {...webLongPress}
      onPress={(e) => {
        (e as { stopPropagation?: () => void }).stopPropagation?.();
        if (longPress) longPress.onTap?.();
        else api.toggle(token);
      }}
      onLongPress={longPress ? () => api.toggle(token) : undefined}
      selectable={false}
      accessibilityRole={longPress ? undefined : 'button'}
      accessibilityLabel={longPress ? undefined : `פירוש למילה ${shown}`}
      testID="gloss-word"
      style={[
        style,
        {
          textDecorationLine: 'underline',
          textDecorationStyle: on ? 'solid' : 'dotted',
          textDecorationColor: theme.colors.primary,
          backgroundColor: on ? theme.colors.primarySoft : 'transparent',
        },
      ]}
    >
      {shown}
    </Text>
  );
}

/** Hebrew sentence split into tappable words, keeping the spaces between them. */
export function hebrewGlossParts(text: string): { token: string; display: string }[] {
  const out: { token: string; display: string }[] = [];
  for (const bit of text.split(/(\s+)/)) {
    if (!bit) continue;
    if (/^\s+$/.test(bit)) {
      out.push({ token: '', display: bit });
      continue;
    }
    const token = bit.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    out.push({ token, display: bit });
  }
  return out;
}

/** A Hebrew sentence. Known words open the Arabic; anything unresolved stays plain text. Rich `{ar:}` / `{b:}` copy stays as-is. */
export function GlossableHebrew({
  text,
  variant = 'heBody',
  style,
  accessibilityRole,
  asPhrase = false,
}: {
  text: string;
  variant?: keyof typeof type;
  style?: StyleProp<TextStyle>;
  accessibilityRole?: 'header';
  /** Look the whole string up as one gloss, so a choice is tappable even when it is several words. */
  asPhrase?: boolean;
}) {
  const { theme } = useTheme();
  if (text.includes('{')) {
    return (
      <AppText variant={variant} style={style} accessibilityRole={accessibilityRole}>
        {text}
      </AppText>
    );
  }
  const base = type[variant];
  const textStyle: TextStyle = {
    fontFamily: base.fontFamily,
    fontSize: base.fontSize,
    lineHeight: base.lineHeight,
    color: theme.colors.text,
    writingDirection: 'rtl',
  };
  if (asPhrase) {
    return (
      <Text style={[textStyle, style]} accessibilityLanguage="he" accessibilityRole={accessibilityRole}>
        <GlossWord token={text} display={text} style={textStyle} always />
      </Text>
    );
  }
  return (
    <Text style={[textStyle, style]} accessibilityLanguage="he" accessibilityRole={accessibilityRole}>
      {hebrewGlossParts(text).map((p, i) =>
        p.token ? (
          <GlossWord key={`${p.token}-${i}`} token={p.token} display={p.display} style={textStyle} />
        ) : (
          p.display
        ),
      )}
    </Text>
  );
}

/** A sentence the learner is reading, one tappable word at a time. */
export function GlossableArabic({
  text,
  showTranslit,
  size,
  color,
  align,
  asPhrase = false,
}: {
  text: ArText;
  showTranslit: boolean;
  size: 'S' | 'M' | 'L' | 'XL';
  color?: string;
  align: 'center' | 'start';
  /** Look the whole phrase up as one gloss, so every choice is tappable the same way. */
  asPhrase?: boolean;
}) {
  const { theme } = useTheme();
  const scale = useAppStore((s) => s.prefs.arabicScale);
  const base = type[sizeKey[size]];
  const fontSize = base.fontSize * scale;
  const lineHeight = base.lineHeight * scale;
  const textColor = (color && theme.colors[color as keyof typeof theme.colors]) || theme.colors.text;
  const arStyle: TextStyle = {
    fontFamily: base.fontFamily,
    fontSize,
    lineHeight,
    color: textColor,
    writingDirection: 'rtl',
  };
  const tokens = asPhrase
    ? [{ token: text.ar, display: showTranslit && text.arVocalized ? text.arVocalized : text.ar }]
    : glossTokens(text, showTranslit);
  const tr = type[trKey[size]];
  return (
    <View style={{ alignSelf: 'stretch', maxWidth: '100%', minWidth: 0, alignItems: align === 'center' ? 'center' : 'stretch' }}>
      <Text style={[arStyle, { textAlign: align === 'center' ? 'center' : 'right', maxWidth: '100%' }]} accessibilityLanguage="ar">
        {tokens.map((p, i) => (
          <Text key={`${p.token}-${i}`}>
            {i > 0 ? ' ' : ''}
            <GlossWord token={p.token} display={p.display} style={arStyle} always={asPhrase} />
          </Text>
        ))}
      </Text>
      {showTranslit && text.heTranslit ? (
        <AppText
          variant={trKey[size]}
          color="textSecondary"
          style={{ textAlign: align === 'center' ? 'center' : 'right', alignSelf: 'stretch', fontSize: tr.fontSize, lineHeight: tr.lineHeight }}
        >
          {text.heTranslit}
        </AppText>
      ) : null}
    </View>
  );
}

/** Small bottom hint: one known word and its Hebrew meaning. Tap the word again or the close control to dismiss. */
export function WordGlossHint({ gloss, onDismiss }: { gloss: WordGloss; onDismiss: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      testID="word-gloss"
      accessibilityLiveRegion="polite"
      accessibilityLabel={`${gloss.ar}, ${gloss.he}`}
      style={[styles.hint, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={styles.head}>
        <AppText variant="heCaption" color="textSecondary">
          פירוש
        </AppText>
        <Pressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="סגירה"
          testID="word-gloss-dismiss"
          hitSlop={8}
          style={styles.close}
        >
          <Icon name="close" size={22} color="textSecondary" />
        </Pressable>
      </View>
      <Text style={[styles.ar, { color: c.text }]} accessibilityLanguage="ar">
        {gloss.ar}
      </Text>
      <AppText variant="heBodyStrong" testID="word-gloss-he" style={{ textAlign: 'right' }}>
        {gloss.he}
      </AppText>
      {gloss.heTranslit ? (
        <AppText variant="trS" color="textTertiary" style={{ textAlign: 'right' }}>
          {gloss.heTranslit}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  hint: {
    borderWidth: 2,
    borderRadius: radius.lg,
    paddingHorizontal: space.s4,
    paddingTop: space.s2,
    paddingBottom: space.s3,
    gap: 0,
  },
  head: { flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', minHeight: 36 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  ar: {
    fontFamily: type.arS.fontFamily,
    fontSize: 22,
    lineHeight: 34,
    writingDirection: 'rtl',
    textAlign: 'right',
  },
});
