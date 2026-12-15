import type { Gender, TipExample } from '@app/content-schema';
import { heG, resolveGender } from '@app/core';
import { Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { mkFont, mkLine, mkRadius, fonts, mk, useTheme } from '@/ui';

import { ArabicBlock } from './ArabicBlock';
import { rowFromRight } from './layout';

/** A word or a short form goes in the forms table; anything longer is a sentence box of its own. */
const SHORT = 9;
const isShort = (ar: string) => ar.replace(/[ً-ٰٟـ]/g, '').trim().length <= SHORT;

/**
 * The examples of an explanation card, as the mockup draws them inside the grey `.gtip` box (Ben 2026-11-05: every form
 * with its meaning and its audio):
 *  - consecutive short forms share one white table (`.gsuf`): the Arabic, its transliteration, the Hebrew meaning, a play
 *    disc, a hairline between the rows;
 *  - a longer example is a white sentence box (`.gex`): the Arabic over "transliteration · meaning", the play disc beside.
 * testIDs: `tip-examples` (the group), `example-audio` (each play disc), `example-meaning`.
 */
export function ExampleRows({ examples, gender }: { examples: TipExample[]; gender: Gender }) {
  if (examples.length === 0) return null;
  // Runs of short forms, in order; each long example stands alone.
  const groups: { short: boolean; items: TipExample[] }[] = [];
  for (const ex of examples) {
    const short = isShort(resolveGender(ex, gender).ar);
    const last = groups[groups.length - 1];
    if (short && last?.short) last.items.push(ex);
    else groups.push({ short, items: [ex] });
  }
  return (
    <View style={styles.wrap} testID="tip-examples">
      {groups.map((g, i) => (g.short ? <FormsTable key={i} items={g.items} gender={gender} /> : <SentenceBox key={i} ex={g.items[0]!} gender={gender} />))}
    </View>
  );
}

function FormsTable({ items, gender }: { items: TipExample[]; gender: Gender }) {
  const c = useTheme().theme.colors;
  // One width for the whole table, so the transliterations and meanings stay in columns.
  const wide = items.some((ex) => resolveGender(ex, gender).ar.trim().includes(' '));
  return (
    <View style={[styles.table, { backgroundColor: c.bg }]}>
      {items.map((ex, i) => {
        const r = resolveGender(ex, gender);
        return (
          <Fragment key={i}>
            {i > 0 ? <View style={[styles.hair, { backgroundColor: c.border }]} /> : null}
            <View style={styles.formRow}>
              <View style={wide ? styles.formArWide : styles.formAr}>
                <ArabicBlock text={ex} gender={gender} showTranslit={false} size="S" align="start" glossable />
              </View>
              <Text style={[styles.formTr, { color: c.textSecondary }]}>
                {r.heTranslit}
              </Text>
              <View style={styles.formMeaning}>{ex.meaningHe ? <Meaning text={heG(ex.meaningHe, gender)} /> : null}</View>
              <Play ex={ex} size={mk(24)} />
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

/** "רצוני (אני רוצה)" style meanings: the first part bold, a bracketed rest small under it, as `.gsuf b small`. */
function Meaning({ text }: { text: string }) {
  const c = useTheme().theme.colors;
  const m = /^(.*?)\s*\((.+)\)\s*$/.exec(text);
  return (
    <View testID="example-meaning">
      <Text style={[styles.meaning, { color: c.text }]}>{m ? m[1] : text}</Text>
      {m ? <Text style={[styles.meaningSmall, { color: c.textSecondary }]}>{m[2]}</Text> : null}
    </View>
  );
}

function SentenceBox({ ex, gender }: { ex: TipExample; gender: Gender }) {
  const c = useTheme().theme.colors;
  const r = resolveGender(ex, gender);
  const under = [r.heTranslit, ex.meaningHe ? heG(ex.meaningHe, gender) : undefined].filter(Boolean).join(' · ');
  return (
    <View style={[styles.sentence, { backgroundColor: c.bg }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ArabicBlock text={ex} gender={gender} showTranslit={false} size="M" align="start" glossable />
        <Text style={[styles.under, { color: c.textSecondary }]} testID={ex.meaningHe ? 'example-meaning' : undefined}>
          {under}
        </Text>
      </View>
      <Play ex={ex} size={mk(28)} />
    </View>
  );
}

/** The mockup's round play disc in the unit colour with a white triangle. */
function Play({ ex, size }: { ex: TipExample; size: number }): ReactNode {
  const c = useTheme().theme.colors;
  const { play, enabled } = useArabicAudio();
  return (
    <Pressable
      testID="example-audio"
      accessibilityRole="button"
      accessibilityLabel="השמעה"
      onPress={enabled ? () => play(ex) : undefined}
      hitSlop={10}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, backgroundColor: c.primaryFill, alignItems: 'center', justifyContent: 'center', opacity: enabled ? 1 : 0.45 },
        pressed && { transform: [{ scale: 0.92 }] },
      ]}
    >
      <View style={[styles.tri, { borderLeftColor: c.onPrimaryFill, borderTopWidth: size * 0.19, borderBottomWidth: size * 0.19, borderLeftWidth: size * 0.3 }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: mk(7), alignSelf: 'stretch' },
  table: { borderRadius: mkRadius(14), paddingVertical: mk(4), paddingHorizontal: mk(8) },
  hair: { height: StyleSheet.hairlineWidth * 2 },
  formRow: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(6), minHeight: mk(30), paddingVertical: mk(2) },
  formAr: { width: mk(56) },
  // A table with a two-word form ("بدّك شاي؟"): the mockup's column broke it over two lines.
  formArWide: { width: mk(84) },
  formTr: { minWidth: mk(50), maxWidth: '45%', flexShrink: 1, fontFamily: fonts.fontUi[400], fontSize: mkFont(11), lineHeight: mkLine(15), textAlign: 'auto' },
  formMeaning: { flex: 1, minWidth: 0 },
  meaning: { fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(14.5), textAlign: 'auto' },
  meaningSmall: { fontFamily: fonts.fontUi[600], fontSize: mkFont(10.5), lineHeight: mkLine(13), textAlign: 'auto' },
  sentence: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(8), borderRadius: mkRadius(14), paddingVertical: mk(6), paddingHorizontal: mk(10) },
  under: { fontFamily: fonts.fontUi[400], fontSize: mkFont(10.5), lineHeight: mkLine(14), textAlign: 'auto' },
  tri: { width: 0, height: 0, marginLeft: 2, borderStyle: 'solid', borderTopColor: 'transparent', borderBottomColor: 'transparent' },
});
