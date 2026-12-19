import { Pressable, Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, Card, fonts, mk, useTheme, type } from '@/ui';

import { firstFormOf, type WordRow } from './learned';

type Props = {
  row: WordRow;
  /** How well the word is held, 1 to 4 (signal bars, from its FSRS retrievability); none for a word without a card. */
  strength?: number;
  /** Arabic on the first line (and as the only visible language in self-test mode). */
  arabicFirst: boolean;
  /** Self-test: only the first language shows until the row is tapped. */
  selfTest: boolean;
  revealed: boolean;
  onToggle: () => void;
  onPlay: () => void;
  audioEnabled: boolean;
};

function ArabicLine({ ar, small }: { ar: string; small?: boolean }) {
  const { theme } = useTheme();
  const scale = useAppStore((s) => s.prefs.arabicScale);
  // The mockup's `.wr .ar`: 21 pt on its 284 pt screen.
  const base = small ? { fontFamily: type.arS.fontFamily, fontSize: type.arS.fontSize, lineHeight: type.arS.lineHeight } : { fontFamily: fonts.fontAr[500], fontSize: mkFont(19), lineHeight: mkLine(30.5) };
  return (
    <Text
      style={{
        fontFamily: base.fontFamily,
        fontSize: base.fontSize * scale,
        lineHeight: base.lineHeight * scale,
        color: theme.colors.text,
        textAlign: 'auto',
        writingDirection: 'rtl',
      }}
    >
      {ar}
    </Text>
  );
}

function PlayButton({ row, onPlay, enabled }: { row: WordRow; onPlay: () => void; enabled: boolean }) {
  const { theme, colorScheme } = useTheme();
  return (
    <Pressable
      onPress={(e) => {
        e.stopPropagation();
        onPlay();
      }}
      accessibilityRole="button"
      accessibilityLabel={`השמעה, ${row.he}`}
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      testID={`word-audio-${row.id}`}
      hitSlop={4}
      style={{
        width: mk(28),
        height: mk(28),
        borderRadius: mkRadius(14),
        alignItems: 'center',
        justifyContent: 'center',
        // The mockup's list: a soft grey disc, no outline.
        backgroundColor: colorScheme === 'dark' ? theme.colors.surface : theme.colors.bgSunken,
        opacity: enabled ? 1 : 0.5,
      }}
    >
      {/* The mockup's `.pl::before`: a small solid triangle. */}
      <View style={{ width: 0, height: 0, marginLeft: 1, borderTopWidth: mk(4), borderBottomWidth: mk(4), borderLeftWidth: mk(7), borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: enabled ? theme.colors.text : theme.colors.disabledText }} />
    </Pressable>
  );
}

type SelfTest = { selfTest: boolean; revealed: (id: string) => boolean; onToggle: (id: string) => void };

/**
 * Hebrew, Arabic and transliteration of one word, with its play button below (one half of a pair card). In self-test mode
 * only the first language shows until the half is tapped, as in a word row.
 */
