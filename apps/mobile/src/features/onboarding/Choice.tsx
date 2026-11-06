import { textAlignStart } from '@/features/lesson/components/layout';
import { AppText, FocusPressable, fonts, mk, useTheme } from '@/ui';

type Props = {
  testID: string;
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
};

/**
 * Single-select option, the mockup's `.gopt`: a rounded card with a hairline and a deeper bottom edge, the title in heavy
 * type and a quiet line under it. Selected (`.gopt.on`): a 2 pt edge in the unit colour on a soft tint of it.
 */
export function Choice({ testID, title, subtitle, selected, onPress }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <FocusPressable
      ringRadius={mk(16)}
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      // React Native Web drops accessibilityState; the ARIA attribute is what the web reads.
      {...({ 'aria-checked': selected } as object)}
      style={({ pressed }) => ({
        minHeight: mk(52),
        justifyContent: 'center',
        gap: 1,
        borderRadius: mk(16),
        borderWidth: selected ? 2 : 1.5,
        borderBottomWidth: selected ? 2 : 3.5,
        borderColor: selected ? c.primary : c.border,
        backgroundColor: selected ? c.primarySoft : c.bg,
        paddingHorizontal: mk(14),
        paddingVertical: mk(10),
        transform: [{ scale: pressed ? 0.99 : 1 }],
      })}
    >
      <AppText variant="heBodyStrong" style={{ fontFamily: fonts.fontUi[800], fontSize: mk(14), lineHeight: mk(20), color: c.text, textAlign: textAlignStart }}>{title}</AppText>
      {subtitle ? (
        <AppText variant="heSmall" style={{ fontFamily: fonts.fontUi[600], fontSize: mk(11), lineHeight: mk(15), color: c.textSecondary, textAlign: textAlignStart }}>{subtitle}</AppText>
      ) : null}
    </FocusPressable>
  );
}
