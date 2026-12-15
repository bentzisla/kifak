import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { canDoOfCompletedUnits, knownItems, spokenInLastDays } from '@app/core';
import { course, lexicon, useAppStore } from '@/data';
import { canDoShort } from '@/features/learn/canDo';
import { CollapseControl } from '@/features/whatsNew/CollapseControl';
import { AppText, Card, Icon, useTheme } from '@/ui';

import {
  FADING_LABEL,
  LEARNED_LABEL,
  NOTHING_LEARNED,
  SOLID_LABEL,
  canDoCount,
  canDoTitle,
  fadingHint,
  knowledgeTitle,
  spokenLine,
} from './knowledgeCopy';
import type { ProfileMeasuresData } from './useProfileMeasures';

/** Words and chunks, as the learned-words screen counts them (grammar and frame items are not "words and phrases"). */
const isWordOrPhrase = (itemId: string): boolean => {
  const kind = lexicon[itemId]?.kind;
  return kind === 'word' || kind === 'chunk';
};

function Measure({ value, label, testID, color }: { value: number; label: string; testID: string; color?: 'warning' }) {
  return (
    // Three equal columns (a long label wraps inside its own): with widths from the labels the third measure fell to a
    // line of its own.
    <View style={{ flexBasis: 0, flexGrow: 1, minWidth: 0, gap: 2 }} accessible accessibilityLabel={`${value} ${label}`}>
      <AppText variant="heH2" color={color} testID={testID}>
        {String(value)}
      </AppText>
      <AppText variant="heSmall" color="textSecondary">
        {label}
      </AppText>
    </View>
  );
}

/**
 * "מה את/ה יודע/ת" (ADR 0016 §2): the words and phrases learned, of them the solid (mastered) and the fading ones, the
 * speaking answers of the last seven days, and the can-do lines of the completed units (latest first, collapsed).
 * Beside XP and the streak, which stay as they are. `data` from `useProfileMeasures`; nothing is shown while it loads.
 */
export function KnowledgeCard({ data }: { data: ProfileMeasuresData | undefined }) {
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const [canDoOpen, setCanDoOpen] = useState(false);

  const known = useMemo(() => (data ? knownItems(data.cards, data.now, isWordOrPhrase) : undefined), [data]);
  // `course` is rebuilt when the gender changes, so the lines follow it.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- gender: `course` is rebuilt for it (above)
  const canDo = useMemo(() => canDoOfCompletedUnits(course.units, steps, nextIndex), [steps, nextIndex, gender]);
  if (!data || !known) return null;
  const spoken = spokenInLastDays(data.spokenByDay, data.today);
  const hint = fadingHint(known.fading);

  return (
    <Card variant="raised" testID="profile-knowledge" style={{ gap: theme.space.s5 }}>
      <AppText variant="heH3" accessibilityRole="header">
        {knowledgeTitle(gender)}
      </AppText>

      {known.learned === 0 ? (
        <AppText variant="heSmall" color="textSecondary" testID="knowledge-empty">
          {NOTHING_LEARNED}
        </AppText>
      ) : (
        <View style={{ gap: theme.space.s3 }}>
          <View style={{ flexDirection: 'row', gap: theme.space.s3 }}>
            <Measure value={known.learned} label={LEARNED_LABEL} testID="knowledge-learned" />
            <Measure value={known.solid} label={SOLID_LABEL} testID="knowledge-solid" />
            <Measure value={known.fading} label={FADING_LABEL} testID="knowledge-fading" color={known.fading > 0 ? 'warning' : undefined} />
          </View>
          {hint ? (
            <AppText variant="heSmall" color="textSecondary" testID="knowledge-fading-hint">
              {hint}
            </AppText>
          ) : null}
        </View>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
        <Icon name="mic" size={20} color="primary" />
        <AppText variant="heBody" style={{ flex: 1 }} testID="knowledge-spoken">
          {spokenLine(spoken)}
        </AppText>
      </View>

      {canDo.length > 0 ? (
        <View style={{ gap: theme.space.s3 }}>
          <CollapseControl
            title={canDoTitle(gender)}
            variant="heBodyStrong"
            open={canDoOpen}
            onToggle={() => setCanDoOpen((v) => !v)}
            testID="knowledge-can-do-toggle"
          />
          <AppText variant="heSmall" color="textSecondary">
            {canDoCount(canDo.length)}
          </AppText>
          {canDoOpen ? (
            <View style={{ gap: theme.space.s4 }} testID="knowledge-can-do">
              {canDo.map((unit) => (
                <View key={unit.unitId} style={{ gap: theme.space.s2 }} testID={`knowledge-can-do-${unit.unitId}`}>
                  <AppText variant="heCaption" color="textSecondary">
                    {unit.titleHe}
                  </AppText>
                  {unit.canDo.map((line) => (
                    <View key={line} style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
                      <View style={{ paddingTop: 4 }}>
                        <Icon name="check" size={16} color="success" strokeWidth={3} />
                      </View>
                      <AppText style={{ flex: 1 }}>{canDoShort(line)}</AppText>
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
