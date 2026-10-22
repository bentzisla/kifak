import { Pressable, TextInput, View } from 'react-native';

import { AppText, Icon, useTheme } from '@/ui';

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
        backgroundColor: theme.colors.primarySoft,
        borderRadius: theme.radius.pill,
        paddingHorizontal: theme.space.s3,
        paddingVertical: theme.space.s1,
      }}
    >
      <AppText variant="heCaption" color="onPrimarySoft">{`${count} מילים`}</AppText>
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
        minHeight: 48,
        paddingHorizontal: theme.space.s4,
        borderRadius: theme.radius.md,
        borderWidth: 2,
        borderColor: c.border,
        backgroundColor: c.surface,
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
          fontSize: theme.type.heBody.fontSize,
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
