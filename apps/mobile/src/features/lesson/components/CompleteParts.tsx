import { UNIT_TEST_PASS_SCORE, UNIT_TEST_SIZE, type Skill, type TestOutOffer } from '@app/core';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useAppStore, type LevelChange } from '@/data';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

/** The four challenge skills in the learner's words (ADR 0008 §4). */
export const SKILL_LABEL_HE: Record<Skill, string> = {
  recognition: 'זיהוי',
  production: 'הפקה',
  listening: 'הקשבה',
  speaking: 'דיבור',
};

/** "מילים שהתחזקו": the words this session graded good or easy (ADR 0008 §7), the first of the honest learning numbers. */
export function StrengthenedStat({ count }: { count: number }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        paddingVertical: theme.space.s4,
        borderRadius: theme.radius.lg,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
      }}
    >
      <AppText variant="heH1" testID="complete-strengthened" style={{ textAlign: 'center' }}>
        {String(count)}
      </AppText>
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
        מילים שהתחזקו
      </AppText>
    </View>
  );
}

/** One "האתגר עלה: <skill>" chip for every skill whose challenge level went up this session (levels going down stay quiet). */
export function LevelUpChips({ changes }: { changes: readonly LevelChange[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const ups = changes.filter((ch) => ch.to > ch.from);
  if (ups.length === 0) return null;
  return (
    <View testID="level-up-chips" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.space.s3 }}>
      {ups.map((ch) => (
        <View
          key={ch.skill}
          testID={`level-up-${ch.skill}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space.s2,
            paddingHorizontal: theme.space.s4,
            paddingVertical: theme.space.s2,
            borderRadius: theme.radius.pill,
            borderWidth: 1,
            borderColor: c.primary,
            backgroundColor: c.primarySoft,
          }}
        >
          <Icon name="fast" size={16} color="onPrimarySoft" />
          <AppText variant="heSmall" style={{ color: c.onPrimarySoft }}>
            {`האתגר עלה: ${SKILL_LABEL_HE[ch.skill]}`}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/**
 * The buttons under a checkpoint that did not pass (ADR 0008 §5: retries are unlimited and a targeted review of the missed
 * lines' items is offered): "חזרה ממוקדת" builds the review of `missedItems` and opens it, "לנסות שוב" replays the
 * checkpoint, "חזרה למסלול" goes back to the path (`complete-continue`, like the Lesson Complete action).
 */
export function CheckpointRetryButtons({
  unitId,
  missedItems,
  armed,
  testOut = false,
}: {
  unitId: string | undefined;
  missedItems: readonly string[];
  armed: boolean;
  /** The checkpoint was reached by the "jump ahead" offer: retrying keeps it a test-out (`?testOut=1`, testID `testout-retry`). */
  testOut?: boolean;
}) {
  const hasCard = useAppStore((s) => missedItems.some((id) => s.cardStability[id] !== undefined));
  const [noReview, setNoReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const canReview = hasCard && !noReview;

  const startReview = async () => {
    if (!armed || busy) return;
    setBusy(true);
    try {
      const lesson = await useAppStore.getState().startTargetedReview([...missedItems], new Date());
      if (lesson) router.replace('/review');
      else setNoReview(true);
    } catch (e) {
      console.warn('[checkpoint] could not build the targeted review', e);
      setNoReview(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12, alignSelf: 'stretch' }}>
      {canReview ? <Button testID="checkpoint-review" title="חזרה ממוקדת" fullWidth disabled={!armed || busy} onPress={() => void startReview()} /> : null}
      {unitId ? (
        <Button
          testID={testOut ? 'testout-retry' : 'checkpoint-retry'}
          title="לנסות שוב"
          variant={canReview ? 'secondary' : 'primary'}
          fullWidth
          disabled={!armed}
          onPress={() => armed && router.replace({ pathname: '/checkpoint/[unitId]', params: testOut ? { unitId, testOut: '1' } : { unitId } })}
        />
      ) : null}
      <Button
        testID="complete-continue"
        title="חזרה למסלול"
        variant="ghost"
        fullWidth
        disabled={!armed}
        onPress={() => armed && router.replace('/learn')}
      />
    </View>
  );
}

/** Where the offer's target is named in the offer card (ADR 0008 §6): the unit's checkpoint, or the short unit test. */
export function testOutTargetHe(target: TestOutOffer['target']): string {
  return target.kind === 'checkpoint'
    ? 'לנקודת הביקורת של היחידה'
    : `למבחן קצר של היחידה (${UNIT_TEST_SIZE} תרגילים, צריך ${Math.round(UNIT_TEST_PASS_SCORE * 100)}%)`;
}

/** "N שיעורים סומנו כהושלמו", with the Hebrew singular for one. */
export function lessonsMarkedHe(n: number): string {
  return n === 1 ? 'שיעור אחד סומן כהושלם' : `${n} שיעורים סומנו כהושלמו`;
}

/**
 * The "jump ahead" offer under the stats of Lesson Complete (ADR 0008 §6): two lessons in a row were easy. "לקפוץ קדימה"
 * (`testout-accept`) opens the unit's checkpoint (as a test-out) or its unit test; the screen's own "סיום" stays the way to
 * carry on with the path. Ignores taps until the screen is `armed`, like every action there.
 */
export function TestOutOfferCard({ offer, armed }: { offer: TestOutOffer; armed: boolean }) {
  const { theme } = useTheme();
  const accept = () => {
    if (!armed) return;
    if (offer.target.kind === 'checkpoint') router.replace({ pathname: '/checkpoint/[unitId]', params: { unitId: offer.unitId, testOut: '1' } });
    else router.replace({ pathname: '/unit-test/[unitId]', params: { unitId: offer.unitId } });
  };
  return (
    <Card variant="soft" testID="testout-offer" style={{ gap: theme.space.s3 }}>
      <AppText variant="heBodyStrong" style={{ textAlign: 'center' }}>
        היחידה הזאת נראית קלה
      </AppText>
      <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} testID="testout-offer-body">
        {`אפשר לקפוץ קדימה: ${testOutTargetHe(offer.target)}. מי שעובר, השיעורים שנשארו ביחידה מסומנים כהושלמו.`}
      </AppText>
      <Button testID="testout-accept" title="לקפוץ קדימה" fullWidth disabled={!armed} onPress={accept} />
    </Card>
  );
}

/** The buttons under a unit test that did not pass: "לנסות שוב" (`testout-retry`, a new draw of the test) and "חזרה למסלול" (`complete-continue`). */
export function TestOutRetryButtons({ unitId, armed }: { unitId: string; armed: boolean }) {
  return (
    <View style={{ gap: 12, alignSelf: 'stretch' }}>
      <Button
        testID="testout-retry"
        title="לנסות שוב"
        fullWidth
        disabled={!armed}
        // `t` changes the draw: the seed is the day and the unit, so without it a retry would be the very same twelve exercises.
        onPress={() => armed && router.replace({ pathname: '/unit-test/[unitId]', params: { unitId, t: String(Date.now()) } })}
      />
      <Button
        testID="complete-continue"
        title="חזרה למסלול"
        variant="ghost"
        fullWidth
        disabled={!armed}
        onPress={() => armed && router.replace('/learn')}
      />
    </View>
  );
}
