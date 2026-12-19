import type { TipExample } from '@app/content-schema';
import { isReadingUnitId, letterForms, letterOfCardTitle } from '@app/core';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { course, getLesson, getUnit, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { RichLine } from '@/features/lesson/components/TipBody';
import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius,  AccentProvider, SheetGrabber, accents, fonts, light, mk, mockBg2, useTheme } from '@/ui';

/** The 28 letters of the alphabet in their order, as the mockup's grid lists them. */
export const ALPHABET = ['ا', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي'] as const;

export type LetterStrength = 'strong' | 'work' | 'none';

/** A letter's card in the reading course: the lesson that teaches it and the card itself. */
type LetterCard = { lessonId: string; titleHe: string; bodyHe: string; examples: TipExample[] };

/** Every letter the reading course has a card for (ADR 0025 §10: a card titled with the letter alone teaches it). */
function letterCards(): Map<string, LetterCard> {
  const out = new Map<string, LetterCard>();
  for (const sec of course.course.sections) {
    for (const u of sec.units) {
      if (!isReadingUnitId(u.id)) continue;
      for (const lid of getUnit(u.id)?.lessons ?? []) {
        const lessonId = `${u.id}.${lid}`;
        for (const e of getLesson(lessonId)?.exercises ?? []) {
          if (e.kind !== 'tip_card') continue;
          const l = letterOfCardTitle(e.titleHe);
          if (l && !out.has(l)) out.set(l, { lessonId, titleHe: e.titleHe, bodyHe: e.bodyHe, examples: e.examples ?? [] });
        }
      }
    }
  }
  return out;
}

/**
 * How well each letter is known, from the lessons that teach them (ADR 0025 §5, on the device): a letter whose lesson was
 * finished at 85 % or more is strong, one finished lower needs work, and one not reached yet is "not yet". Reading words
 * are not lexicon items, so there are no per-word cards to count; the lesson's best score stands for its letters.
 */
export function letterStrengths(cards: Map<string, LetterCard>, best: (lessonId: string) => number | undefined): Map<string, LetterStrength> {
  const out = new Map<string, LetterStrength>();
  for (const l of ALPHABET) {
    const card = cards.get(l);
    const b = card ? best(card.lessonId) : undefined;
    out.set(l, b === undefined ? 'none' : b >= 0.85 ? 'strong' : 'work');
  }
  return out;
}

/**
 * The mockup's "אותיות" tab of מילים: the 28 letters in a grid of seven, each coloured by how well it is known, a legend,
 * and a sheet with the tapped letter: the letter large, its card's title and explanation, its four shapes, words from the
 * course, and "תרגול האות" that opens the lesson that teaches it. testIDs `letters-panel`, `letter-<letter>`,
 * `letter-sheet`, `letter-practice`.
 */
export function LettersPanel() {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const cards = useMemo(letterCards, []);
  const strengths = useMemo(() => letterStrengths(cards, (id) => lessonProgress[id]?.bestAccuracy), [cards, lessonProgress]);
  const [open, setOpen] = useState<string | null>(null);
  // Seven to a row (`.lgrid`): the cell is measured from the grid's width.
  const [gridW, setGridW] = useState(0);
  const cellW = gridW > 0 ? Math.floor((gridW - 6 * GAP) / 7) : 0;
  const ink = accents.ink[colorScheme];
  const soft = colorScheme === 'dark' ? '#2A3550' : '#D2D9E4';
  const known = [...strengths.values()].filter((s) => s !== 'none').length;
  return (
    <View testID="letters-panel" style={{ gap: mk(6) }}>
      <View style={styles.grid} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
        {ALPHABET.map((l) => {
          const s = strengths.get(l)!;
          const sel = open === l;
          return (
            <Pressable
              key={l}
              testID={`letter-${l}`}
              accessibilityRole="button"
              accessibilityLabel={`${l}, ${s === 'strong' ? 'חזקה' : s === 'work' ? 'צריכה עבודה' : 'עוד לא'}`}
              onPress={() => setOpen(l)}
              style={({ pressed }) => [
                styles.cell,
                { width: cellW || undefined, opacity: cellW ? 1 : 0 },
                s === 'strong' ? { backgroundColor: ink.primaryFill } : s === 'work' ? { backgroundColor: soft } : { borderWidth: 1, borderColor: c.border },
                sel ? { borderWidth: 2.5, borderColor: c.text } : null,
                { transform: [{ scale: pressed ? 0.94 : 1 }] },
              ]}
            >
              <Text style={[styles.cellAr, { color: s === 'strong' ? ink.onPrimaryFill : s === 'work' ? c.text : c.textTertiary }]}>{l}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.legend} accessibilityLabel={`${known} מתוך ${ALPHABET.length} אותיות`}>
        {[
          { label: 'חזקה', bg: ink.primaryFill },
          { label: 'צריכה עבודה', bg: soft },
          { label: 'עוד לא', bg: c.border },
        ].map((x) => (
          <View key={x.label} style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: x.bg }]} />
            <Text style={[styles.legendText, { color: c.textSecondary }]}>{x.label}</Text>
          </View>
        ))}
      </View>
      {open ? <LetterSheet letter={open} card={cards.get(open)} onClose={() => setOpen(null)} bg2={mockBg2(c, colorScheme)} /> : null}
    </View>
  );
}

/** "6 מתוך 28 אותיות": letters the learner has met. */
export function useLettersKnown(): number {
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const cards = useMemo(letterCards, []);
  return useMemo(() => [...letterStrengths(cards, (id) => lessonProgress[id]?.bestAccuracy).values()].filter((s) => s !== 'none').length, [cards, lessonProgress]);
}

/** The mockup's `.lcard`: the letter's card as a sheet over the grid. */
function LetterSheet({ letter, card, onClose, bg2 }: { letter: string; card: LetterCard | undefined; onClose: () => void; bg2: string }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { play, enabled } = useArabicAudio();
  const ink = accents.ink[colorScheme];
  const words = (card?.examples ?? []).filter((e) => Array.from(e.ar.replace(/[ً-ٰٟـ\s]/g, '')).length >= 2).slice(0, 3);
  const sound = card?.examples[0];
  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} accessibilityLabel="סגירה" onPress={onClose} />
        <View
          testID="letter-sheet"
          accessibilityViewIsModal
          style={[styles.sheet, { backgroundColor: c.bg, paddingBottom: mk(20) + insets.bottom }, colorScheme === 'dark' ? { borderTopWidth: 1, borderTopColor: c.border } : styles.shadow]}
        >
          <SheetGrabber />
          <View style={styles.lc1}>
            <View style={[styles.big, { backgroundColor: ink.primaryFill }]}>
              <Text style={[styles.bigAr, { color: light.onPrimaryFill }]}>{letter}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              {card ? (
                <>
                  <RichLine line={card.titleHe} variant="heBody" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(16), lineHeight: mkLine(22) }} />
                  {/* The whole explanation: cut at three lines it ended in "…" mid-sentence (Ben's report on 1.10.49, 2026-11-20). */}
                  <Text style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(11.5), lineHeight: mkLine(17), color: c.textSecondary, textAlign: textAlignStart }}>
                    {card.bodyHe.replace(/\{ar:([^}]*)\}/g, '$1').replace(/\{b:([^}]*)\}/g, '$1')}
                  </Text>
                </>
              ) : (
                <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(13), lineHeight: mkLine(19), color: c.textSecondary, textAlign: textAlignStart }}>
                  האות הזאת תגיע בהמשך מסלול הקריאה.
                </Text>
              )}
            </View>
            {sound ? (
              <Pressable
                testID="letter-play"
                accessibilityRole="button"
                accessibilityLabel="השמעה"
                disabled={!enabled}
                onPress={() => play(sound)}
                style={({ pressed }) => [styles.play, { backgroundColor: bg2, opacity: enabled ? 1 : 0.45, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
              >
                <View style={[styles.tri, { borderLeftColor: c.text }]} />
              </Pressable>
            ) : null}
          </View>
          <View style={styles.forms}>
            {letterForms(letter).map((f) => (
              <View key={f.whereHe} style={[styles.form, { backgroundColor: bg2 }]}>
                <Text style={[styles.formAr, { color: c.text }]}>{f.text}</Text>
                <Text style={[styles.small, { color: c.textSecondary }]}>{f.whereHe}</Text>
              </View>
            ))}
          </View>
          {words.length ? (
            <View style={styles.rwords}>
              {words.map((w) => (
                <Pressable key={w.ar} onPress={enabled ? () => play(w) : undefined} style={[styles.rword, { borderColor: c.border }]}>
                  <Text style={[styles.rwordAr, { color: c.text }]}>{w.ar}</Text>
                  <Text style={[styles.small, { color: c.textSecondary }]}>{w.heTranslit}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {card ? (
            <AccentProvider accent="ink">
              <Pressable
                testID="letter-practice"
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  router.push({ pathname: '/lesson/[id]', params: { id: card.lessonId } });
                }}
                style={({ pressed }) => [styles.btn, { backgroundColor: ink.primaryFill, transform: [{ scale: pressed ? 0.98 : 1 }] }]}
              >
                <Text style={[styles.btnText, { color: ink.onPrimaryFill }]}>תרגול האות</Text>
              </Pressable>
            </AccentProvider>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const GAP = mk(5);

const styles = StyleSheet.create({
  grid: { flexDirection: rowFromRight, flexWrap: 'wrap', gap: GAP },
  cell: { width: 40, aspectRatio: 1, borderRadius: mkRadius(10), alignItems: 'center', justifyContent: 'center' },
  cellAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(17), lineHeight: mkLine(30) },
  legend: { flexDirection: rowFromRight, justifyContent: 'center', gap: mk(10), marginTop: mk(4) },
  legendItem: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(4) },
  legendSwatch: { width: mk(9), height: mk(9), borderRadius: 3 },
  legendText: { fontFamily: fonts.fontUi[400], fontSize: mkFont(10.5), lineHeight: mkLine(14) },
  sheet: { borderTopLeftRadius: mkRadius(28), borderTopRightRadius: mkRadius(28), paddingTop: mk(6), paddingHorizontal: mk(16), gap: mk(8) },
  shadow: { shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 34, shadowOffset: { width: 0, height: -10 }, elevation: 16 },
  lc1: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(12) },
  big: { width: mk(70), height: mk(70), borderRadius: mkRadius(20), alignItems: 'center', justifyContent: 'center' },
  bigAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(47), lineHeight: mkLine(80) },
  play: { width: mk(34), height: mk(34), borderRadius: mkRadius(17), alignItems: 'center', justifyContent: 'center' },
  tri: { width: 0, height: 0, marginLeft: 2, borderStyle: 'solid', borderTopWidth: 5, borderBottomWidth: 5, borderLeftWidth: 8, borderTopColor: 'transparent', borderBottomColor: 'transparent' },
  forms: { flexDirection: rowFromRight, gap: mk(6) },
  form: { flex: 1, borderRadius: mkRadius(12), paddingVertical: mk(4), alignItems: 'center' },
  formAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(23.5), lineHeight: mkLine(38) },
  small: { fontFamily: fonts.fontUi[400], fontSize: mkFont(10), lineHeight: mkLine(14) },
  rwords: { flexDirection: rowFromRight, gap: mk(6) },
  rword: { flex: 1, borderRadius: mkRadius(12), borderWidth: 1, paddingVertical: mk(3), alignItems: 'center' },
  rwordAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(18), lineHeight: mkLine(30) },
  btn: { height: mk(46), borderRadius: mkRadius(23), alignItems: 'center', justifyContent: 'center', marginTop: mk(2) },
  btnText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(15), lineHeight: mkLine(20) },
});