function PairHalf({ row, arabicFirst, onPlay, audioEnabled, selfTest, revealed, onToggle }: { row: WordRow; arabicFirst: boolean; onPlay: () => void; audioEnabled: boolean } & SelfTest) {
  const hebrew = (
    <AppText variant="heBodyStrong" style={{ textAlign: 'auto' }}>
      {row.he}
    </AppText>
  );
  const arabic = <ArabicLine ar={row.ar} />;
  const shown = !selfTest || revealed(row.id);
  const body = (
    <>
      {arabicFirst ? arabic : hebrew}
      {shown ? (
        <View testID={selfTest ? `word-gloss-${row.id}` : undefined} style={{ gap: 2, alignItems: 'flex-start' }}>
          {arabicFirst ? hebrew : arabic}
          {row.heTranslit ? (
            <AppText variant="trS" color="textTertiary" style={{ textAlign: 'auto' }}>
              {row.heTranslit}
            </AppText>
          ) : null}
        </View>
      ) : null}
      <View style={{ paddingTop: 6 }}>
        <PlayButton row={row} onPlay={onPlay} enabled={audioEnabled} />
      </View>
    </>
  );
  const style = { flex: 1, minWidth: 0, gap: 2, alignItems: 'flex-start' } as const;
  if (!selfTest) return <View testID={`hard-pair-item-${row.id}`} style={style}>{body}</View>;
  return (
    <Pressable
      testID={`hard-pair-item-${row.id}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: shown }}
      accessibilityHint={shown ? undefined : 'לחיצה מגלה את התרגום'}
      onPress={() => onToggle(row.id)}
      style={style}
    >
      {body}
    </Pressable>
  );
}

/** A word's strength as four small signal bars. */
export function StrengthBars({ n }: { n: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: mk(2), height: mk(10) }} accessible accessibilityLabel={`חוזק ${n} מתוך 4`}>
      {[1, 2, 3, 4].map((i) => (
        <View key={i} style={{ width: mk(3), height: mk(2 + i * 2), borderRadius: 1, backgroundColor: i <= n ? theme.colors.text : theme.colors.border }} />
      ))}
    </View>
  );
}

/** Two items the learner keeps mixing up (ADR 0018 §3), side by side, each with its own play button. */
export function PairRowCard({ a, b, arabicFirst, onPlay, audioEnabled, ...test }: { a: WordRow; b: WordRow; arabicFirst: boolean; onPlay: (row: WordRow) => void; audioEnabled: boolean } & SelfTest) {
  const { theme } = useTheme();
  return (
    <Card variant="flat" testID={`hard-pair-${a.id}-${b.id}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space.s3, paddingVertical: theme.space.s4 }}>
      <PairHalf row={firstFormOf(a)} arabicFirst={arabicFirst} onPlay={() => onPlay(a)} audioEnabled={audioEnabled} {...test} />
      <View style={{ alignSelf: 'stretch', width: 1, backgroundColor: theme.colors.border }} />
      <PairHalf row={firstFormOf(b)} arabicFirst={arabicFirst} onPlay={() => onPlay(b)} audioEnabled={audioEnabled} {...test} />
    </Card>
  );
}

/** One learned word as a compact two-line row (first language, then the other one and the transliteration), with a play button. */
export function WordRowCard({ row, strength, arabicFirst, selfTest, revealed, onToggle, onPlay, audioEnabled }: Props) {
  const { theme } = useTheme();
  const hebrew = (
    <AppText variant="heBodyStrong" style={{ textAlign: 'auto' }}>
      {row.he}
    </AppText>
  );
  const arabic = <ArabicLine ar={row.ar} />;
  const translit = row.heTranslit ? (
    <AppText variant="trS" color="textTertiary" style={{ textAlign: 'auto' }}>
      {row.heTranslit}
    </AppText>
  ) : null;

  // A compact two-line row with a hairline under it (R8): the first language large, the other one and the
  // transliteration on the second line, so six or seven words fit on a screen.
  // Arabic first (the mockups' list): "transliteration · Hebrew" under it.
  const second = arabicFirst ? (
    <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto', fontSize: mkFont(12), lineHeight: mkLine(17) }}>
      {row.heTranslit ? <AppText variant="trS" color="textSecondary" style={{ fontSize: mkFont(12), lineHeight: mkLine(17) }}>{`${row.heTranslit} · `}</AppText> : null}
      {row.he}
    </AppText>
  ) : (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: theme.space.s3 }}>
      <ArabicLine ar={row.ar} small />
      {translit}
    </View>
  );
  const shown = !selfTest || revealed;
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: mk(10),
        paddingVertical: mk(6),
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      }}
    >
      <View style={{ flex: 1, gap: 0 }}>
        {arabicFirst ? arabic : hebrew}
        {shown ? <View testID={selfTest ? `word-gloss-${row.id}` : undefined}>{second}</View> : null}
      </View>
      {strength !== undefined ? <StrengthBars n={strength} /> : null}
      <PlayButton row={row} onPlay={onPlay} enabled={audioEnabled} />
    </View>
  );
  if (!selfTest) return <View testID={`word-${row.id}`}>{body}</View>;
  return (
    <Pressable
      testID={`word-${row.id}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: revealed }}
      accessibilityHint={revealed ? undefined : 'לחיצה מגלה את התרגום'}
      onPress={onToggle}
    >
      {body}
    </Pressable>
  );
}
