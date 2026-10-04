import type { ArText, Gender } from '@app/content-schema';
import { resolveGender } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { ArabicText } from '@/ui';

import { GlossableArabic } from './WordGloss';

interface Props {
  text: ArText;
  gender: Gender;
  showTranslit: boolean;
  size?: 'S' | 'M' | 'L' | 'XL';
  color?: string;
  align?: 'center' | 'start';
  /**
   * Split the sentence into words and gloss a tap from the lexicon.
   * Choice options turn this on for every option, including the correct one.
   */
  glossable?: boolean;
  /** Gloss the whole phrase as one tap. Used on choice options so a multi-word answer is tappable too. */
  asPhrase?: boolean;
}

/**
 * The player's single way to show Arabic: gender-resolved, vocalized + transliteration when the global
 * switch is on (T3), clean Arabic otherwise (T0).
 */
export function ArabicBlock({ text, gender, showTranslit, size = 'M', color, align = 'center', glossable = false, asPhrase = false }: Props) {
  const resolved = resolveGender(text, gender);
  // Chat bubbles (`start`) keep Arabic RTL-right-aligned; prompts stay centered.
  const textAlign = align === 'center' ? 'center' : 'right';
  const frame = align === 'center' ? styles.center : styles.start;
  if (glossable) {
    return (
      <View style={frame}>
        <GlossableArabic text={resolved} showTranslit={showTranslit} size={size} color={color} align={align} asPhrase={asPhrase} />
      </View>
    );
  }
  return (
    <View style={frame}>
      <ArabicText text={resolved} size={size} tier={showTranslit ? 'T3' : 'T0'} color={color} style={{ textAlign }} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Stretch and allow shrink so a long sentence wraps inside a row (next to a speaker button)
  // instead of painting past the screen edge.
  center: { alignItems: 'center', alignSelf: 'stretch', maxWidth: '100%', minWidth: 0 },
  start: { alignItems: 'stretch', alignSelf: 'stretch', maxWidth: '100%', minWidth: 0 },
});
