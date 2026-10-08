import { lessonOrder } from '@app/content-schema';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';

import { course, getUnit, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { Divider, SegmentedRow, SwitchRow } from '@/features/profile/parts';
import { AppText, Card, Screen, useTheme } from '@/ui';

import { filterWords } from './filter';
import { groupWords, unitNumber, type GroupMode } from './group';
import { buildWordRows, type WordRow } from './learned';
import { WordRowCard } from './WordRowCard';
import { BackLink, CountChip, SearchField } from './WordsHeader';

type ListItem = { kind: 'header'; key: string; title: string } | { kind: 'row'; key: string; row: WordRow };

/** "יחידה 5 · שמות ומספרים". */
function unitHeading(unitId: string | undefined): string {
  if (!unitId) return 'עוד מילים';
  const n = unitNumber(unitId);
  const title = getUnit(unitId)?.titleHe;
  return [n !== undefined ? `יחידה ${n}` : unitId, title].filter(Boolean).join(' · ');
}

/**
 * Every word and chunk the guided path has already introduced (Practice tab > "המילים שלמדת").
 * Search, grouping by unit or A-B, and a self-test mode that hides the translation until a tap
 * (docs/screens/words.md). The top (back, title, count, search) stays put while the list scrolls.
 */
export function WordsScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const [arabicFirst, setArabicFirst] = useState(false);
  const [selfTest, setSelfTest] = useState(false);
  const [group, setGroup] = useState<GroupMode>('unit');
  const [query, setQuery] = useState('');
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const { play, enabled } = useArabicAudio();

  const rows = useMemo(
    () => buildWordRows({ lexicon, lessonOrder: lessonOrder(course), nextIndex, gender }),
    [gender, nextIndex],
  );

  const items = useMemo<ListItem[]>(() => {
    const out: ListItem[] = [];
    for (const section of groupWords(filterWords(rows, query), group, arabicFirst)) {
      if (group === 'unit') out.push({ kind: 'header', key: `unit-${section.unitId ?? 'other'}`, title: unitHeading(section.unitId) });
      for (const row of section.rows) out.push({ kind: 'row', key: row.id, row });
    }
    return out;
  }, [rows, query, group, arabicFirst]);

  const stickyIndices = useMemo(() => items.flatMap((it, i) => (it.kind === 'header' ? [i] : [])), [items]);

  const toggle = useCallback((id: string) => {
    setRevealed((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const onSelfTest = (on: boolean) => {
    setSelfTest(on);
    setRevealed(new Set());
  };

  const empty = rows.length === 0;

  const controls = (
    <View style={{ gap: theme.space.s4, paddingBottom: theme.space.s3 }}>
      <Card variant="flat" style={{ gap: 4 }}>
        <SwitchRow
          title="תרגול עצמי: להסתיר את התרגום"
          note="לחיצה על מילה מגלה את שאר השפות"
          value={selfTest}
          onChange={onSelfTest}
          testID="words-selftest"
        />
        <Divider />
        <SwitchRow
          title="הצגה בערבית"
          note={arabicFirst ? 'הערבית למעלה' : 'העברית למעלה'}
          value={arabicFirst}
          onChange={setArabicFirst}
          testID="words-direction"
        />
        <Divider />
        <SegmentedRow<GroupMode>
          title="סידור הרשימה"
          value={group}
          onChange={setGroup}
          options={[
            { value: 'unit', label: 'לפי יחידה', testID: 'words-group-unit' },
            { value: 'abc', label: 'א-ב', testID: 'words-group-abc' },
          ]}
        />
      </Card>
    </View>
  );

  return (
    <Screen>
      <View style={{ gap: theme.space.s3, paddingTop: theme.space.s4, paddingBottom: theme.space.s3 }}>
        <BackLink onPress={() => router.back()} />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.s3 }}>
          <AppText variant="heH1" accessibilityRole="header">המילים שלמדת</AppText>
          {empty ? null : <CountChip count={rows.length} />}
        </View>
        {empty ? null : <SearchField value={query} onChange={setQuery} />}
      </View>

      {empty ? (
        <Card variant="soft" testID="words-empty">
          <AppText variant="heBody">עדיין אין מילים. הן יופיעו כאן אחרי השיעורים.</AppText>
        </Card>
      ) : (
        <FlatList
          testID="words-list"
          data={items}
          keyExtractor={(it) => it.key}
          stickyHeaderIndices={stickyIndices.map((i) => i + 1)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          initialNumToRender={20}
          windowSize={9}
          ListHeaderComponent={controls}
          ListEmptyComponent={
            <Card variant="soft" testID="words-no-results">
              <AppText variant="heBody">לא נמצאו מילים שמתאימות לחיפוש.</AppText>
            </Card>
          }
          contentContainerStyle={{ paddingBottom: theme.space.s9 }}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <View style={{ backgroundColor: theme.colors.bg, paddingTop: theme.space.s3, paddingBottom: theme.space.s2 }}>
                <AppText variant="heCaption" color="textSecondary" accessibilityRole="header">
                  {item.title}
                </AppText>
              </View>
            ) : (
              <View style={{ paddingBottom: theme.space.s2 }}>
                <WordRowCard
                  row={item.row}
                  arabicFirst={arabicFirst}
                  selfTest={selfTest}
                  revealed={revealed.has(item.row.id)}
                  onToggle={() => toggle(item.row.id)}
                  onPlay={() => play(item.row.audio)}
                  audioEnabled={enabled}
                />
              </View>
            )
          }
        />
      )}
    </Screen>
  );
}
