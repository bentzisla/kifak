import { lessonOrder } from '@app/content-schema';
import { hardItems } from '@app/core';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, View } from 'react-native';

import { course, getUnit, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Card, FilterChip, Screen, useTheme } from '@/ui';

import { filterWords } from './filter';
import { groupWords, unitNumber, type GroupMode } from './group';
import { filterHardEntries, hardEntries, type HardEntry } from './hard';
import { buildWordRows, type WordRow } from './learned';
import { PairRowCard, WordRowCard } from './WordRowCard';
import { BackLink, CountChip, SearchField } from './WordsHeader';

type ListItem = { kind: 'header'; key: string; title: string } | { kind: 'row'; key: string; row: WordRow } | { kind: 'hard'; key: string; entry: HardEntry };

/** What the list shows: every learned word, or only the ones that are hard for the learner (ADR 0018 §3). */
type WordsView = 'all' | 'hard';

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
  const cards = useAppStore((s) => s.cards);
  const confusionPairs = useAppStore((s) => s.confusionPairs);
  const [arabicFirst, setArabicFirst] = useState(false);
  const [selfTest, setSelfTest] = useState(false);
  const [group, setGroup] = useState<GroupMode>('unit');
  const [view, setView] = useState<WordsView>('all');
  const [query, setQuery] = useState('');
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const { play, enabled } = useArabicAudio();

  const rows = useMemo(
    () => buildWordRows({ lexicon, lessonOrder: lessonOrder(course), nextIndex, gender }),
    [gender, nextIndex],
  );

  const hard = useMemo(() => hardEntries(hardItems(cards, confusionPairs), rows), [cards, confusionPairs, rows]);

  const items = useMemo<ListItem[]>(() => {
    const out: ListItem[] = [];
    if (view === 'hard') {
      // Pairs first, each under its own heading; the leeches after them (hardEntries keeps that order).
      let heading: HardEntry['kind'] | undefined;
      for (const entry of filterHardEntries(hard, query)) {
        if (entry.kind !== heading) {
          heading = entry.kind;
          out.push({ kind: 'header', key: `hard-${entry.kind}`, title: entry.kind === 'pair' ? 'מילים שמתבלבלים ביניהן' : 'מילים שקשה לזכור' });
        }
        out.push({ kind: 'hard', key: entry.key, entry });
      }
      return out;
    }
    for (const section of groupWords(filterWords(rows, query), group, arabicFirst)) {
      if (group === 'unit') out.push({ kind: 'header', key: `unit-${section.unitId ?? 'other'}`, title: unitHeading(section.unitId) });
      for (const row of section.rows) out.push({ kind: 'row', key: row.id, row });
    }
    return out;
  }, [rows, query, group, arabicFirst, view, hard]);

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

  const renderHard = (entry: HardEntry) => {
    if (entry.kind === 'pair') {
      return (
        <PairRowCard
          a={entry.a}
          b={entry.b}
          arabicFirst={arabicFirst}
          onPlay={(row) => play(row.audio)}
          audioEnabled={enabled}
          selfTest={selfTest}
          revealed={(id) => revealed.has(id)}
          onToggle={toggle}
        />
      );
    }
    return (
      <WordRowCard
        row={entry.row}
        arabicFirst={arabicFirst}
        selfTest={selfTest}
        revealed={revealed.has(entry.row.id)}
        onToggle={() => toggle(entry.row.id)}
        onPlay={() => play(entry.row.audio)}
        audioEnabled={enabled}
      />
    );
  };

  const empty = rows.length === 0;

  // One row of chips instead of a card of switches and segmented rows (R8): the first screen is the words, not the filters.
  const controls = (
    <View style={{ gap: theme.space.s2, paddingBottom: theme.space.s3 }} testID="words-filters">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space.s2 }}>
        <FilterChip role="checkbox" label="תרגול עצמי" selected={selfTest} onPress={() => onSelfTest(!selfTest)} testID="words-selftest" />
        <FilterChip role="checkbox" label="ערבית למעלה" selected={arabicFirst} onPress={() => setArabicFirst(!arabicFirst)} testID="words-direction" />
        <View style={{ width: 1, alignSelf: 'stretch', marginVertical: theme.space.s2, backgroundColor: theme.colors.border }} />
        <FilterChip label="הכול" selected={view === 'all'} onPress={() => setView('all')} testID="words-view-all" />
        <FilterChip label="קשות לך" selected={view === 'hard'} onPress={() => setView('hard')} testID="words-view-hard" />
        {view === 'all' ? (
          <>
            <View style={{ width: 1, alignSelf: 'stretch', marginVertical: theme.space.s2, backgroundColor: theme.colors.border }} />
            <FilterChip label="לפי יחידה" selected={group === 'unit'} onPress={() => setGroup('unit')} testID="words-group-unit" />
            <FilterChip label="א-ב" selected={group === 'abc'} onPress={() => setGroup('abc')} testID="words-group-abc" />
          </>
        ) : null}
      </View>
      {selfTest ? (
        <AppText variant="heSmall" color="textSecondary">
          לחיצה על מילה מגלה את שאר השפות
        </AppText>
      ) : null}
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
            view === 'hard' && hard.length === 0 ? (
              <Card variant="soft" testID="words-hard-empty">
                <AppText variant="heBody">אין כרגע מילים שקשות לך</AppText>
              </Card>
            ) : (
              <Card variant="soft" testID="words-no-results">
                <AppText variant="heBody">לא נמצאו מילים שמתאימות לחיפוש.</AppText>
              </Card>
            )
          }
          contentContainerStyle={{ paddingBottom: theme.space.s9 }}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <View style={{ backgroundColor: theme.colors.bg, paddingTop: theme.space.s3, paddingBottom: theme.space.s2 }}>
                <AppText variant="heCaption" color="textSecondary" accessibilityRole="header">
                  {item.title}
                </AppText>
              </View>
            ) : item.kind === 'hard' ? (
              <View style={{ paddingBottom: theme.space.s2 }}>
                {renderHard(item.entry)}
              </View>
            ) : (
              <View>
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
