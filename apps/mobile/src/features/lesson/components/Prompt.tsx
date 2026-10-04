import { GlossableHebrew } from './WordGloss';

/** Exercise instruction (heH3, aligned to the start/right edge). Known Hebrew words open the Arabic. */
export function Prompt({ children }: { children: string }) {
  return (
    <GlossableHebrew
      text={children}
      variant="heH3"
      accessibilityRole="header"
      style={{ textAlign: 'auto', alignSelf: 'stretch' }}
    />
  );
}
