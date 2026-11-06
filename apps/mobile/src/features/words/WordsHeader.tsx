import { Pressable, TextInput, View } from 'react-native';

import { AppText, Icon, mk, useTheme } from '@/ui';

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

/** Small pill with the number of learned words. */
export function CountChip({ count }: { count: number }) {
  const { theme } = useTheme();
  return (
    <View
      testID="words-count"
      accessible
      accessibilityLabel={`${count} מילים`}
      style={{
        backgroundColor: theme.colors.bgSunken,
        borderRadius: theme.radius.pill,
        paddingHorizontal: mk(10),
        paddingVertical: mk(3),
      }}
    >
      <AppText variant="heSmall" style={{ fontFamily: 'Heebo_800ExtraBold', fontSize: mk(11), lineHeight: mk(16) }}>{String(count)}</AppText>
    </View>
  );
}

/** Search field with a clear button; filters as the learner types. */
export function SearchField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { theme } = useTheme();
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
        borderRadius: mk(19),
        backgroundColor: c.bgSunken,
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
          fontSize: mk(13),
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
