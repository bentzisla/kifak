import type { ArText } from '@app/content-schema';
import type { WordGloss } from '@app/core';
import { createContext, useContext, useId, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Icon, arabicFaceScale, radius, space, type, useTheme } from '@/ui';

import { isGlossActive } from '../glossHint';
import { hebrewGlossParts } from '../glossParts';
import { rowFromRight, textAlignStart } from './layout';

export interface GlossApi {
  /** Every meaning licensed for a word: none (plain text), one, or several for a homograph. */
  lookup: (token: string) => WordGloss[];
  /** Id of the tapped word whose gloss is open, if any. A word's id is its own, not its text: identical words are distinct. */
  activeId: string | null;
  /** `fixed` is a meaning the word carries itself (an intro-card example row); the lexicon is not consulted for it. */
  toggle: (id: string, token: string, fixed?: WordGloss) => void;
  /** Closes the open gloss (a story clears its phrase when the next line appears). */
  dismiss?: () => void;
  /** No word opens a gloss, not even one that carries its own meaning (the read-only card in the explanation sheet). */
  readOnly?: boolean;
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
  fixed,
}: {
  token: string;
  display?: string;
  style: StyleProp<TextStyle>;
  /** The meaning of this very word (an intro-card example row), taken from the card rather than looked up by spelling. */
  fixed?: WordGloss;
  /** Draw the gloss affordance even when this token has no meaning, so a choice list cannot mark the answer by leaving it plain. */
  always?: boolean;
}) {
  const api = useGloss();
  // One id per rendered word: the open gloss belongs to this word, not to every word spelled the same.
  const id = useId();
  const longPress = useContext(LongPressGlossContext);
  const { theme } = useTheme();
  const shown = display ?? token;
  const hasGloss = !api?.readOnly && (!!fixed || (api?.lookup(token).length ?? 0) > 0);
  if (!api || (!hasGloss && !always)) return <Text style={style}>{shown}</Text>;
  const on = hasGloss && isGlossActive(api.activeId, id);
  // React Native Web has no Text long-press; a right-click / touch-hold (contextmenu) stands in for it there.
  const webLongPress =
    Platform.OS === 'web' && longPress
      ? {
          onContextMenu: (e: { preventDefault?: () => void; stopPropagation?: () => void }) => {
            e.preventDefault?.();
            e.stopPropagation?.();
            api.toggle(id, token, fixed);
          },
        }
      : null;
  return (
    <Text
      {...webLongPress}
      onPress={(e) => {
        (e as { stopPropagation?: () => void }).stopPropagation?.();
        if (longPress) longPress.onTap?.();
        else api.toggle(id, token, fixed);
      }}
      onLongPress={longPress ? () => api.toggle(id, token, fixed) : undefined}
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

/** A Hebrew sentence. Known words open the Arabic; anything unresolved stays plain text. Rich `{ar:}` / `{b:}` copy stays as-is. */
export function GlossableHebrew({
  text,
  variant = 'heBody',
  style,
  accessibilityRole,
  asPhrase = false,
  glossable = true,
}: {
  text: string;
  variant?: keyof typeof type;
  style?: StyleProp<TextStyle>;
  accessibilityRole?: 'header';
  /** Look the whole string up as one gloss, so a choice is tappable even when it is several words. */
  asPhrase?: boolean;
  /** False for system copy (an exercise's fixed instruction line): plain text, no word is tappable. */
  glossable?: boolean;
}) {
  const { theme } = useTheme();
  if (!glossable || text.includes('{')) {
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
  rowGloss,
}: {
  text: ArText;
  showTranslit: boolean;
  size: 'S' | 'M' | 'L' | 'XL';
  color?: string;
  align: 'center' | 'start';
  /** Look the whole phrase up as one gloss, so every choice is tappable the same way. */
  asPhrase?: boolean;
  /** The meaning of this text as a whole (a one-word intro-card example row); its only word shows it instead of a lexicon lookup. */
  rowGloss?: WordGloss;
}) {
  const { theme } = useTheme();
  const scale = useAppStore((s) => s.prefs.arabicScale) * arabicFaceScale();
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
      <Text style={[arStyle, { textAlign: align === 'center' ? 'center' : textAlignStart, maxWidth: '100%' }]} accessibilityLanguage="ar">
        {tokens.map((p, i) => (
          <Text key={`${p.token}-${i}`}>
            {i > 0 ? ' ' : ''}
            <GlossWord
              token={p.token}
              display={p.display}
              style={arStyle}
              always={asPhrase}
              fixed={tokens.length === 1 ? rowGloss : undefined}
            />
          </Text>
        ))}
      </Text>
      {showTranslit && text.heTranslit ? (
        <AppText
          variant={trKey[size]}
          color="textSecondary"
          style={{ textAlign: align === 'center' ? 'center' : textAlignStart, alignSelf: 'stretch', fontSize: tr.fontSize, lineHeight: tr.lineHeight }}
        >
          {text.heTranslit}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * Small bottom hint: one known word and its Hebrew meaning, or every meaning of a homograph (one block each, in the
 * order the lessons introduced them). Tap the word again or the close control to dismiss.
 */
export function WordGlossHint({ glosses, onDismiss }: { glosses: WordGloss[]; onDismiss: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      testID="word-gloss"
      accessibilityLiveRegion="polite"
      accessibilityLabel={glosses.map((g) => `${g.ar}, ${g.he}`).join('. ')}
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
      {glosses.map((gloss, i) => (
        <View key={`${gloss.itemId}-${i}`} style={i > 0 ? [styles.more, { borderTopColor: c.border }] : undefined}>
          <Text style={[styles.ar, { color: c.text }]} accessibilityLanguage="ar">
            {gloss.ar}
          </Text>
          <AppText variant="heBodyStrong" testID="word-gloss-he" style={{ textAlign: 'auto' }}>
            {gloss.he}
          </AppText>
          {gloss.heTranslit ? (
            <AppText variant="trS" color="textTertiary" style={{ textAlign: 'auto' }}>
              {gloss.heTranslit}
            </AppText>
          ) : null}
        </View>
      ))}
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
  more: { borderTopWidth: 1, marginTop: space.s2, paddingTop: space.s2 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  ar: {
    fontFamily: type.arS.fontFamily,
    fontSize: 22,
    lineHeight: 34,
    writingDirection: 'rtl',
    textAlign: 'auto',
  },
});
