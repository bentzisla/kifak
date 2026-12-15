import { continueAction, heG, isReadingUnitId, resolveGender, type ContinueAction } from '@app/core';
import { useMemo } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { catchUpGateState, course, getLesson, lexicon, openCatchUpLessons, pathLineState, reviewStepState, sectionRefreshState, useAppStore } from '@/data';
import { endEdge, endMargin, endPadding, rowFromRight } from '@/features/lesson/components/layout';
import { useArabicAudio } from '@/features/audio';
import { Breathe } from '@/features/characters/Breathe';
import { characterImages } from '@/features/characters/art';
import { mkFont, mkLine, AccentProvider, Icon, accentForUnit, mk, useTheme, balancedProps, balancedStyle } from '@/ui';

import { useHeroZoom } from './HeroZoom';
import { catchUpLine, heroDetail, heroSubtitle, heroTitle, waitingLine } from './continueHero';
import { useUnitHost } from './useUnitHost';

export function unitIdOf(action: ContinueAction): string | undefined {
  if (action.kind === 'lesson' || action.kind === 'catchUp' || action.kind === 'extra') return action.lessonId.split('.')[0];
  if (action.kind === 'checkpoint' || action.kind === 'review') return action.unitId;
  return undefined;
}

/** Planned unit number: units after Section 0 count from 1; Section 0's units (sounds, reading) have none. */
export function unitNumberOf(unitId: string, includeSection0?: boolean): number | undefined {
  void includeSection0;
  let n = 0;
  for (const s of course.course.sections) {
    if (s.id === 0) continue;
    for (const u of s.units) {
      n += 1;
      if (u.id === unitId) return n;
    }
  }
}

/** The unit's caption: "יחידה 3", or "קריאה 2" for a reading unit (ADR 0025: U01 stays unit 1); undefined for u00. */
export function unitLabelHe(unitId: string): string | undefined {
  if (isReadingUnitId(unitId)) return `קריאה ${Number(unitId.slice(1))}`;
  const n = unitNumberOf(unitId);
  return n === undefined ? undefined : `יחידה ${n}`;
}

/**
 * The same decision as the store's `continueAction()` (core's `continueAction` over the section refresh gate, ADR 0009
 * §3, the review step, the catch-up gate, ADR 0023 §4, and the extension lessons of a level in the path, ADR 0036 §6),
 * from the store fields it reads, so the caption always names where Continue really goes and the screen follows every
 * change of them.
 */
export function useContinueAction(): ContinueAction {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const cards = useAppStore((s) => s.cards);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const sectionRefreshes = useAppStore((s) => s.sectionRefreshes);
  const introduced = useAppStore((s) => s.introduced);
  const extrasInPath = useAppStore((s) => s.extrasInPath);
  return useMemo(
    () => {
      const input = { steps, path, cards, lessonProgress, sectionRefreshes, introduced };
      const now = new Date();
      return continueAction({
        path: steps,
        state: path,
        sectionRefresh: sectionRefreshState(input, now).gate,
        reviewStep: reviewStepState(input, now).gate,
        catchUp: catchUpGateState(input),
        extras: pathLineState({ steps, path, lessonProgress, cards, extrasInPath }).gate,
      });
    },
    [steps, path, cards, lessonProgress, sectionRefreshes, introduced, extrasInPath],
  );
}

/**
 * What has to come before the next new step, with its number of items, or null: the section refresh (ADR 0009 §3) or a
 * review step inside the unit (ADR 0019 §2, with the step id of the lesson it follows).
 */
export function useReviewFirst(): { kind: 'refresh'; count: number } | { kind: 'review'; count: number; stepId: string } | null {
  const action = useContinueAction();
  if (action.kind === 'refresh') return { kind: 'refresh', count: action.count };
  if (action.kind === 'review') return { kind: 'review', count: action.count, stepId: action.stepId };
  return null;
}

/**
 * Primary Learn CTA, a hero card: the next step (caption, title, unit and minutes), the daily-goal ring at the end, a
 * line that says what is waiting (`waitingLine`), and one full-width Continue button underneath. `testID="continue-path"` stays on the button the e2e presses.
 */
/** The Continue hero, in the colour of the unit it continues (one accent per unit). */
export function ContinuePath(props: { onContinue: () => void }) {
  const unitId = unitIdOf(useContinueAction());
  return (
    <AccentProvider accent={accentForUnit(unitId)}>
      <ContinueHero {...props} />
    </AccentProvider>
  );
}

