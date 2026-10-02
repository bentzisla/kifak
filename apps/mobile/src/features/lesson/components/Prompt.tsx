import { AppText } from '@/ui';

/** Exercise instruction (heH3, aligned to the start/right edge). */
export function Prompt({ children }: { children: string }) {
  return (
    <AppText variant="heH3" accessibilityRole="header" style={{ textAlign: 'auto', alignSelf: 'stretch' }}>
      {children}
    </AppText>
  );
}
