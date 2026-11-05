import { continueAction, isReadingUnitId, resolveGender, type ContinueAction } from '@app/core';
import { useMemo } from 'react';
import { Image } from 'expo-image';
import { Pressable, Text, View } from 'react-native';

import { catchUpGateState, course, getLesson, lexicon, reviewStepState, sectionRefreshState, useAppStore } from '@/data';
import { endEdge, endPadding, rowFromRight } from '@/features/lesson/components/layout';
import { useArabicAudio } from '@/features/audio';
import { characterImages } from '@/features/characters/art';
import { AccentProvider, AppText, Button, Icon, accentForUnit, useTheme } from '@/ui';

import { heroSubtitle, heroTitle, waitingLine } from './continueHero';
import { useUnitHost } from './useUnitHost';

export function unitIdOf(action: ContinueAction): string | undefined {
  if (action.kind === 'lesson') return action.lessonId.split('.')[0];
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
  const lesson = action.kind === 'lesson' ? getLesson(action.lessonId) : undefined;
  const host = useUnitHost(unitId);
  const art = host ? characterImages(host, 'idle') : undefined;
  const { play, playing } = useArabicAudio();
  const sayId = promiseItem(lesson?.newItems);

  // The path is finished and nothing is due: LearnScreen shows the "כל הכבוד" notice instead.
  if (action.kind === 'finished') return null;

  const unitLabel = unitId ? unitLabelHe(unitId) : undefined;
  const title = heroTitle(action, { lessonType: lesson?.type, lessonTitle: lesson?.titleHe });
  const subtitle = heroSubtitle(action.kind, { refreshCount: action.kind === 'refresh' || action.kind === 'review' ? action.count : undefined });
  const waiting = waitingLine(action.kind, dueCount);
  const detail = [unitLabel, subtitle].filter(Boolean).join(' · ');
  const say = sayId ? resolveGender(lexicon[sayId]!.text, gender) : undefined;
  const meaning = sayId ? lexicon[sayId]!.he[0] : undefined;
  // The figure's zone: the art never sits under the text (Ben, 2026-11-05), so the text keeps clear of it.
  const ART_W = 120;

  return (
    <View
      testID="continue-block"
      style={{ backgroundColor: c.primaryFill, borderRadius: 28, padding: theme.space.s5, paddingBottom: theme.space.s4, gap: theme.space.s4, overflow: 'hidden' }}
    >
      {art ? (
        <Image
          source={art.full}
          contentFit="contain"
          contentPosition="bottom"
          accessibilityIgnoresInvertColors
          style={{ position: 'absolute', [endEdge]: -12, bottom: 64, width: ART_W + 24, height: 170 }}
        />
      ) : null}
      <View style={{ gap: 2, [endPadding]: art ? ART_W : 0 }}>
        <AppText variant="heSmall" color="onPrimaryFillMuted" testID="continue-detail">
          {detail}
        </AppText>
        <AppText variant="heH1" color="onPrimaryFill" testID="continue-caption">
          {title}
        </AppText>
      </View>
      {say ? (
        <View style={{ gap: 2, [endPadding]: art ? ART_W : 0 }} testID="continue-preview">
          <AppText variant="heSmall" color="onPrimaryFillMuted">
            {'אחרי השיעור {תדע|תדעי} להגיד'}
          </AppText>
          <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: theme.space.s3 }}>
            <Text accessibilityLanguage="ar" style={{ fontFamily: theme.type.arM.fontFamily, fontSize: 30, lineHeight: 52, color: c.onPrimaryFill, writingDirection: 'rtl', flexShrink: 1 }}>
              {say.ar}
            </Text>
            <Pressable
              testID="continue-say-audio"
              accessibilityRole="button"
              accessibilityLabel="השמעה"
              onPress={() => play(sayId!)}
              hitSlop={8}
              style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', opacity: pressed ? 0.7 : 1 })}
            >
              <Icon name={playing ? 'speaker' : 'play'} size={18} color="onPrimaryFill" />
            </Pressable>
          </View>
          <AppText variant="heSmall" color="onPrimaryFillMuted">
            {[showTranslit ? say.heTranslit : undefined, meaning].filter(Boolean).join(' · ')}
          </AppText>
        </View>
      ) : null}
      {/* What is waiting, in words (ADR 0016 §3): the due reviews, then the step Continue starts. */}
      {waiting ? (
        <AppText variant="heSmall" color="onPrimaryFillMuted" testID="continue-waiting" style={{ [endPadding]: art ? ART_W : 0 }}>
          {waiting}
        </AppText>
      ) : null}
      <Button
        testID="continue-path"
        title={action.kind === 'lesson' ? 'יאללה, מתחילים' : 'המשך'}
        variant="secondary"
        size="lg"
        onPress={onContinue}
        fullWidth
        accessibilityLabel={`המשך, ${title}${unitLabel !== undefined ? `, ${unitLabel}` : ''}, ${subtitle}`}
      />
    </View>
  );
}
