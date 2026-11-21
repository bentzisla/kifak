import { continueAction, heG, isReadingUnitId, resolveGender, type ContinueAction } from '@app/core';
import { useMemo } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { catchUpGateState, course, getLesson, lexicon, openCatchUpLessons, reviewStepState, sectionRefreshState, useAppStore } from '@/data';
import { endEdge, endMargin, endPadding, rowFromRight } from '@/features/lesson/components/layout';
import { useArabicAudio } from '@/features/audio';
import { Breathe } from '@/features/characters/Breathe';
import { characterImages } from '@/features/characters/art';
import { AccentProvider, Icon, accentForUnit, mk, useTheme } from '@/ui';

import { useHeroZoom } from './HeroZoom';
import { catchUpLine, heroDetail, heroSubtitle, heroTitle, waitingLine } from './continueHero';
import type { ResumeOffer } from './ResumeCard';
import { useUnitHost } from './useUnitHost';

export function unitIdOf(action: ContinueAction): string | undefined {
  if (action.kind === 'lesson' || action.kind === 'catchUp') return action.lessonId.split('.')[0];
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
 * §3, the review step and the catch-up gate, ADR 0023 §4), from the store fields it reads, so the caption always names where Continue really goes and the screen follows
 * every change of them.
 */
export function useContinueAction(): ContinueAction {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const cards = useAppStore((s) => s.cards);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const sectionRefreshes = useAppStore((s) => s.sectionRefreshes);
  const introduced = useAppStore((s) => s.introduced);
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
      });
    },
    [steps, path, cards, lessonProgress, sectionRefreshes, introduced],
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
export function ContinuePath(props: { onContinue: () => void; resume?: ResumeOffer }) {
  const unitId = unitIdOf(useContinueAction());
  return (
    <AccentProvider accent={accentForUnit(unitId)}>
      <ContinueHero {...props} />
    </AccentProvider>
  );
}

