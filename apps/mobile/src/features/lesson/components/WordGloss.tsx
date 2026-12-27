import type { ArText } from '@app/content-schema';
import { isGlossActive, type GlossPlace, type GlossWhere, type PhraseGloss, type TapGloss, type WordGloss } from '@app/core';
import { createContext, useContext, useId, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Button, Icon, LINE_SLACK, fonts, radius, space, type, useTheme } from '@/ui';

import { hebrewGlossParts } from '../glossParts';
import { rowFromRight, textAlignStart } from './layout';

/** A word inside a sentence: the sentence's words (Arabic as on screen, or Hebrew stripped of punctuation) and where the tap is (ADR 0020). */
export type { GlossWhere };

export interface GlossApi {
  /** Every meaning licensed for a word: none (plain text), one, or several for a homograph. */
  lookup: (token: string) => WordGloss[];
  /** The gloss of a word in its sentence (phrase, own meaning, hint flag). Without it, `lookup` decides. */
  tapGloss?: (token: string, where: GlossWhere) => TapGloss | undefined;
  /** Id of the tapped word whose gloss is open, if any. A word's id is its own, not its text: identical words are distinct. */
  activeId: string | null;
  /** True for a word inside the phrase of the open gloss (marked together with the tapped word). */
  inSpan?: (place: GlossPlace) => boolean;
  /** True for a word whose Arabic a production hint showed in this exercise (ADR 0020 §5): it keeps a "רמז" mark. */
  isRevealed?: (place: GlossPlace) => boolean;
  /** `fixed` is a meaning the word carries itself (an intro-card example row); the lexicon is not consulted for it. */
  toggle: (id: string, token: string, fixed?: WordGloss, where?: GlossWhere) => void;
  /** A hint was taken in this exercise (ADR 0020 §2): further hints open at once. */
  hinted?: boolean;
  /** Takes a hint in this exercise: the answer will grade `hard`. */
  takeHint?: () => void;
  /** Closes the open gloss (a story clears its phrase when the next line appears). */
  dismiss?: () => void;
  /** No word opens a gloss, not even one that carries its own meaning (the read-only card in the explanation sheet). */
  readOnly?: boolean;
  /** True for an Arabic word the current lesson teaches: drawn in the `newWord` colour, Arabic 700 (never inside an answer choice). */
  isNew?: (token: string) => boolean;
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
  where,
  quiet = false,
  markFresh = false,
}: {
  token: string;
  display?: string;
  style: StyleProp<TextStyle>;
  /** The word's sentence and place in it: the gloss follows the sentence (ADR 0020 §1). */
  where?: GlossWhere;
  /** The meaning of this very word (an intro-card example row), taken from the card rather than looked up by spelling. */
  fixed?: WordGloss;
  /** Draw the gloss affordance even when this token has no meaning, so a choice list cannot mark the answer by leaving it plain. */
  always?: boolean;
  /** No underline at rest (Arabic inside an explanation); the word still opens on a tap. */
  quiet?: boolean;
  /** With `quiet`: a new word of the lesson still gets its underline, the only mark in the line (the reading exercise). */
  markFresh?: boolean;
}) {
  const api = useGloss();
  // One id per rendered word: the open gloss belongs to this word, not to every word spelled the same.
  const ownId = useId();
  const id = where ? `${where.group}:${where.index}` : ownId;
  const longPress = useContext(LongPressGlossContext);
  const { theme } = useTheme();
  const shown = display ?? token;
  // A new word keeps its colour wherever the learner reads it, but not inside an answer choice: there it would point at the
  // answer (the distractors are usually older words). Choices are the controls that set `GlossOnLongPress`.
  const fresh = !longPress && where?.lang !== 'he' && !!api?.isNew?.(token);
  const freshStyle = fresh ? { color: theme.colors.newWord, fontFamily: fonts.fontAr[700] } : null;
  const inContext = !!where && !!api?.tapGloss && !fixed;
  const hasGloss = !api?.readOnly && (!!fixed || (inContext ? !!api?.tapGloss?.(token, where!) : (api?.lookup(token).length ?? 0) > 0));
  if (!api || (!hasGloss && !always)) return <Text style={[style, freshStyle]}>{shown}</Text>;
  const on = hasGloss && (isGlossActive(api.activeId, id) || (!!where && !!api.inSpan?.(where)));
  const hinted = hasGloss && !!where && !!api.isRevealed?.(where);
  const open = () => api.toggle(id, token, fixed, inContext ? where : undefined);
  // The underline at rest marks the words a learner can open in a prompt, dialogue or story, never an answer choice
  // or an explanation (vibe-coded audit, finding 4). A Hebrew prompt word gets it too, in the outline colour, so the learner
  // knows its Arabic is a tap away (Ben's report 2026-10-25, u09.l7: the audit's Arabic-only rule hid that).
  const heWord = where?.lang === 'he';
  const idleMark = !quiet && !longPress;
  // React Native Web has no Text long-press; a right-click / touch-hold (contextmenu) stands in for it there.
  const webLongPress =
    Platform.OS === 'web' && longPress
      ? {
          onContextMenu: (e: { preventDefault?: () => void; stopPropagation?: () => void }) => {
            e.preventDefault?.();
            e.stopPropagation?.();
            open();
          },
        }
      : null;
  return (
    <Text
      {...webLongPress}
      onPress={(e) => {
        (e as { stopPropagation?: () => void }).stopPropagation?.();
        if (longPress) longPress.onTap?.();
        else open();
      }}
      onLongPress={longPress ? open : undefined}
      selectable={false}
      accessibilityRole={longPress ? undefined : 'button'}
      accessibilityLabel={longPress ? undefined : `פירוש למילה ${shown}${fresh ? ', מילה חדשה' : ''}${hinted ? ', רמז' : ''}`}
      testID="gloss-word"
      style={[
        style,
        freshStyle,
        // The open word (and its phrase) and a hint are marked by colour, never by a background: Android paints a nested
        // Text's background over the whole line box, which at Arabic line heights is a tall block. Android also ignores the
        // decoration colour and style, so the underline takes the text colour there.
        {
          textDecorationLine: on || hinted || idleMark || (markFresh && fresh) ? 'underline' : 'none',
          // At rest an Arabic word is underlined solid: a dotted line under joined script reads as extra letter dots
          // (audit LIVE-01). Android draws every underline solid anyway.
          textDecorationStyle: on || hinted || !heWord ? 'solid' : 'dotted',
          textDecorationColor: hinted ? theme.colors.warning : on ? theme.colors.primary : fresh ? theme.colors.newWord : heWord ? theme.colors.outline : theme.colors.primary,
        },
        on ? { color: theme.colors.primary } : hinted ? { color: theme.colors.warning } : null,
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
  arabic,
}: {
  text: string;
  variant?: keyof typeof type;
  style?: StyleProp<TextStyle>;
  accessibilityRole?: 'header';
  /** Look the whole string up as one gloss, so a choice is tappable even when it is several words. */
  asPhrase?: boolean;
  /** False for system copy (an exercise's fixed instruction line): plain text, no word is tappable. */
  glossable?: boolean;
  /** The Arabic this Hebrew stands for, when it is not the exercise's answer (a dialogue line's hint). */
  arabic?: readonly string[];
}) {
  const { theme } = useTheme();
  const group = useId();
  if (!glossable || text.includes('{')) {
    return (
      <AppText variant={variant} style={style} accessibilityRole={accessibilityRole}>
        {text}
      </AppText>
    );
  }
  const base = type[variant];
  // A caller's face and size reach every word (each word is its own Text, which would otherwise take the variant's).
  const own = StyleSheet.flatten(style) ?? {};
  const textStyle: TextStyle = {
    fontFamily: own.fontFamily ?? base.fontFamily,
    fontSize: own.fontSize ?? base.fontSize,
    lineHeight: own.lineHeight ?? base.lineHeight,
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
  // The sentence's words (whitespace left out, punctuation-only words kept as '') so a tap knows its neighbours.
  const parts = hebrewGlossParts(text);
  const words = parts.filter((p) => !/^\s+$/.test(p.display)).map((p) => p.token);
  let at = -1;
  return (
    <Text style={[textStyle, style]} accessibilityLanguage="he" accessibilityRole={accessibilityRole}>
      {parts.map((p, i) => {
        if (!/^\s+$/.test(p.display)) at++;
        return p.token ? (
          <GlossWord
            key={`${p.token}-${i}`}
            token={p.token}
            display={p.display}
            style={textStyle}
            where={{ lang: 'he', group, words, index: at, ...(arabic ? { arabic } : {}) }}
          />
        ) : (
          p.display
        );
      })}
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
  quiet = false,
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
  /** No underline under every word at rest, only under a new word (the reading exercise, Ben's pick of 2026-12-19). */
  quiet?: boolean;
}) {
  const { theme } = useTheme();
  const group = useId();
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
  const words = tokens.map((p) => p.token);
  return (
    // The line always spans the column (centred by its text, not by its width): a shrink-wrapped line could be laid out a
    // pixel narrower than measured on Android and lose its last word (see ArabicText).
    <View style={{ alignSelf: 'stretch', maxWidth: '100%', minWidth: 0, alignItems: 'stretch' }}>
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
              where={asPhrase ? undefined : { lang: 'ar', group, words, index: i, spans: text.glosses }}
              quiet={quiet}
              markFresh={quiet}
            />
          </Text>
        ))}
        {align === 'center' ? '' : LINE_SLACK}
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

/** The cost of a hint, said where it is offered (ADR 0020 §2). */
export const HINT_COST_HE = 'עם רמז, המילים יחזרו מוקדם יותר.';

function GlossBlock({ gloss, strong = true, testID }: { gloss: { ar: string; he: string; heTranslit?: string }; strong?: boolean; testID?: string }) {
  const { theme } = useTheme();
  return (
    <>
      <Text style={[strong ? styles.ar : styles.arSmall, { color: theme.colors.text }]} accessibilityLanguage="ar">
        {gloss.ar}
      </Text>
      <AppText variant={strong ? 'heBodyStrong' : 'heBody'} testID={testID} style={{ textAlign: 'auto' }}>
        {gloss.he}
      </AppText>
      {gloss.heTranslit ? (
        <AppText variant="trS" color="textTertiary" style={{ textAlign: 'auto' }}>
          {gloss.heTranslit}
        </AppText>
      ) : null}
    </>
  );
}

/**
 * Small bottom hint: the phrase the word belongs to in this sentence and what it means here (ADR 0020 §1), then the
 * word's own meaning, or every meaning of a homograph (one block each, in the order the lessons introduced them).
 * A hint not yet taken (ADR 0020 §2) first says so and what it costs; "הצגת הרמז" shows it. Tap the word again or the
 * close control to dismiss.
 */
export function WordGlossHint({
  glosses,
  phrase,
  hint = false,
  revealed = true,
  onReveal,
  onDismiss,
}: {
  glosses: WordGloss[];
  phrase?: PhraseGloss;
  /** The gloss is a hint (shown before the check, it gives the answer or a phrase away). */
  hint?: boolean;
  /** A hint was taken in this exercise: show it at once. */
  revealed?: boolean;
  onReveal?: () => void;
  onDismiss: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const locked = hint && !revealed;
  const label = locked
    ? `רמז. ${HINT_COST_HE}`
    : [phrase ? `${phrase.ar}, ${phrase.he}` : '', ...glosses.map((g) => `${g.ar}, ${g.he}`)].filter(Boolean).join('. ');
  return (
    <View
      testID="word-gloss"
      accessibilityLiveRegion="polite"
      accessibilityLabel={label}
      style={[styles.hint, { backgroundColor: c.surface, borderColor: c.border }]}
    >
      <View style={styles.head}>
        {hint ? (
          <View testID="word-gloss-hint-chip" style={[styles.chip, { backgroundColor: c.primarySoft }]}>
            <AppText variant="heCaption" color="primary">
              רמז
            </AppText>
          </View>
        ) : (
          <AppText variant="heCaption" color="textSecondary">
            פירוש
          </AppText>
        )}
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
      {locked ? (
        <View style={{ gap: space.s3 }}>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'auto' }}>
            {HINT_COST_HE}
          </AppText>
          <Button title="הצגת הרמז" variant="secondary" size="sm" fullWidth testID="word-gloss-reveal" onPress={onReveal} />
        </View>
      ) : (
        <>
          {phrase ? <GlossBlock gloss={phrase} testID="word-gloss-he" /> : null}
          {phrase && glosses.length > 0 ? (
            <AppText variant="heCaption" color="textSecondary" style={[styles.wordAlone, { borderTopColor: c.border }]}>
              המילה לבד
            </AppText>
          ) : null}
          {glosses.map((gloss, i) => (
            <View key={`${gloss.itemId}-${i}`} style={i > 0 ? [styles.more, { borderTopColor: c.border }] : undefined}>
              <GlossBlock gloss={gloss} strong={!phrase} testID={phrase ? 'word-gloss-word' : 'word-gloss-he'} />
            </View>
          ))}
        </>
      )}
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
  chip: { borderRadius: radius.pill, paddingHorizontal: space.s3, paddingVertical: 2 },
  wordAlone: { borderTopWidth: 1, marginTop: space.s2, paddingTop: space.s2, textAlign: 'auto' },
  arSmall: {
    fontFamily: type.arS.fontFamily,
    fontSize: 18,
    lineHeight: 28,
    writingDirection: 'rtl',
    textAlign: 'auto',
  },
  ar: {
    fontFamily: type.arS.fontFamily,
    fontSize: 22,
    lineHeight: 34,
    writingDirection: 'rtl',
    textAlign: 'auto',
  },
});
