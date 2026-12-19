import type { ArText, Gender } from '@app/content-schema';
import { bothGenders, resolveGender, type WordGloss } from '@app/core';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, ArabicText, space } from '@/ui';

import { alignStart, textAlignStart } from './layout';
import { useTranslitFade } from './useTranslitFade';
import { GlossableArabic } from './WordGloss';

interface Props {
  text: ArText;
  gender: Gender;
  showTranslit: boolean;
  size?: 'S' | 'M' | 'L' | 'XL';
  color?: string;
  /** The transliteration's colour token (on a deep sea bubble: `onPrimaryFillMuted`). Plain (not glossable) text only. */
  translitColor?: string;
  align?: 'center' | 'start';
  /**
   * Split the sentence into words and gloss a tap from the lexicon.
   * Choice options turn this on for every option, including the correct one.
   */
  glossable?: boolean;
  /** Gloss the whole phrase as one tap. Used on choice options so a multi-word answer is tappable too. */
  asPhrase?: boolean;
  /** The meaning of this text as a whole, when it is one word that carries its own (an intro-card example row). */
  rowGloss?: WordGloss;
  /**
   * Show both addressee-gender forms, "masc / fem" (`bothGenders`, open item I12): text the learner only recognizes
   * (match_pairs cards, read_select / translate_select options, listen_select's shown text). Production keeps one form.
   */
  bothForms?: boolean;
  /** Glossable text without an underline under every word: only a new word is marked (the reading exercise). */
  quiet?: boolean;
  /**
   * The caller shows and hides the transliteration with its own control (the reading exercise's "תעתיק"): `showTranslit`
   * is drawn as given, with no fading and no "הצגת התעתיק" link of its own.
   */
  translitControlled?: boolean;
}

/**
 * The player's single way to show Arabic: gender-resolved (both forms with `bothForms`), vocalized + transliteration when the global
 * switch is on (T3), clean Arabic otherwise (T0). With the switch on "auto", the transliteration of a well-known word
 * (FSRS stability >= 21 days) is hidden behind a small "הצגת התעתיק" tap (ADR 0008 §4, see `useTranslitFade`).
 */
export function ArabicBlock({ text, gender, showTranslit, size = 'M', color, translitColor, align = 'center', glossable = false, asPhrase = false, rowGloss, bothForms = false, quiet = false, translitControlled = false }: Props) {
  const resolved = bothForms ? bothGenders(text) : resolveGender(text, gender);
  const fade = useTranslitFade(text, gender, showTranslit && !translitControlled);
  const translit = showTranslit && !fade.hidden;
  // Chat bubbles (`start`) keep Arabic RTL-right-aligned; prompts stay centered.
  const textAlign = align === 'center' ? 'center' : textAlignStart;
  const frame = align === 'center' ? styles.center : styles.start;
  return (
    <View style={frame}>
      {glossable ? (
        <GlossableArabic text={resolved} showTranslit={translit} size={size} color={color} align={align} asPhrase={asPhrase} rowGloss={rowGloss} quiet={quiet} />
      ) : (
        <ArabicText text={resolved} size={size} tier={translit ? 'T3' : 'T0'} color={color} translitColor={translitColor} style={{ textAlign }} />
      )}
      {fade.hidden ? (
        <Pressable
          testID="translit-reveal"
          accessibilityRole="button"
          accessibilityLabel="הצגת התעתיק"
          hitSlop={12}
          onPress={(e) => {
            // Inside an answer card the tap is the card's own; this one only reveals.
            (e as { stopPropagation?: () => void }).stopPropagation?.();
            fade.reveal();
          }}
          style={[styles.reveal, { alignSelf: align === 'center' ? 'center' : alignStart }]}
        >
          <AppText variant="heCaption" color="primary" style={{ textDecorationLine: 'underline' }}>
            הצגת התעתיק
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // Stretch and allow shrink so a long sentence wraps inside a row (next to a speaker button)
  // instead of painting past the screen edge.
  center: { alignItems: 'center', alignSelf: 'stretch', maxWidth: '100%', minWidth: 0 },
  start: { alignItems: 'stretch', alignSelf: 'stretch', maxWidth: '100%', minWidth: 0 },
  reveal: { paddingVertical: space.s2, paddingHorizontal: space.s3 },
});
