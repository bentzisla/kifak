import { lessonOrder } from '@app/content-schema';
import { heG, learnedVocabulary, resolveGender } from '@app/core';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { course, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { SwitchRow } from '@/features/profile/parts';
import { AppText, Card, Icon, Screen, useTheme, type } from '@/ui';

/**
 * Every word and chunk the guided path has already introduced.
 * Hebrew first; a switch lists the Arabic first. A tap reveals the other language.
 */
export function WordsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const [arabicFirst, setArabicFirst] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { play, enabled } = useArabicAudio();

  const rows = useMemo(() => {
    const learned = new Set(learnedVocabulary({ lexicon, lessonOrder: lessonOrder(course), nextIndex }).map((item) => item.id));
    return Object.values(lexicon)
      .filter((item) => learned.has(item.id))
      .map((item) => {
        const text = resolveGender(item.text, gender);
        return { id: item.id, he: heG(item.he[0] ?? '', gender), ar: text.ar, heTranslit: text.heTranslit, audio: item.text };
      })
      .filter((row) => row.he && row.ar)
      .sort((a, b) => (arabicFirst ? a.ar : a.he).localeCompare(arabicFirst ? b.ar : b.he, arabicFirst ? 'ar' : 'he'));
  }, [arabicFirst, gender, nextIndex]);

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s4, paddingBottom: theme.space.s8 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="חזרה"
          testID="words-back"
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2, minHeight: 44 }}
        >
          <View style={{ transform: [{ rotate: '-90deg' }] }}>
            <Icon name="chevronDown" size={22} color="primary" />
          </View>
          <AppText variant="heBodyStrong" color="primary">חזרה</AppText>
        </Pressable>
        <AppText variant="heH1">המילים שלמדת</AppText>
        <Card>
          <SwitchRow
            title="הצגה בערבית"
            note={arabicFirst ? 'המילה בערבית, לחיצה מראה עברית' : 'המילה בעברית, לחיצה מראה ערבית'}
            value={arabicFirst}
            onChange={setArabicFirst}
            testID="words-direction"
          />
        </Card>
        {rows.length === 0 ? (
          <Card variant="soft" testID="words-empty">
            <AppText variant="heBody">עדיין אין מילים. הן יופיעו כאן אחרי השיעורים.</AppText>
          </Card>
        ) : (
          <View style={{ gap: theme.space.s2 }} testID="words-list">
            {rows.map((row) => {
              const open = openId === row.id;
              return (
                <Pressable
                  key={row.id}
                  testID={`word-${row.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  onPress={() => setOpenId(open ? null : row.id)}
                  style={{
                    borderWidth: 2,
                    borderColor: open ? theme.colors.primary : theme.colors.border,
                    borderRadius: theme.radius.lg,
                    backgroundColor: theme.colors.surface,
                    padding: theme.space.s4,
                    gap: theme.space.s2,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
                    {arabicFirst ? (
                      <Text
                        style={{
                          flex: 1,
                          fontFamily: type.arM.fontFamily,
                          fontSize: type.arM.fontSize,
                          lineHeight: type.arM.lineHeight,
                          color: theme.colors.text,
                          textAlign: 'right',
                          writingDirection: 'rtl',
                        }}
                      >
                        {row.ar}
                      </Text>
                    ) : (
                      <AppText variant="heBodyStrong" style={{ flex: 1, textAlign: 'right' }}>
                        {row.he}
                      </AppText>
                    )}
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        play(row.audio);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`השמעה, ${row.he}`}
                      disabled={!enabled}
                      testID={`word-audio-${row.id}`}
                      hitSlop={8}
                    >
                      <Icon name="speaker" size={22} color={enabled ? 'primary' : 'disabledText'} />
                    </Pressable>
                  </View>
                  {open ? (
                    <View testID={`word-gloss-${row.id}`} style={{ gap: 2 }}>
                      {arabicFirst ? (
                        <AppText variant="heBody" style={{ textAlign: 'right' }}>
                          {row.he}
                        </AppText>
                      ) : (
                        <Text
                          style={{
                            fontFamily: type.arM.fontFamily,
                            fontSize: type.arS.fontSize,
                            lineHeight: type.arS.lineHeight,
                            color: theme.colors.text,
                            textAlign: 'right',
                            writingDirection: 'rtl',
                          }}
                        >
                          {row.ar}
                        </Text>
                      )}
                      {row.heTranslit ? (
                        <AppText variant="trS" color="textTertiary" style={{ textAlign: 'right' }}>
                          {row.heTranslit}
                        </AppText>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </Screen>
  );
}
