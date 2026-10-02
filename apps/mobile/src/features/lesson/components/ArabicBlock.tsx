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
   * Leave this off on answer options and tiles: those are the expected answer, not the text being read.
   */
  glossable?: boolean;
}

/**
 * The player's single way to show Arabic: gender-resolved, vocalized + transliteration when the global
 * switch is on (T3), clean Arabic otherwise (T0).
 */
export function ArabicBlock({ text, gender, showTranslit, size = 'M', color, align = 'center', glossable = false }: Props) {
  const resolved = resolveGender(text, gender);
  if (glossable) {
    return (
      <View style={align === 'center' ? styles.center : undefined}>
        <GlossableArabic text={resolved} showTranslit={showTranslit} size={size} color={color} align={align} />
      </View>
    );
  }
  return (
    <View style={align === 'center' ? styles.center : undefined}>
      <ArabicText text={resolved} size={size} tier={showTranslit ? 'T3' : 'T0'} color={color} style={{ textAlign: 'center' }} />
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: 'center' } });
