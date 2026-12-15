import { Pressable, Text, TextInput, View } from 'react-native';

import { mkFont, mkLine, mkRadius,  AppText, Icon, fonts, mk, mockBg2, useTheme } from '@/ui';
import { rowFromRight } from '@/features/lesson/components/layout';

/** "‹ אחורה" link at the top of the words screen. */
export function BackLink({ onPress, testID = 'words-back' }: { onPress: () => void; testID?: string }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="אחורה"
      testID={testID}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2, minHeight: 44 }}
    >
      <View style={{ transform: [{ rotate: '-90deg' }] }}>
        <Icon name="chevronDown" size={22} color="primary" />
      </View>
      <AppText variant="heBodyStrong" color="primary">אחורה</AppText>
    </Pressable>
  );
}

/** Small pill with the number of learned words (or, on the letters tab, "6 מתוך 28 אותיות"). */
export function CountChip({ count, label }: { count: number; label?: string }) {
  const { theme, colorScheme } = useTheme();
  return (
    <View
      testID="words-count"
      accessible
      accessibilityLabel={label ?? `${count} מילים`}
      style={{
        backgroundColor: mockBg2(theme.colors, colorScheme),
        borderRadius: theme.radius.pill,
        paddingHorizontal: mk(10),
        paddingVertical: mk(3),
      }}
    >
      <AppText variant="heSmall" style={{ fontFamily: 'Heebo_700Bold', fontSize: 14, lineHeight: 20 }}>{label ?? `${count} מילים`}</AppText>
    </View>
  );
}

/** The mockup's `.segtop`: two halves on a grey track, the chosen one a raised white pill. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; testID?: string }[]; onChange: (v: T) => void }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: rowFromRight, backgroundColor: mockBg2(c, colorScheme), borderRadius: mkRadius(14), padding: 3 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={o.testID}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={[
              { flex: 1, alignItems: 'center', paddingVertical: mk(6), borderRadius: mkRadius(11) },
              on ? { backgroundColor: colorScheme === 'dark' ? c.surfaceRaised : c.bg, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : null,
            ]}
          >
            <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12.5), lineHeight: mkLine(17), color: on ? c.text : c.textSecondary }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Search field with a clear button; filters as the learner types. */
export function SearchField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s2,
        // The mockup's search: a grey pill with no outline.
        minHeight: mk(38),
        paddingHorizontal: mk(14),
        borderRadius: mkRadius(19),
        backgroundColor: mockBg2(c, colorScheme),
      }}
    >
      <Icon name="search" size={18} color="textTertiary" />
      <TextInput
        testID="words-search"
        value={value}
        onChangeText={onChange}
        placeholder="חיפוש בעברית או בערבית"
        placeholderTextColor={c.textTertiary}
        accessibilityLabel="חיפוש מילים"
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        style={{
          flex: 1,
          paddingVertical: theme.space.s2,
          fontFamily: theme.type.heBody.fontFamily,
          fontSize: mkFont(13),
          color: c.text,
          textAlign: 'auto',
          writingDirection: 'rtl',
        }}
      />
      {value ? (
        <Pressable
          testID="words-search-clear"
          accessibilityRole="button"
          accessibilityLabel="ניקוי החיפוש"
          onPress={() => onChange('')}
          hitSlop={8}
        >
          <Icon name="close" size={18} color="textSecondary" />
        </Pressable>
      ) : null}
    </View>
  );
}
