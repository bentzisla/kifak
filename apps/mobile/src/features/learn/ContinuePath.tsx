import { continueAction, isReadingUnitId, resolveGender, type ContinueAction } from '@app/core';
import { useMemo } from 'react';
import { Text, View } from 'react-native';

import { catchUpGateState, course, getLesson, lexicon, reviewStepState, sectionRefreshState, useAppStore } from '@/data';
import { rowFromRight } from '@/features/lesson/components/layout';
import { AccentProvider, AppText, Button, accentForUnit, useTheme } from '@/ui';

import { heroSubtitle, heroTitle, waitingLine } from './continueHero';
import { GoalRing } from './GoalRing';

function unitIdOf(action: ContinueAction): string | undefined {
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

function ContinueHero({ onContinue }: { onContinue: () => void }) {
  const { theme, colorScheme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const translitPref = useAppStore((s) => s.prefs.translit);
  // The hero follows the transliteration switch; "by stage" (null) shows it, as the early sections do.
  const showTranslit = translitPref !== false;
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const dueCount = useAppStore((s) => s.dueCount);
  const action = useContinueAction();
  const unitId = unitIdOf(action);
  const lesson = action.kind === 'lesson' ? getLesson(action.lessonId) : undefined;

  // The path is finished and nothing is due: LearnScreen shows the "כל הכבוד" notice instead.
  if (action.kind === 'finished') return null;

  const unitLabel = unitId ? unitLabelHe(unitId) : undefined;
  const title = heroTitle(action, { lessonType: lesson?.type, lessonTitle: lesson?.titleHe });
  const subtitle = heroSubtitle(action.kind, { refreshCount: action.kind === 'refresh' || action.kind === 'review' ? action.count : undefined });
  const waiting = waitingLine(action.kind, dueCount);

  // The lesson's new phrases in Arabic (docs/plans/2026-10-ui-redesign.md §3 C2: Arabic is the hero of every main screen).
  const preview = (lesson?.newItems ?? [])
    .map((id) => lexicon[id])
    .filter((item): item is NonNullable<typeof item> => !!item)
    .slice(0, 3)
    .map((item) => resolveGender(item.text, gender));
  const c = theme.colors;
  const arSize = 22;

  return (
    <View
      testID="continue-block"
      style={{ backgroundColor: c.primaryFill, borderRadius: theme.radius.xl, padding: theme.space.s6, gap: theme.space.s4 }}
    >
      <View style={{ flexDirection: rowFromRight, alignItems: 'flex-start', gap: theme.space.s4 }}>
        <View style={{ flex: 1, gap: theme.space.s1 }}>
          <AppText variant="heSmall" color="onPrimaryFillMuted" testID="continue-detail">
            {subtitle}
          </AppText>
          <AppText variant="heH1" color="onPrimaryFill" testID="continue-caption">
            {title}
          </AppText>
        </View>
        <GoalRing todayXp={todayXp} goalXp={goalXp} onFill />
      </View>
      {preview.length > 0 ? (
        <View style={{ gap: theme.space.s2 }} testID="continue-preview">
          <AppText variant="heSmall" color="onPrimaryFillMuted">בשיעור הזה:</AppText>
          <View style={{ flexDirection: rowFromRight, flexWrap: 'wrap', gap: theme.space.s3 }}>
            {preview.map((t) => (
              <View
                key={t.ar}
                style={{ backgroundColor: colorScheme === 'dark' ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.14)', borderRadius: theme.radius.md, paddingHorizontal: theme.space.s4, paddingBottom: theme.space.s2, alignItems: 'center' }}
              >
                <Text accessibilityLanguage="ar" style={{ fontFamily: theme.type.arS.fontFamily, fontSize: arSize, lineHeight: Math.round(arSize * 1.8), color: c.onPrimaryFill, writingDirection: 'rtl' }}>
                  {t.ar}
                </Text>
                {showTranslit ? (
                  <AppText variant="trS" color="onPrimaryFillMuted" style={{ marginTop: -4 }}>
                    {t.heTranslit}
                  </AppText>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {/* What is waiting, in words (ADR 0016 §3): the due reviews, then the step Continue starts. */}
      {waiting ? (
        <AppText variant="heSmall" color="onPrimaryFillMuted" testID="continue-waiting">
          {waiting}
        </AppText>
      ) : null}
      <Button
        testID="continue-path"
        title="המשך"
        variant="secondary"
        size="lg"
        onPress={onContinue}
        fullWidth
        accessibilityLabel={`המשך, ${title}${unitLabel !== undefined ? `, ${unitLabel}` : ''}, ${subtitle}`}
      />
    </View>
  );
}
