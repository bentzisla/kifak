import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getUnit, useAppStore } from '@/data';
import { characterImages } from '@/features/characters/art';
import { rowFromRight } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius,  AccentProvider, accentForUnit, fonts, mk, mockBg2, useTheme } from '@/ui';

import { TUTOR_ID } from './parts';
import { DEEP_LENGTHS, deepPlans } from './plan';

/**
 * The Today card "שיעור מעמיק" (ADR 0026, the mockup's `.tutor`): the tutor's face, the name, "<unit> לעומק, עם סמירה", and
 * a chip per length that opens the deep lesson with it chosen. Shown only when the next path step has a chapter.
 */
export function DeepCard() {
  const router = useRouter();
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const plans = useMemo(() => deepPlans(steps, nextIndex), [steps, nextIndex]);
  const first = plans[20].chapters[0];
  if (!first) return null;
  const unitId = first.covers.split('.')[0]!;
  const face = characterImages(TUTOR_ID)?.head;
  return (
    <AccentProvider accent={accentForUnit(unitId)}>
      <View style={[styles.card, { backgroundColor: mockBg2(c, colorScheme) }]} testID="deep-card">
        <View style={styles.top}>
          {face ? (
            <View style={styles.face}>
              <Image source={face} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: c.text }]}>שיעור מעמיק</Text>
            <Text style={[styles.sub, { color: c.textSecondary }]}>{`"${getUnit(unitId)?.titleHe ?? ''}" לעומק, עם סמירה`}</Text>
          </View>
        </View>
        <View style={styles.chips}>
          {DEEP_LENGTHS.map((m, i) => (
            <Pressable
              key={m}
              testID={`deep-card-${m}`}
              accessibilityRole="button"
              accessibilityLabel={`שיעור מעמיק של ${m} דקות`}
              onPress={() => router.push({ pathname: '/deep', params: { minutes: String(m) } })}
              style={[styles.chip, i === 0 ? { backgroundColor: c.text } : { backgroundColor: c.bg, borderColor: c.border, borderWidth: 1 }]}
            >
              <Text style={[styles.chipText, { color: i === 0 ? c.bg : c.text }]}>{`${m} דק'`}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </AccentProvider>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: mkRadius(22), padding: mk(12), gap: mk(8) },
  top: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(10) },
  face: { width: mk(42), height: mk(42), borderRadius: mkRadius(21), overflow: 'hidden', backgroundColor: '#F5D9A8' },
  title: { fontFamily: fonts.fontUi[800], fontSize: mkFont(14), lineHeight: mkLine(19), textAlign: 'auto' },
  sub: { fontFamily: fonts.fontUi[400], fontSize: mkFont(11.5), lineHeight: mkLine(16), textAlign: 'auto' },
  chips: { flexDirection: rowFromRight, gap: mk(6) },
  chip: { flex: 1, height: mk(30), borderRadius: mkRadius(15), alignItems: 'center', justifyContent: 'center' },
  chipText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16) },
});
