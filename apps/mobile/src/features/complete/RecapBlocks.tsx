import { accuracyBandLineHe, accuracyBandOf, heG, resolveGender, type ChallengeMode, type SayableSentence } from '@app/core';
import type { Gender, LexiconItem } from '@app/content-schema';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { ArabicBlock } from '@/features/lesson/components/ArabicBlock';
import { AudioButton } from '@/features/lesson/components/AudioButton';
import { AppText, ArabicText, Card, useTheme } from '@/ui';

/*
 * What the learner takes away from a lesson (ADR 0016 §3), shown on the Lesson Complete screen beside the points:
 * a line that frames the accuracy, one sentence they can now say, and the items worth another look. The picking is pure
 * (`packages/core/src/progress/lessonRecap.ts`); these components only render it.
 */

/** One line under the stats that says what the accuracy means for learning (the weekly report's band, ADR 0008 §4). */
export function AccuracyBandLine({ accuracy, mode }: { accuracy: number; mode: ChallengeMode }) {
  return (
    <AppText variant="heSmall" color="textSecondary" testID="complete-accuracy-band" style={{ textAlign: 'center' }}>
      {accuracyBandLineHe(accuracyBandOf(accuracy), mode)}
    </AppText>
  );
}

/** "עכשיו אפשר להגיד:" — the Arabic of the lesson's last speaking exercise, with its meaning and a play button. */
export function SayableCard({ sentence, showTranslit }: { sentence: SayableSentence; showTranslit: boolean }) {
  const { theme } = useTheme();
  const { play, playing, enabled } = useArabicAudio();
  const gender = useAppStore((s) => s.prefs.addressGender);
  // A speak_respond has no translation of its answer: its situation is shown as such, never as the meaning.
  const meaning = sentence.he ?? (sentence.situationHe ? `המצב: ${sentence.situationHe}` : undefined);
  return (
    <View testID="complete-sayable" style={{ gap: theme.space.s3 }}>
      <AppText variant="heH2" accessibilityRole="header">עכשיו אפשר להגיד:</AppText>
      <Card variant="raised" style={{ gap: theme.space.s3, alignItems: 'center' }}>
        <ArabicBlock text={sentence.source} gender={gender} showTranslit={showTranslit} size="XL" />
        {meaning ? (
          <AppText variant="heSmall" color="textSecondary" testID="complete-sayable-he" style={{ textAlign: 'center' }}>
            {meaning}
          </AppText>
        ) : null}
        <AudioButton
          size="md"
          testID="complete-sayable-audio"
          label="השמעת המשפט"
          muted={!enabled}
          playing={playing}
          onPress={() => play(sentence.source)}
        />
      </Card>
    </View>
  );
}

/** "שווה עוד מבט" — the items answered wrong at least once in the session, in the style of the new-words rows. */
export function WorthAnotherLook({ items, showTranslit }: { items: readonly LexiconItem[]; showTranslit: boolean }) {
  const { theme } = useTheme();
  const { play, enabled } = useArabicAudio();
  const gender = useAppStore((s) => s.prefs.addressGender);
  if (items.length === 0) return null;
  return (
    <View testID="complete-worth-a-look" style={{ gap: theme.space.s3 }}>
      <AppText variant="heH2" accessibilityRole="header">שווה עוד מבט</AppText>
      {items.map((w) => (
        <WordPairRow
          key={w.id}
          he={w.he.map((h) => heG(h, gender)).join(' / ')}
          item={w}
          tier={showTranslit ? 'T3' : 'T0'}
          gender={gender}
          leading={<AudioButton size="sm" testID={`worth-audio-${w.id}`} label="השמעה" muted={!enabled} onPress={() => play(w.id)} />}
        />
      ))}
    </View>
  );
}

/**
 * One word row of the Lesson Complete lists ("מילים חדשות", "שווה עוד מבט"): the Hebrew meaning on the start side, the
 * Arabic on the other. The Arabic may take at most 60% of the row and wraps there: a grammar item's Arabic is a whole
 * paradigm (up to ~130 letters) and used to take the full width, squeezing the Hebrew into a sliver one word per line (a
 * learner report: "a huge amount of white space" in the first row, where a lesson's grammar item usually comes).
 */
export function WordPairRow({
  he,
  item,
  tier,
  gender,
  leading,
  testID,
}: {
  he: string;
  item: Pick<LexiconItem, 'text'>;
  tier: 'T0' | 'T3';
  gender: 'm' | 'f';
  leading?: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: theme.space.s4,
        // A hairline row, not a box per word (vibe-coded audit, finding 7).
        paddingVertical: theme.space.s2,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      }}
    >
      {leading}
      <AppText variant="heBody" color="textSecondary" style={{ flex: 1, minWidth: 0 }}>{he}</AppText>
      <View style={{ flexShrink: 1, minWidth: 0, maxWidth: '60%' }}>
        <ArabicText text={item.text} size="S" tier={tier} gender={gender} />
      </View>
    </View>
  );
}

/**
 * One thing the learner can say now, on the lesson-end hero (docs/plans/2026-11-redesign.md, screen 7): the Arabic, its
 * transliteration and meaning, and a play button, on a translucent row over the unit's colour.
 */
export function CanSayRow({ item, gender, showTranslit }: { item: LexiconItem; gender: Gender | undefined; showTranslit: boolean }) {
  const { theme, colorScheme } = useTheme();
  const { play, enabled } = useArabicAudio();
  const t = resolveGender(item.text, gender ?? 'm');
  return (
    <View
      testID={`can-say-${item.id}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3, borderRadius: 18, paddingHorizontal: theme.space.s4, paddingVertical: theme.space.s2, backgroundColor: colorScheme === 'dark' ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.16)' }}
    >
      <View style={{ flex: 1 }}>
        <ArabicText text={item.text} gender={gender} tier="T0" size="M" color="onPrimaryFill" />
        <AppText variant="heSmall" color="onPrimaryFillMuted" style={{ textAlign: 'auto' }}>
          {[showTranslit ? t.heTranslit : undefined, item.he.join(' / ')].filter(Boolean).join(' · ')}
        </AppText>
      </View>
      <AudioButton size="sm" testID={`can-say-audio-${item.id}`} label="השמעה" muted={!enabled} onPress={() => play(item.id)} />
    </View>
  );
}
