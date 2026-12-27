import { sayAskerOf } from '@app/core';
import { Image, View } from 'react-native';

import { isMansSentence } from '@/data';
import { characterImages } from '@/features/characters/art';
import { mkFont, mkLine, mkRadius,  fonts, mk, mockBg2, useTheme } from '@/ui';

import { rowFromRight, topCorner } from './layout';
import { GlossableHebrew } from './WordGloss';

/** The mockup's `.instr` (the sentence builder): 16 pt, 800, line height 1.35. */
const INSTR = { textAlign: 'auto', fontFamily: fonts.fontUi[800], fontSize: 20, lineHeight: 28 } as const;
/** The mockup's `.gq`, every other exercise's question: 17 pt black, line height 1.3. */
const GQ = { textAlign: 'auto', fontFamily: fonts.fontUi[800], fontSize: 20, lineHeight: 28 } as const;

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
      style={[GQ, { alignSelf: 'stretch' }]}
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
      <GlossableHebrew text={sentence} variant="hePrompt" style={GQ} />
    </View>
  );
}

/**
 * The mockup's sentence-builder heading (`.ask` + `.instr`): the guide's round face beside a speech bubble that holds the
 * authored Hebrew sentence (it keeps its tap-a-word gloss), and the instruction under it in heavy type. Ben approved the
 * bubble so a build exercise "feels like a conversation, not a test". Samira is the guide; a sentence that speaks to her
 * by name comes from Abu Samir instead, so she never asks herself how she is (core's `sayAskerOf`), and so does one that
 * is in the masculine for a male learner (`isMansSentence`). A `say_he_to_ar`
 * reaches here already in the asker's gender (core's `voicedByAsker`, Ben's decision 2026-11-22).
 */
export function AskBubble({
  instruction,
  sentence,
  small = false,
  glossable = true,
  testID = 'ask-bubble',
}: {
  instruction?: string;
  sentence: string;
  /** The mockup's `.teach` (the speaking exercise's request): a 40 pt face and the sentence at 13.5 pt regular. */
  small?: boolean;
  glossable?: boolean;
  testID?: string;
}) {
  const { theme, colorScheme } = useTheme();
  const face = characterImages(isMansSentence(sentence) ? 'abu_samir' : sayAskerOf(sentence).character, 'idle')?.head;
  const faceSize = small ? mk(40) : mk(46);
  return (
    <View style={{ alignSelf: 'stretch', gap: mk(12) }}>
      <View style={{ flexDirection: rowFromRight, alignItems: 'flex-start', gap: mk(10), alignSelf: 'stretch' }}>
        {face ? (
          <View style={{ width: faceSize, height: faceSize, borderRadius: faceSize / 2, overflow: 'hidden', backgroundColor: '#EBDCC0' }}>
            <Image source={face} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors />
          </View>
        ) : null}
        <View
          testID={testID}
          style={{
            flexShrink: 1,
            backgroundColor: mockBg2(theme.colors, colorScheme),
            borderRadius: mkRadius(18),
            [topCorner('right')]: mk(4),
            paddingVertical: small ? mk(9) : mk(8),
            paddingHorizontal: mk(12),
          }}
        >
          <GlossableHebrew
            text={sentence}
            variant="hePrompt"
            glossable={glossable}
            accessibilityRole={instruction ? undefined : 'header'}
            style={
              small
                ? { textAlign: 'auto', fontFamily: fonts.fontUi[400], fontSize: mkFont(13.5), lineHeight: Math.round(mk(13.5) * 1.45) }
                : { textAlign: 'auto', fontFamily: fonts.fontUi[700], fontSize: mkFont(17), lineHeight: mkLine(24) }
            }
          />
        </View>
      </View>
      {instruction ? (
        <GlossableHebrew
          text={instruction}
          variant="hePrompt"
          accessibilityRole="header"
          glossable={false}
          style={[INSTR, { alignSelf: 'stretch' }]}
        />
      ) : null}
    </View>
  );
}