/** "עצרת אחרי 6 מתוך 14 תרגילים": how far into the lesson the learner got before it stopped. */
function stoppedLine({ completedGraded, totalGraded }: { completedGraded: number; totalGraded: number }): string {
  return totalGraded > 0 && completedGraded > 0 ? `עצרת אחרי ${completedGraded} מתוך ${totalGraded} תרגילים` : 'השיעור נעצר באמצע';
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
function ContinueHero({ onContinue, resume }: { onContinue: () => void; resume?: ResumeOffer }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const translitPref = useAppStore((s) => s.prefs.translit);
  // The hero follows the transliteration switch; "by stage" (null) shows it, as the early sections do.
  const showTranslit = translitPref !== false;
  const dueCount = useAppStore((s) => s.dueCount);
  const action = useContinueAction();
  const unitId = unitIdOf(action);
  const lesson = action.kind === 'lesson' || action.kind === 'catchUp' ? getLesson(action.lessonId) : undefined;
  // The lesson this hero starts was left midway (I56): the hero picks it up where it stopped, with "להתחיל מחדש" under it.
  const stopped = resume?.snapshot && lesson && resume.snapshot.lessonId === lesson.id ? resume.snapshot : undefined;
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const host = useUnitHost(unitId);
  const art = host ? characterImages(host, 'idle') : undefined;
  const { play, playing } = useArabicAudio();
  const sayId = promiseItem(lesson?.newItems);
  const zoom = useHeroZoom(c.primaryFill, mk(28));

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
      style={{ backgroundColor: c.primaryFill, borderRadius: mk(28), paddingTop: mk(16), paddingHorizontal: mk(16), paddingBottom: mk(14), minHeight: mk(236), overflow: 'hidden' }}
    >
      {art ? (
        // The art is cut at mid-torso: it stands on the card's bottom edge, so the cut is the card's edge, and the button
        // keeps to the other side of it (Ben's report, 2026-11-16: Samira looked sliced above the button).
        <Breathe style={{ position: 'absolute', [endEdge]: mk(-14), bottom: 0, width: mk(110), height: mk(176) }}>
          <Image source={art.full} contentFit="contain" contentPosition="bottom" accessibilityIgnoresInvertColors style={{ width: '100%', height: '100%' }} />
        </Breathe>
      ) : null}
      <View style={{ [endPadding]: art ? mk(80) : 0 }}>
        <Text testID="continue-detail" style={[styles.k, muted]}>
          {detail}
        </Text>
        <Text testID="continue-caption" style={[styles.h5, { color: white }]} accessibilityRole="header">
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
              {/* word and pushed the button off the screen (Ben's report on the u02.l8 catch-up, 2026-11-17). */}
              <Text accessibilityLanguage="ar" style={[styles.ar, say.ar.length > 10 && styles.arLong, { color: white }]}>
                {say.ar}
              </Text>
              <Pressable
                testID="continue-say-audio"
                accessibilityRole="button"
                accessibilityLabel="השמעה"
                onPress={() => play(sayId!)}
                hitSlop={8}
                style={({ pressed }) => ({ width: mk(28), height: mk(28), borderRadius: mk(14), alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.25)', opacity: pressed ? 0.7 : 1 })}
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
        {stopped ? (
          <Text testID="continue-resume-line" style={[styles.say, { color: white }]}>
            {stoppedLine(stopped.state)}
          </Text>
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
        onPress={() => (stopped && resume ? zoom.start(resume.resume) : action.kind === 'lesson' || action.kind === 'catchUp' ? zoom.start(onContinue) : onContinue())}
        style={({ pressed }) => ({ height: mk(44), borderRadius: mk(22), backgroundColor: c.onPrimaryFill, alignItems: 'center', justifyContent: 'center', [endMargin]: art ? mk(84) : 0, transform: [{ scale: pressed ? 0.97 : 1 }] })}
      >
        <Text style={[styles.go, { color: c.primaryFill }]}>
          {stopped ? 'להמשיך' : action.kind === 'lesson' || action.kind === 'catchUp' ? 'יאללה, מתחילים' : 'המשך'}
        </Text>
      </Pressable>
      {stopped && resume ? (
        <Pressable
          testID="continue-restart"
          accessibilityRole="button"
          accessibilityLabel={`להתחיל את ${title} מחדש`}
          onPress={resume.drop}
          hitSlop={6}
          style={({ pressed }) => ({ minHeight: 36, alignItems: 'center', justifyContent: 'center', [endMargin]: art ? mk(84) : 0, opacity: pressed ? 0.7 : 1 })}
        >
          <Text style={[styles.restart, { color: white }]}>להתחיל מחדש</Text>
        </Pressable>
      ) : null}
      {zoom.overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  k: { fontFamily: 'Heebo_700Bold', fontSize: mk(11), lineHeight: mk(16), textAlign: 'auto', writingDirection: 'rtl' },
  h5: { fontFamily: 'Heebo_900Black', fontSize: mk(21), lineHeight: mk(28), marginTop: mk(2), letterSpacing: -0.4, textAlign: 'auto', writingDirection: 'rtl' },
  say: { fontFamily: 'Heebo_600SemiBold', fontSize: mk(11), lineHeight: mk(16), marginTop: mk(12), textAlign: 'auto', writingDirection: 'rtl' },
  ar: { fontFamily: 'NotoNaskhArabic_500Medium', fontSize: mk(30), lineHeight: mk(45), marginTop: mk(-2), writingDirection: 'rtl', flexShrink: 1, minWidth: 0 },
  arLong: { fontSize: mk(22), lineHeight: mk(36), marginTop: mk(2) },
  trw: { fontFamily: 'Heebo_500Medium', fontSize: mk(12), lineHeight: mk(17), textAlign: 'auto', writingDirection: 'rtl' },
  go: { fontFamily: 'Heebo_900Black', fontSize: mk(15) },
  restart: { fontFamily: 'Heebo_700Bold', fontSize: mk(13), textDecorationLine: 'underline' },
});
