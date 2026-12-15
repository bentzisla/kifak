import { resolveGender } from '@app/core';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { course, getUnit, lexicon, useAppStore } from '@/data';
import { unitNumbers } from '@/features/profile/voiceCopy';
import { mkFont, mkLine, mkRadius,  AccentProvider, AppText, Button, Icon, accentForUnit, fonts, mk, mockBg2, space, useTheme } from '@/ui';

import { rowFromRight, startEdge } from './layout';

export type IntroStat = { value: string; label: string };

/**
 * The mockup's session intro (screens "מבחן יחידה", "רענון", the checkpoint's opening): a plain header with the screen's
 * name and a back mark, then either the unit's coloured card (`hero`) or a heading with a line under it, a row of grey
 * figure tiles, a quiet note, anything else (`children`) and the ink start button at the bottom.
 */
export function SessionIntro({
  title,
  unitId,
  hero = false,
  heading,
  sub,
  stats,
  note,
  children,
  startLabel,
  startTestID,
  onStart,
  testID,
  titleTestID,
  childrenAfterStats = false,
}: {
  title: string;
  titleTestID?: string;
  /** The extra content under the figures (the checkpoint's rubric) rather than above them (the refresh's words). */
  childrenAfterStats?: boolean;
  unitId?: string;
  /** The unit's card in its colour: "יחידה n", its name, and one of its words large. */
  hero?: boolean;
  heading?: string;
  sub?: string;
  stats: IntroStat[];
  note?: string;
  children?: ReactNode;
  startLabel: string;
  startTestID: string;
  onStart: () => void;
  testID?: string;
}) {
  const body = (
    <Body
      title={title}
      unitId={unitId}
      hero={hero}
      heading={heading}
      sub={sub}
      stats={stats}
      note={note}
      startLabel={startLabel}
      startTestID={startTestID}
      onStart={onStart}
      testID={testID}
      titleTestID={titleTestID}
      childrenAfterStats={childrenAfterStats}
    >
      {children}
    </Body>
  );
  return unitId ? <AccentProvider accent={accentForUnit(unitId)}>{body}</AccentProvider> : body;
}

function Body(p: Parameters<typeof SessionIntro>[0]) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const back = () => (router.canGoBack() ? router.back() : router.replace('/learn'));
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]} testID={p.testID}>
      <View style={styles.header}>
        <AppText style={[styles.headerTitle, { color: c.text }]} accessibilityRole="header" testID={p.titleTestID}>
          {p.title}
        </AppText>
        <Pressable testID="intro-back" accessibilityRole="button" accessibilityLabel="חזרה" onPress={back} hitSlop={10} style={styles.back}>
          <Icon name="back" size={22} color="textSecondary" />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {p.hero && p.unitId ? <UnitHero unitId={p.unitId} /> : null}
        {p.heading ? (
          <View style={{ gap: mk(4) }}>
            <Text style={[styles.heading, { color: c.text }]}>{p.heading}</Text>
            {p.sub ? <AppText style={[styles.sub, { color: c.textSecondary }]}>{p.sub}</AppText> : null}
          </View>
        ) : null}
        {p.childrenAfterStats ? null : p.children}
        <View style={styles.stats}>
          {p.stats.map((s) => (
            <View key={s.label} style={[styles.stat, { backgroundColor: mockBg2(c, colorScheme) }]}>
              <Text style={[styles.statValue, { color: c.text }]}>{s.value}</Text>
              <Text style={[styles.statLabel, { color: c.textSecondary }]}>{s.label}</Text>
            </View>
          ))}
        </View>
        {p.note ? <AppText style={[styles.sub, { color: c.textSecondary }]}>{p.note}</AppText> : null}
        {p.childrenAfterStats ? p.children : null}
      </ScrollView>
      <View style={styles.bottom}>
        <Button title={p.startLabel} fullWidth testID={p.startTestID} onPress={p.onStart} />
      </View>
    </SafeAreaView>
  );
}

/** The mockup's unit card: the unit's colour, "יחידה n" over its name on one side, one of its words large on the other. */
function UnitHero({ unitId }: { unitId: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender) ?? 'm';
  const unit = getUnit(unitId);
  const n = unitNumbers(course.course.sections).get(unitId);
  const word = unit?.newItems.map((id) => lexicon[id]).find((it) => it && it.kind === 'word');
  const ar = word ? resolveGender(word.text, gender).ar : undefined;
  return (
    <View style={[styles.hero, { backgroundColor: c.primaryFill }]} testID="intro-unit">
      <View style={{ flex: 1, gap: 2 }}>
        {n !== undefined ? <Text style={[styles.heroKicker, { color: c.onPrimaryFill }]}>{`יחידה ${n}`}</Text> : null}
        <Text style={[styles.heroTitle, { color: c.onPrimaryFill }]}>{unit?.titleHe ?? ''}</Text>
      </View>
      {ar ? <Text style={[styles.heroAr, { color: c.onPrimaryFill }]}>{ar}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { height: mk(44), justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.gutter },
  headerTitle: { fontFamily: fonts.fontUi[800], fontSize: mkFont(14), lineHeight: mkLine(20) },
  back: { position: 'absolute', [startEdge]: space.gutter, top: 0, bottom: 0, justifyContent: 'center' },
  scroll: { paddingHorizontal: space.gutter, paddingTop: mk(10), paddingBottom: space.s6, gap: mk(12) },
  hero: { flexDirection: rowFromRight, alignItems: 'center', borderRadius: mkRadius(22), paddingHorizontal: mk(18), paddingVertical: mk(22), gap: mk(12) },
  heroKicker: { fontFamily: fonts.fontUi[800], fontSize: mkFont(11), lineHeight: mkLine(15), opacity: 0.85, textAlign: 'auto' },
  heroTitle: { fontFamily: fonts.fontUi[900], fontSize: mkFont(19), lineHeight: mkLine(25), textAlign: 'auto' },
  heroAr: { fontFamily: fonts.fontAr[700], fontSize: mkFont(34), lineHeight: mkLine(52) },
  heading: { fontFamily: fonts.fontUi[900], fontSize: mkFont(18), lineHeight: Math.round(mk(18) * 1.3), textAlign: 'auto' },
  sub: { fontFamily: fonts.fontUi[400], fontSize: mkFont(12.5), lineHeight: Math.round(mk(12.5) * 1.55), textAlign: 'auto' },
  stats: { flexDirection: rowFromRight, gap: mk(8) },
  stat: { flex: 1, borderRadius: mkRadius(16), paddingVertical: mk(12), alignItems: 'center', gap: 2 },
  statValue: { fontFamily: fonts.fontUi[900], fontSize: mkFont(20), lineHeight: mkLine(26) },
  statLabel: { fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(15) },
  bottom: { paddingHorizontal: space.gutter, paddingBottom: space.s5, paddingTop: space.s3 },
});
