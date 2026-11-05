import { Image, View } from 'react-native';

import { characterImages } from '@/features/characters/art';
import { fonts, mk, mockBg2, useTheme } from '@/ui';

import { rowFromRight, topCorner } from './layout';
import { GlossableHebrew } from './WordGloss';

/** The mockup's `.instr`: 16 pt, 800, line height 1.35. */
const INSTR = { textAlign: 'auto', fontFamily: fonts.fontUi[800], fontSize: mk(16), lineHeight: Math.round(mk(16) * 1.35) } as const;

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
      style={[INSTR, { alignSelf: 'stretch' }]}
    />
  );
}

/**
 * The mockup's exercise heading: the instruction with a colon, and the authored Hebrew sentence on the next line in the
 * same heavy type (no grey box). The sentence keeps its tap-a-word gloss.
 */
export function PromptWithSentence({ instruction, sentence }: { instruction: string; sentence: string }) {
  return (
    <View style={{ alignSelf: 'stretch' }}>
      <Prompt>{`${instruction}:`}</Prompt>
      <GlossableHebrew text={sentence} variant="hePrompt" style={INSTR} />
    </View>
  );
}

/**
 * The mockup's sentence-builder heading (`.ask` + `.instr`): the guide's round face beside a speech bubble that holds the
 * authored Hebrew sentence (it keeps its tap-a-word gloss), and the instruction under it in heavy type. Ben approved the
 * bubble so a build exercise "feels like a conversation, not a test". Samira is the guide; a sentence that speaks to her
 * by name comes from Abu Samir instead, so she never asks herself how she is.
 */
export function AskBubble({ instruction, sentence }: { instruction: string; sentence: string }) {
  const { theme, colorScheme } = useTheme();
  const face = characterImages(sentence.includes('סמירה') ? 'abu_samir' : 'samira', 'idle')?.head;
  return (
    <View style={{ alignSelf: 'stretch', gap: mk(12) }}>
      <View style={{ flexDirection: rowFromRight, alignItems: 'flex-start', gap: mk(10), alignSelf: 'stretch' }}>
        {face ? (
          <View style={{ width: mk(46), height: mk(46), borderRadius: mk(23), overflow: 'hidden', backgroundColor: '#EBDCC0' }}>
            <Image source={face} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors />
          </View>
        ) : null}
        <View
          testID="ask-bubble"
          style={{
            flexShrink: 1,
            backgroundColor: mockBg2(theme.colors, colorScheme),
            borderRadius: mk(18),
            [topCorner('right')]: mk(4),
            paddingVertical: mk(8),
            paddingHorizontal: mk(12),
          }}
        >
          <GlossableHebrew
            text={sentence}
            variant="hePrompt"
            style={{ textAlign: 'auto', fontFamily: fonts.fontUi[700], fontSize: mk(17), lineHeight: mk(24) }}
          />
        </View>
      </View>
      <GlossableHebrew
        text={instruction}
        variant="hePrompt"
        accessibilityRole="header"
        glossable={false}
        style={[INSTR, { alignSelf: 'stretch' }]}
      />
    </View>
  );
}
