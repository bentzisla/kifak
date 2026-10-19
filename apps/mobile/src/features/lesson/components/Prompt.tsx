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
      style={{ textAlign: 'auto', alignSelf: 'stretch' }}
    />
  );
}