/** The phrase the hero promises ("אחרי השיעור תדע להגיד …"): the lesson's first new phrase of two words or more, else its first new item. */
function promiseItem(newItems: readonly string[] | undefined): string | undefined {
  const items = (newItems ?? []).filter((id) => !!lexicon[id] && !id.startsWith('g.'));
  return items.find((id) => (lexicon[id]!.text.ar ?? '').trim().includes(' ')) ?? items[0];
}

/**
 * Today's Continue card (docs/plans/2026-11-redesign.md, screen 1): the unit's colour, what comes next and how long it
 * takes, the name of the lesson, and what the learner will be able to say after it, with its audio. The unit's host
 * character looks in from the far side; the button says "יאללה, מתחילים". `continue-path` stays on the button.
 */
function ContinueHero({ onContinue }: { onContinue: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const translitPref = useAppStore((s) => s.prefs.translit);
  // The hero follows the transliteration switch; "by stage" (null) shows it, as the early sections do.
  const showTranslit = translitPref !== false;
  const dueCount = useAppStore((s) => s.dueCount);
  const action = useContinueAction();
  const unitId = unitIdOf(action);
  const startsLesson = action.kind === 'lesson' || action.kind === 'catchUp' || action.kind === 'extra';
  const lesson = startsLesson ? getLesson(action.lessonId) : undefined;
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const host = useUnitHost(unitId);
  const art = host ? characterImages(host, 'idle') : undefined;
  const { play, playing } = useArabicAudio();
  const sayId = promiseItem(lesson?.newItems);
  const zoom = useHeroZoom(c.primaryFill, mk(28));
  // The character and the room kept for it shrink with a phone narrower than the mockup's 390 pt: at 360 pt the button
  // beside it was too narrow for "יאללה, מתחילים" and cut it at both ends (UX audit 2026-11-21).
  const fit = Math.min(1, useWindowDimensions().width / 390);

  // The path is finished and nothing is due: LearnScreen shows the "כל הכבוד" notice instead.
  if (action.kind === 'finished') return null;

  const unitLabel = unitId ? unitLabelHe(unitId) : undefined;
  const title = heroTitle(action, { lessonType: lesson?.type, lessonTitle: lesson?.titleHe });
  const subtitle = heroSubtitle(action.kind, { refreshCount: action.kind === 'refresh' || action.kind === 'review' ? action.count : undefined });
  const waiting = waitingLine(action.kind, dueCount);
  // A catch-up lesson comes first (ADR 0023 §3 as amended 2026-11-15): say how many are left and where the path goes on.
  const frontier = steps[path.nextIndex];
  const frontierUnit = frontier ? (frontier.kind === 'lesson' ? frontier.lessonId.split('.')[0] : frontier.unitId) : undefined;
  const catchUpNote = action.kind === 'catchUp' ? catchUpLine(openCatchUpLessons(steps, path).length, frontierUnit ? unitLabelHe(frontierUnit) : undefined) : undefined;
  const detail = heroDetail(action.kind, { refreshCount: action.kind === 'refresh' || action.kind === 'review' ? action.count : undefined, unitLabel });
  const say = sayId ? resolveGender(lexicon[sayId]!.text, gender) : undefined;
  const meaning = sayId ? lexicon[sayId]!.he[0] : undefined;
  const white = c.onPrimaryFill;
  const muted = { color: white, opacity: 0.85 };

  // The mockup's `.heroC`, every size through `mk` (the mockup's 284 pt phone scaled to this one). The figure stands on
  // the far side above the button; the text keeps clear of it (Ben, 2026-11-05: no text over a character).
  return (
    <View
      ref={zoom.card}
      testID="continue-block"
      style={{ backgroundColor: c.primaryFill, borderRadius: 24, paddingTop: 20, paddingHorizontal: 20, paddingBottom: 20, minHeight: mk(236), overflow: 'hidden' }}
    >
      {art ? (
        // The art is cut at mid-torso: it stands on the card's bottom edge, so the cut is the card's edge, and the button
        // keeps to the other side of it (Ben's report, 2026-11-16: Samira looked sliced above the button).
        <Breathe style={{ position: 'absolute', [endEdge]: mk(-14) * fit, bottom: 0, width: mk(110) * fit, height: mk(176) * fit }}>
          <Image source={art.full} contentFit="contain" contentPosition="bottom" accessibilityIgnoresInvertColors style={{ width: '100%', height: '100%' }} />
        </Breathe>
      ) : null}
      <View style={{ [endPadding]: art ? mk(80) * fit : 0 }}>
        <Text testID="continue-detail" {...balancedProps} style={[styles.k, muted, balancedStyle]}>
          {detail}
        </Text>
        <Text testID="continue-caption" {...balancedProps} style={[styles.h5, { color: white }, fit < 1 && styles.h5Small, balancedStyle]} accessibilityRole="header">
          {title}
        </Text>
        {catchUpNote ? (
          <Text testID="continue-catch-up" style={[styles.say, muted, { marginTop: mk(4) }]}>
            {catchUpNote}
          </Text>
        ) : null}
        {say ? (
          <View testID="continue-preview">
            <Text style={[styles.say, muted]}>{heG('אחרי השיעור {תדע|תדעי} להגיד', gender)}</Text>
            <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(8) }}>
              {/* A sentence takes a smaller size so it stays on one or two lines: بدّي أحكي عربيّ. broke into three lines of one */}
              {/* word and pushed the button off the screen (Ben's report on the u02.l8 catch-up, 2026-11-17). From 8 letters: صباح الخير */}
              {/* at the full size broke into two lines of one word beside the character (UX audit 2026-11-21). */}
              <Text accessibilityLanguage="ar" style={[styles.ar, say.ar.length > 7 && styles.arLong, say.ar.length > 12 && styles.arLonger, { color: white }]}>
                {say.ar}
              </Text>
              <Pressable
                testID="continue-say-audio"
                accessibilityRole="button"
                accessibilityLabel="השמעה"
                onPress={() => play(sayId!)}
                hitSlop={8}
                style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)', opacity: pressed ? 0.7 : 1 })}
              >
                {playing ? (
                  <Icon name="speaker" size={mk(13)} color="onPrimaryFill" />
                ) : (
                  <View style={{ width: 0, height: 0, marginLeft: 3, borderTopWidth: mk(6), borderBottomWidth: mk(6), borderLeftWidth: mk(9), borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: white }} />
                )}
              </Pressable>
            </View>
            <Text style={[styles.trw, { color: white, opacity: 0.9 }]}>{[showTranslit ? say.heTranslit : undefined, meaning].filter(Boolean).join(' · ')}</Text>
          </View>
        ) : null}
        {/* What is waiting, in words (ADR 0016 §3): the due reviews, then the step Continue starts. */}
        {waiting ? (
          <Text testID="continue-waiting" style={[styles.say, muted]}>
            {waiting}
          </Text>
        ) : null}
      </View>
      <View style={{ flex: 1, minHeight: mk(14) }} />
      <Pressable
        testID="continue-path"
        accessibilityRole="button"
        accessibilityLabel={`המשך, ${title}${unitLabel !== undefined ? `, ${unitLabel}` : ''}, ${subtitle}`}
        onPress={() => (startsLesson ? zoom.start(onContinue) : onContinue())}
        style={({ pressed }) => ({ height: 52, borderRadius: 26, backgroundColor: c.onPrimaryFill, alignItems: 'center', justifyContent: 'center', [endMargin]: art ? mk(84) * fit : 0, transform: [{ scale: pressed ? 0.97 : 1 }] })}
      >
        <Text numberOfLines={1} style={[styles.go, { color: c.primaryFill, fontSize: fit < 1 ? 16 : 18 }]}>{startsLesson ? 'יאללה, מתחילים' : 'המשך'}</Text>
      </Pressable>
      {zoom.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  k: { fontFamily: 'Heebo_500Medium', fontSize: 14, lineHeight: 20, textAlign: 'auto', writingDirection: 'rtl' },
  h5: { fontFamily: 'Heebo_800ExtraBold', fontSize: 28, lineHeight: 36, marginTop: 4, textAlign: 'auto', writingDirection: 'rtl' },
  // A phone narrower than 390 (the art keeps its share of the width): one step down, so a two-word title fits a line.
  h5Small: { fontSize: 24, lineHeight: 32 },
  say: { fontFamily: 'Heebo_500Medium', fontSize: 14, lineHeight: 20, marginTop: 16, textAlign: 'auto', writingDirection: 'rtl' },
  ar: { fontFamily: 'NotoNaskhArabic_500Medium', fontSize: mkFont(30), lineHeight: mkLine(45), marginTop: mk(-2), writingDirection: 'rtl', flexShrink: 1, minWidth: 0 },
  arLong: { fontSize: mkFont(22), lineHeight: mkLine(36), marginTop: mk(2) },
  // Two forms side by side (كيفَك؟ / كيفِك؟) stay on one line beside the character.
  arLonger: { fontSize: mkFont(18), lineHeight: mkLine(30), marginTop: mk(4) },
  trw: { fontFamily: 'Heebo_500Medium', fontSize: 14, lineHeight: 20, textAlign: 'auto', writingDirection: 'rtl' },
  go: { fontFamily: 'Heebo_700Bold', fontSize: 18 },
});
