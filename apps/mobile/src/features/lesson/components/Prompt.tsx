import { View } from 'react-native';

import { GlossableHebrew } from './WordGloss';

/**
 * Exercise instruction (heH3, aligned to the start/right edge). System copy by default ("מה שמעתם?", "השלימו את
 * המשפט"): the learner never needs the app's own instructions translated, so no word is tappable. Pass `glossable`
 * only for authored content copy (a speak exercise's `promptHe`), where known Hebrew words open the Arabic.
 */
export function Prompt({ children, glossable = false }: { children: string; glossable?: boolean }) {
  return (
    <GlossableHebrew
      text={children}
      variant="hePrompt"
      accessibilityRole="header"
      glossable={glossable}
      style={{ textAlign: 'auto', alignSelf: 'stretch', fontFamily: 'Heebo_800ExtraBold' }}
    />
  );
}

/**
 * The mockup's exercise heading: the instruction with a colon, and the authored Hebrew sentence on the next line in the
 * same heavy type (no grey box). The sentence keeps its tap-a-word gloss.
 */
export function PromptWithSentence({ instruction, sentence }: { instruction: string; sentence: string }) {
  return (
    <View style={{ alignSelf: 'stretch', gap: 2 }}>
      <Prompt>{`${instruction}:`}</Prompt>
      <GlossableHebrew text={sentence} variant="hePrompt" style={{ textAlign: 'auto', fontFamily: 'Heebo_800ExtraBold' }} />
    </View>
  );
}
