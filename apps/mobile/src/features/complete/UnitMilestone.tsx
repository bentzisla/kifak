import {
  checkpointLessonId,
  isReadingUnitId,
  unitBestSentence,
  unitCanDoHeadingHe,
  unitFinishedByStep,
  unitFinishedTitleHe,
  unitMilestoneCanDo,
} from '@app/core';
import { useMemo, useState } from 'react';
import { View, type LayoutRectangle } from 'react-native';

import { getUnit, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { ArabicBlock } from '@/features/lesson/components/ArabicBlock';
import { AudioButton } from '@/features/lesson/components/AudioButton';
import { canDoShort } from '@/features/learn/canDo';
import { unitLabelHe, unitNumberOf } from '@/features/learn/ContinuePath';
import { AppText, Card, Icon, useTheme } from '@/ui';

import { Celebration } from './Celebration';

/*
 * The unit milestone (ADR 0016 §4, §5), shown on Lesson Complete when the step just finished is the last one of its unit:
 * what the learner can now do, the unit's best sentence with a play button, and a bigger celebration than a lesson gets.
 * Deciding that the step finishes the unit and picking the sentence is pure (`packages/core/src/progress/unitMilestone.ts`).
 */

/** The burst is bigger than a lesson's (`Celebration` default 1). */
const MILESTONE_BURST_SCALE = 1.6;

/**
 * Renders nothing unless `lessonId` (a path lesson, or the unit's checkpoint) at path step `stepIndex` is the step that
 * finishes its unit. Replaying that step shows it again.
 */
export function UnitMilestone({ lessonId, stepIndex, showTranslit }: { lessonId: string; stepIndex: number; showTranslit: boolean }) {
  const { theme } = useTheme();
  const steps = useAppStore((s) => s.steps);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const includeSection0 = useAppStore((s) => s.prefs.includeSection0);
  const { play, playing, enabled } = useArabicAudio();
  const [box, setBox] = useState<LayoutRectangle | null>(null);

  const milestone = useMemo(() => {
    // A review or a unit test also carries a step index; only the path step that was really played counts.
    const step = steps[stepIndex];
    if (!step || (step.kind === 'checkpoint' ? checkpointLessonId(step.unitId) : step.lessonId) !== lessonId) return null;
    const finish = unitFinishedByStep(steps, stepIndex);
    if (!finish) return null;
    const unit = getUnit(finish.unitId);
    if (!unit) return null;
    return {
      unitId: finish.unitId,
      titleHe: unit.titleHe,
      canDo: unitMilestoneCanDo(unit, gender, canDoShort),
      sentence: unitBestSentence(unit, finish.by, lexicon, gender),
    };
  }, [steps, stepIndex, lessonId, gender]);

  if (!milestone) return null;
  const { sentence } = milestone;
  const meaning = sentence?.he ?? (sentence?.situationHe ? `המצב: ${sentence.situationHe}` : undefined);
  return (
    <View testID="unit-milestone" onLayout={(e) => setBox(e.nativeEvent.layout)} style={{ position: 'relative' }}>
      <Card variant="raised" style={{ gap: theme.space.s4 }}>
        <AppText variant="heH2" accessibilityRole="header" testID="unit-milestone-title" style={{ textAlign: 'center' }}>
          {isReadingUnitId(milestone.unitId) ? `סיימת את ${unitLabelHe(milestone.unitId)} · ${milestone.titleHe}` : unitFinishedTitleHe(unitNumberOf(milestone.unitId, includeSection0), milestone.titleHe)}
        </AppText>
        {milestone.canDo.length > 0 ? (
          <View style={{ gap: theme.space.s3 }} testID="unit-milestone-can-do">
            <AppText variant="heBodyStrong">{unitCanDoHeadingHe(gender)}</AppText>
            {milestone.canDo.map((line) => (
              <View key={line} style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
                <View style={{ paddingTop: 4 }}>
                  <Icon name="check" size={16} color="success" strokeWidth={3} />
                </View>
                <AppText style={{ flex: 1 }}>{line}</AppText>
              </View>
            ))}
          </View>
        ) : null}
        {sentence ? (
          <View style={{ gap: theme.space.s3, alignItems: 'center' }} testID="unit-milestone-sentence">
            <AppText variant="heBodyStrong" style={{ alignSelf: 'stretch' }}>משפט מהיחידה:</AppText>
            <ArabicBlock text={sentence.source} gender={gender} showTranslit={showTranslit} size="L" />
            {meaning ? (
              <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
                {meaning}
              </AppText>
            ) : null}
            <AudioButton
              size="md"
              testID="unit-milestone-audio"
              label="השמעת המשפט"
              muted={!enabled}
              playing={playing}
              onPress={() => play(sentence.source)}
            />
          </View>
        ) : null}
      </Card>
      {/* Last child, so the stars paint over the card. Nothing under reduce-motion. */}
      <Celebration
        testID="unit-milestone-celebration"
        scale={MILESTONE_BURST_SCALE}
        origin={box ? { x: box.width / 2, y: 28 } : null}
      />
    </View>
  );
}
