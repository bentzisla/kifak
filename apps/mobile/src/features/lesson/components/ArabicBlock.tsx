import type { ArText, Gender } from '@app/content-schema';
import { resolveGender } from '@app/core';
import { StyleSheet, View } from 'react-native';

import { ArabicText } from '@/ui';

interface Props {
  text: ArText;
  gender: Gender;
  showTranslit: boolean;
  size?: 'S' | 'M' | 'L' | 'XL';
  color?: string;
  align?: 'center' | 'start';
}

/**
 * The player's single way to show Arabic: gender-resolved, vocalized + transliteration when the global
 * switch is on (T3), clean Arabic otherwise (T0).
 */
export function ArabicBlock({ text, gender, showTranslit, size = 'M', color, align = 'center' }: Props) {
  const resolved = resolveGender(text, gender);
  // Chat bubbles (`start`) keep Arabic RTL-right-aligned; prompts stay centered.
  const textAlign = align === 'center' ? 'center' : 'right';
  return (
    <View style={align === 'center' ? styles.center : styles.start}>
      <ArabicText text={resolved} size={size} tier={showTranslit ? 'T3' : 'T0'} color={color} style={{ textAlign }} />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  start: { alignItems: 'stretch', alignSelf: 'stretch' },
});
