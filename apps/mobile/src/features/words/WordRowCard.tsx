import { Pressable, Text, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Card, Icon, useTheme, type } from '@/ui';

import type { WordRow } from './learned';

type Props = {
  row: WordRow;
  /** Arabic on the first line (and as the only visible language in self-test mode). */
  arabicFirst: boolean;
  /** Self-test: only the first language shows until the row is tapped. */
  selfTest: boolean;
  revealed: boolean;
  onToggle: () => void;
  onPlay: () => void;
  audioEnabled: boolean;
};

function ArabicLine({ ar, size = 'arM' }: { ar: string; size?: 'arM' | 'arS' }) {
  const { theme } = useTheme();
  const scale = useAppStore((s) => s.prefs.arabicScale);
  const base = type[size];
  return (
    <Text
      style={{
        fontFamily: type.arM.fontFamily,
        fontSize: base.fontSize * scale,
        lineHeight: base.lineHeight * scale,
        color: theme.colors.text,
        textAlign: 'right',
        writingDirection: 'rtl',
      }}
    >
      {ar}
    </Text>
  );
}

function PlayButton({ row, onPlay, enabled }: { row: WordRow; onPlay: () => void; enabled: boolean }) {
  const { theme } = useTheme();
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
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: enabled ? theme.colors.primarySoft : theme.colors.bgSunken,
      }}
    >
      <Icon name="speaker" size={20} color={enabled ? 'onPrimarySoft' : 'disabledText'} />
    </Pressable>
  );
}

/** One learned word: Hebrew, Arabic and transliteration, each on its own line, with a play button. */
export function WordRowCard({ row, arabicFirst, selfTest, revealed, onToggle, onPlay, audioEnabled }: Props) {
  const { theme } = useTheme();
  const hebrew = (
    <AppText variant="heBodyStrong" style={{ textAlign: 'right' }}>
      {row.he}
    </AppText>
  );
  const arabic = <ArabicLine ar={row.ar} />;
  const translit = row.heTranslit ? (
    <AppText variant="trS" color="textTertiary" style={{ textAlign: 'right' }}>
      {row.heTranslit}
    </AppText>
  ) : null;

  if (!selfTest) {
    return (
      <Card variant="flat" testID={`word-${row.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3, paddingVertical: theme.space.s4 }}>
        <View style={{ flex: 1, gap: 2 }}>
          {arabicFirst ? arabic : hebrew}
          {arabicFirst ? hebrew : arabic}
          {translit}
        </View>
        <PlayButton row={row} onPlay={onPlay} enabled={audioEnabled} />
      </Card>
    );
  }

  return (
    <Pressable
      testID={`word-${row.id}`}
      accessibilityRole="button"
      accessibilityState={{ expanded: revealed }}
      accessibilityHint={revealed ? undefined : 'לחיצה מגלה את התרגום'}
      onPress={onToggle}
    >
      <Card
        variant="flat"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space.s3,
          paddingVertical: theme.space.s4,
          borderColor: revealed ? theme.colors.primary : theme.colors.border,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          {arabicFirst ? arabic : hebrew}
          {revealed ? (
            <View testID={`word-gloss-${row.id}`} style={{ gap: 2 }}>
              {arabicFirst ? hebrew : arabic}
              {translit}
            </View>
          ) : null}
        </View>
        <PlayButton row={row} onPlay={onPlay} enabled={audioEnabled} />
      </Card>
    </Pressable>
  );
}
