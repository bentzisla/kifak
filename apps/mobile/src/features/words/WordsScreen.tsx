import { lessonOrder } from '@app/content-schema';
import { PRACTICE_MAX_ITEMS, completedPathLessonIds, hardItems, retrievability } from '@app/core';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';

import { course, getUnit, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Button, Card, Icon, Screen, mk, useTheme } from '@/ui';
import { minutesFor } from '@/features/practice/PracticeParts';

import { filterWords } from './filter';
import { groupWords, unitNumber, type GroupMode } from './group';
import { filterHardEntries, hardEntries, type HardEntry } from './hard';
import { buildWordRows, type WordRow } from './learned';
import { PairRowCard, WordRowCard } from './WordRowCard';
import { ALPHABET, LettersPanel, useLettersKnown } from './LettersPanel';
import { CountChip, SearchField, Segmented } from './WordsHeader';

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
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const cards = useAppStore((s) => s.cards);
  const confusionPairs = useAppStore((s) => s.confusionPairs);
  // Arabic first by default since the 2026-11 redesign (the mockups' list); the chip turns it back.
  const [arabicFirst, setArabicFirst] = useState(true);
  const [selfTest, setSelfTest] = useState(false);
  const [group, setGroup] = useState<GroupMode>('unit');
  const [view, setView] = useState<WordsView>('all');
  const [query, setQuery] = useState('');
  // The mockup's "מילים | אותיות" (ADR 0025 §5: the letters panel is always there, also for one who already reads).
  const [tab, setTab] = useState<'words' | 'letters'>('words');
  const lettersKnown = useLettersKnown();
  const [revealed, setRevealed] = useState<ReadonlySet<string>>(new Set());
  const { play, enabled } = useArabicAudio();

  const rows = useMemo(
    () =>
      buildWordRows({
        lexicon,
        lessonOrder: lessonOrder(course),
        completedLessonIds: completedPathLessonIds(steps, path, Object.keys(lessonProgress)),
        gender,
      }),
    [gender, steps, path, lessonProgress],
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

  // Signal bars per word from its card's retrievability now (the mockups' list).
  const strengthOf = useCallback(
    (id: string) => {
      const card = cards[id];
      return card ? Math.max(1, Math.min(4, Math.ceil(retrievability(card, new Date()) * 4))) : undefined;
    },
    [cards],
  );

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

  // One row of chips, as in the mockups' Words tab (docs/plans/2026-11-redesign.md, screens 8-9): which words, their order,
  // and the two display toggles. Each chip says what it does (Ben's report 2026-10-21); the order chips hide under
  // "קשות לך", which is not grouped. The toggles are switches to screen readers.
  const controls = (
    // Wrapped, never scrolled sideways: in a row that scrolled, the chips past the edge were hidden and the learner had to
    // find them by dragging (Ben's report on 1.10.49, 2026-11-20, with a large system font).
    <View style={{ gap: 8, marginBottom: 12 }} testID="words-filters">
      {/* Which words and in what order: one row of small chips. */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Chip label="הכול" on={view === 'all'} onPress={() => setView('all')} testID="words-view-all" />
        <Chip label="כדאי לחזק" on={view === 'hard'} onPress={() => setView('hard')} testID="words-view-hard" />
        {view === 'all' ? (
          <>
            <Chip label="לפי יחידה" on={group === 'unit'} onPress={() => setGroup('unit')} testID="words-group-unit" />
            <Chip label="א-ב" on={group === 'abc'} onPress={() => setGroup('abc')} testID="words-group-abc" />
          </>
        ) : null}
      </View>
      {/* How the list shows: two switches that say what they do (Ben, 2026-12-14: "תרגול עצמי" did not say it hides
          the translation). */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Chip label="הסתרת התרגום" icon="eyeOff" toggle on={selfTest} onPress={() => onSelfTest(!selfTest)} testID="words-selftest" />
        <Chip label="ערבית למעלה" icon="swap" toggle on={arabicFirst} onPress={() => setArabicFirst(!arabicFirst)} testID="words-direction" />
      </View>
    </View>
  );
  const selfTestNote = selfTest ? (
    <AppText variant="heSmall" color="textSecondary" style={{ marginBottom: theme.space.s2 }}>
      התרגום מוסתר. לחיצה על מילה מגלה אותו.
    </AppText>
  ) : null;

  return (
    <Screen>
      <View style={{ gap: theme.space.s3, paddingTop: theme.space.s4, paddingBottom: theme.space.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: theme.space.s3 }}>
          <AppText variant="heDisplay" accessibilityRole="header" style={{ fontFamily: 'Heebo_900Black', fontSize: mk(28), lineHeight: mk(36), letterSpacing: -0.8 }}>מילים</AppText>
          {tab === 'letters' ? <CountChip count={lettersKnown} label={`${lettersKnown} מתוך ${ALPHABET.length} אותיות`} /> : empty ? null : <CountChip count={rows.length} />}
        </View>
        <Segmented
          value={tab}
          options={[
            { value: 'words', label: 'מילים', testID: 'words-tab-words' },
            { value: 'letters', label: 'אותיות', testID: 'words-tab-letters' },
          ]}
          onChange={setTab}
        />
        {empty || tab === 'letters' ? null : <SearchField value={query} onChange={setQuery} />}
      </View>

      {tab === 'letters' ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: theme.space.s6 }}>
          <LettersPanel />
        </ScrollView>
      ) : empty ? (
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
          ListHeaderComponent={<>{controls}{selfTestNote}</>}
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
          contentContainerStyle={{ paddingBottom: theme.space.s9 + 72 }}
          renderItem={({ item }) =>
            item.kind === 'header' ? (
              <View style={{ backgroundColor: theme.colors.bg, paddingTop: theme.space.s3, paddingBottom: theme.space.s2 }}>
                <AppText variant="heCaption" color="textTertiary" accessibilityRole="header" style={{ fontFamily: 'Heebo_800ExtraBold', fontSize: mk(11.5), lineHeight: mk(16) }}>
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
                  strength={strengthOf(item.row.id)}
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
      {empty || tab === 'letters' ? null : <ReviewFab />}
    </Screen>
  );
}

/**
 * The mockup's "לחזק 8 מילים · 3 דק׳": a floating ink button over the list that starts a review of the words that are
 * starting to fade (the same review as Today's card). Hidden when nothing is due.
 */
function ReviewFab() {
  const { theme } = useTheme();
  const router = useRouter();
  const dueCount = useAppStore((s) => s.dueCount);
  const [busy, setBusy] = useState(false);
  if (dueCount === 0) return null;
  const session = Math.min(dueCount, PRACTICE_MAX_ITEMS);
  const start = async () => {
    setBusy(true);
    try {
      if (await useAppStore.getState().startReview(new Date())) router.push('/review');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: theme.space.gutter, right: theme.space.gutter, bottom: theme.space.s3 }}>
      <Button
        testID="words-review"
        title={`לחזק ${session === 1 ? 'מילה אחת' : `${session} מילים`} · ${minutesFor(session)} דק׳`}
        variant="ink"
        fullWidth
        disabled={busy}
        onPress={() => void start()}
      />
    </View>
  );
}

/**
 * A filter chip, 32 dp high: ink when chosen. A `toggle` chip is a switch (on / off) to screen readers, with an icon that
 * says what it does; the others pick one of a set.
 */
function Chip({ label, on, onPress, testID, toggle, icon }: { label: string; on: boolean; onPress: () => void; testID: string; toggle?: boolean; icon?: 'eyeOff' | 'swap' }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={toggle ? 'switch' : 'button'}
      accessibilityState={toggle ? { checked: on } : { selected: on }}
      hitSlop={{ top: 8, bottom: 8 }}
      style={({ pressed }) => ({
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 6,
        backgroundColor: on ? c.text : c.bg,
        borderWidth: 1,
        borderColor: on ? c.text : c.border,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={16} color={on ? 'bg' : 'textSecondary'} strokeWidth={2} /> : null}
      <AppText variant="heSmall" style={{ color: on ? c.bg : c.text, fontFamily: 'Heebo_700Bold', fontSize: 14, lineHeight: 20 }}>
        {label}
      </AppText>
    </Pressable>
  );
}

