import type { ArText, DeepBeat, Gender, TipExample } from '@app/content-schema';
import { heG, resolveGender } from '@app/core';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { lexicon } from '@/data';
import { characterImages } from '@/features/characters/art';
import { Breathe } from '@/features/characters/Breathe';
import { ExampleRows } from '@/features/lesson/components/ExampleRows';
import { rowFromRight } from '@/features/lesson/components/layout';
import { RLM, RichLine, RichLines, markArabic } from '@/features/lesson/components/TipBody';
import { hasListItems, noteLines } from '@/features/lesson/components/tipLines';
import { mkFont, mkLine, mkRadius,  Icon, fonts, mk, mockBg2, useTheme } from '@/ui';

import { timeLeft, type Segment } from './plan';

/** The tutor of the deep lesson (ADR 0026 §5: text, no voice): Samira, as in the mockup. */
export const TUTOR_ID = 'samira';

/**
 * Hebrew copy with `{m|f}`, `{ar:}` and `{b:}` markup, as the tutor's text. A text with a list is drawn line by line, each
 * "- " line with a bullet, as in a tip card; any other text stays one line of copy.
 */
function Rich({ text, gender, size = 13.5, color, bold }: { text: string; gender: Gender; size?: number; color?: string; bold?: boolean }) {
  const lineHeight = Math.round(mk(size) * 1.45);
  const style = { fontFamily: bold ? fonts.fontUi[800] : fonts.fontUi[400], fontSize: mkFont(size), lineHeight };
  const resolved = heG(text, gender);
  if (hasListItems(resolved)) {
    return (
      <View style={styles.lines}>
        <RichLines lines={noteLines(resolved)} variant="heBody" color={color} style={style} />
      </View>
    );
  }
  return <RichLine line={RLM + markArabic(resolved)} variant="heBody" color={color} style={style} />;
}

/** The mockup's `.teach`: the tutor's round face beside a grey speech bubble. */
export function TeachBubble({ children, testID, wide }: { children: ReactNode; testID?: string; wide?: boolean }) {
  const { theme, colorScheme } = useTheme();
  const face = characterImages(TUTOR_ID, 'talking')?.head ?? characterImages(TUTOR_ID)?.head;
  return (
    <View style={styles.teach} testID={testID}>
      {face ? (
        <View style={styles.face}>
          <Image source={face} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors />
        </View>
      ) : null}
      <View style={[styles.bubble, wide && styles.wide, { backgroundColor: mockBg2(theme.colors, colorScheme) }]}>{children}</View>
    </View>
  );
}

/** The tutor saying one text. */
export function TutorSays({ text, gender, title, testID }: { text: string; gender: Gender; title?: string; testID?: string }) {
  return (
    // A list's lines wrap beside their bullets, so the bubble takes the whole row instead of fitting its text.
    <TeachBubble testID={testID} wide={hasListItems(text)}>
      {title ? <Rich text={title} gender={gender} bold size={14.5} /> : null}
      <Rich text={text} gender={gender} />
    </TeachBubble>
  );
}

/**
 * The chapter header (`.dsh` + `.ticks`): the time left in a ring, "פרק n · name" over "מתוך N · שיעור של M דק'", the close
 * mark, one tick per step (done ones in the unit colour, the current one paler) and the current step's name under them.
 */
export function DeepHeader({
  chapterNo,
  chapterCount,
  title,
  minutes,
  startedAt,
  segments,
  current,
  onClose,
}: {
  chapterNo: number;
  chapterCount: number;
  title: string;
  minutes: number;
  startedAt: number;
  segments: readonly Segment[];
  current: number;
  onClose: () => void;
}) {
  const c = useTheme().theme.colors;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const elapsed = now - startedAt;
  const left = Math.max(0, 1 - elapsed / (minutes * 60_000));
  const seg = segments[current];
  const R = 15;
  const L = 2 * Math.PI * R;
  return (
    <View testID="deep-header">
      <View style={styles.dsh}>
        <View style={styles.ring} accessibilityLabel={`נשארו ${timeLeft(minutes, elapsed)}`}>
          <Svg width={mk(34)} height={mk(34)} viewBox="0 0 34 34" style={{ transform: [{ rotate: '-90deg' }] }}>
            <Circle cx={17} cy={17} r={R} stroke={c.border} strokeWidth={3} fill="none" />
            <Circle cx={17} cy={17} r={R} stroke={c.primary} strokeWidth={3} fill="none" strokeDasharray={`${L * left} ${L}`} strokeLinecap="round" />
          </Svg>
          <Text style={[styles.ringText, { color: c.text }]} testID="deep-time-left">
            {timeLeft(minutes, elapsed)}
          </Text>
        </View>
        <View style={styles.chap}>
          <Text style={[styles.chapTitle, { color: c.text }]} numberOfLines={1} testID="deep-chapter-title">{`פרק ${chapterNo} · ${title}`}</Text>
          <Text style={[styles.chapSub, { color: c.textTertiary }]}>{`מתוך ${chapterCount} · שיעור של ${minutes} דק'`}</Text>
        </View>
        <Pressable testID="close" accessibilityRole="button" accessibilityLabel="יציאה מהשיעור" onPress={onClose} hitSlop={8} style={styles.x}>
          <Icon name="close" size={22} color="textSecondary" />
        </Pressable>
      </View>
      <View style={styles.ticks}>
        {segments.map((s, i) => (
          <View
            key={i}
            style={[styles.tick, { backgroundColor: i < current ? c.primary : i === current ? c.primary : c.border, opacity: i === current ? 0.45 : 1 }]}
          />
        ))}
      </View>
      {seg ? (
        <View style={styles.tlabelRow}>
          <Text style={[styles.tlabel, { color: c.primary }]} testID="deep-step-label">
            {seg.label}
          </Text>
          {seg.check ? (
            <View style={[styles.nohint, { backgroundColor: c.text }]} testID="deep-no-hints">
              <Text style={[styles.nohintText, { color: c.bg }]}>בלי רמזים</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A lexicon item as an example row (its text, its first meaning). */
export function itemExample(id: string): TipExample | undefined {
  const item = lexicon[id];
  return item ? { ...item.text, meaningHe: item.he[0] } : undefined;
}

function examplesOf(beat: { examples?: ArText[]; items?: string[] }): TipExample[] {
  return [...(beat.items ?? []).flatMap((id) => itemExample(id) ?? []), ...(beat.examples ?? [])];
}

/** The mockup's `.mini-stage`: the unit's scene in warm paper, the character standing in it, the Arabic it is about on cards. */
function Stage({ characterId, lines, gender }: { characterId: string; lines: TipExample[]; gender: Gender }) {
  const full = characterImages(characterId)?.full;
  const c = useTheme().theme.colors;
  return (
    <View style={styles.stage} testID="deep-stage">
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 10 10">
        <Defs>
          <LinearGradient id="deepStage" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F3D9B4" />
            <Stop offset="1" stopColor="#EBC995" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="10" height="10" fill="url(#deepStage)" />
      </Svg>
      <View style={styles.shelf} />
      {full ? (
        <Breathe style={styles.actor}>
          <Image source={full} style={{ width: '100%', height: '100%' }} contentFit="contain" accessibilityIgnoresInvertColors />
        </Breathe>
      ) : null}
      <View style={styles.counter} />
      <View style={styles.lineup}>
        {lines.slice(0, 3).map((l, i) => {
          const t = resolveGender(l, gender);
          return (
            <View key={i} style={[styles.lineupItem, { backgroundColor: c.text }]}>
              <Text style={[styles.lineupAr, { color: c.bg }]}>{t.ar}</Text>
              {l.meaningHe ? <Text style={[styles.lineupHe, { color: c.bg, opacity: 0.8 }]}>{heG(l.meaningHe, gender)}</Text> : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function SceneBeat({ beat, gender, characterId }: { beat: Extract<DeepBeat, { kind: 'scene' }>; gender: Gender; characterId: string }) {
  return (
    <View style={styles.col} testID="deep-scene">
      <Stage characterId={characterId} lines={examplesOf(beat)} gender={gender} />
      <TutorSays text={beat.bodyHe} title={beat.titleHe} gender={gender} />
    </View>
  );
}

/** The first `{ar:…}` of a text, shown large on the highlighter (the mockup's yellow tile). */
function firstArabic(text: string): string | undefined {
  return /\{ar:([^}]+)\}/.exec(text)?.[1];
}

export function PredictBeat({
  beat,
  gender,
  choice,
  revealed,
  onChoose,
}: {
  beat: Extract<DeepBeat, { kind: 'predict' }>;
  gender: Gender;
  choice: number | undefined;
  revealed: boolean;
  onChoose: (i: number) => void;
}) {
  const c = useTheme().theme.colors;
  const big = firstArabic(beat.promptHe);
  return (
    <View style={styles.col} testID="deep-predict">
      <TutorSays text={beat.promptHe} gender={gender} />
      {big ? (
        <View style={[styles.bigMark, { backgroundColor: c.mark }]}>
          <Text style={[styles.bigAr, { color: c.onMark }]}>{big}</Text>
        </View>
      ) : null}
      <View style={styles.opts}>
        {beat.optionsHe.map((o, i) => {
          const right = revealed && i === beat.answer;
          const wrong = revealed && i === choice && i !== beat.answer;
          const sel = !revealed && i === choice;
          return (
            <Pressable
              key={i}
              testID={`deep-option-${i}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: i === choice, disabled: revealed }}
              disabled={revealed}
              onPress={() => onChoose(i)}
              style={[
                styles.opt,
                { borderColor: c.border, backgroundColor: c.bg },
                sel && { borderColor: c.primary, backgroundColor: c.primarySoft, borderWidth: 2 },
                right && { borderColor: c.success, backgroundColor: c.successSoft, borderWidth: 2 },
                wrong && { borderColor: c.error, backgroundColor: c.errorSoft, borderWidth: 2 },
              ]}
            >
              <Rich text={o} gender={gender} size={15} bold />
            </Pressable>
          );
        })}
      </View>
      {revealed ? <TutorSays text={beat.revealHe} title={choice === beat.answer ? 'בדיוק!' : 'כמעט.'} gender={gender} testID="deep-reveal" /> : null}
    </View>
  );
}

export function InsightBeat({ beat, gender }: { beat: Extract<DeepBeat, { kind: 'insight' }>; gender: Gender }) {
  const c = useTheme().theme.colors;
  const [simpler, setSimpler] = useState(false);
  const examples = examplesOf(beat);
  return (
    <View style={styles.col} testID="deep-insight">
      <TutorSays text={beat.bodyHe} title={beat.titleHe} gender={gender} />
      {examples.length > 0 ? (
        <View style={styles.examples}>
          <ExampleRows examples={examples} gender={gender} />
        </View>
      ) : null}
      {beat.source ? (
        <View style={[styles.src, { borderColor: c.border }]} testID="deep-source">
          <Icon name="book" size={12} color="textSecondary" />
          <Text style={[styles.srcText, { color: c.textSecondary }]}>{`מקור: ${beat.source}`}</Text>
        </View>
      ) : null}
      {beat.simplerHe && !simpler ? (
        <View style={styles.whyBar}>
          <Pressable testID="deep-not-understood" accessibilityRole="button" onPress={() => setSimpler(true)} style={[styles.whyChip, { borderColor: c.border }]}>
            <Text style={[styles.whyText, { color: c.text }]}>לא הבנתי</Text>
          </Pressable>
        </View>
      ) : null}
      {simpler && beat.simplerHe ? <TutorSays text={beat.simplerHe} title="במילים אחרות" gender={gender} testID="deep-simpler" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  col: { gap: mk(12), alignSelf: 'stretch' },
  teach: { flexDirection: rowFromRight, alignItems: 'flex-start', gap: mk(9), alignSelf: 'stretch' },
  face: { width: mk(40), height: mk(40), borderRadius: mkRadius(20), overflow: 'hidden', backgroundColor: '#F5D9A8' },
  bubble: { flexShrink: 1, borderRadius: mkRadius(18), borderTopRightRadius: mkRadius(4), paddingVertical: mk(9), paddingHorizontal: mk(12), gap: mk(4) },
  wide: { flexGrow: 1 },
  lines: { gap: mk(4), alignSelf: 'stretch' },
  dsh: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(8), paddingHorizontal: mk(14), paddingTop: mk(2) },
  ring: { width: mk(34), height: mk(34), alignItems: 'center', justifyContent: 'center' },
  ringText: { position: 'absolute', fontFamily: fonts.fontUi[900], fontSize: mkFont(8.5), fontVariant: ['tabular-nums'] },
  chap: { flex: 1, alignItems: 'center' },
  chapTitle: { fontFamily: fonts.fontUi[900], fontSize: mkFont(13), lineHeight: mkLine(17) },
  chapSub: { fontFamily: fonts.fontUi[700], fontSize: mkFont(10.5), lineHeight: mkLine(14) },
  x: { width: mk(28), height: mk(28), alignItems: 'center', justifyContent: 'center' },
  ticks: { flexDirection: rowFromRight, gap: mk(3), paddingHorizontal: mk(16), paddingTop: mk(8) },
  tick: { flex: 1, height: mk(4), borderRadius: mkRadius(2) },
  tlabelRow: { flexDirection: rowFromRight, justifyContent: 'center', alignItems: 'center', gap: mk(8), marginTop: mk(4) },
  tlabel: { fontFamily: fonts.fontUi[800], fontSize: mkFont(10.5), lineHeight: mkLine(14), letterSpacing: 0.4 },
  nohint: { borderRadius: mkRadius(12), paddingHorizontal: mk(10), paddingVertical: mk(2) },
  nohintText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(11), lineHeight: mkLine(15) },
  stage: { height: mk(150), borderRadius: mkRadius(22), overflow: 'hidden' },
  shelf: { position: 'absolute', top: mk(26), left: mk(20), right: mk(20), height: mk(5), borderRadius: 3, backgroundColor: '#B98552' },
  actor: { position: 'absolute', bottom: -mk(40), left: mk(8), width: mk(150), height: mk(190) },
  counter: { position: 'absolute', left: 0, right: 0, bottom: 0, height: mk(34), backgroundColor: '#7A4A28', borderTopWidth: mk(5), borderTopColor: '#93603A' },
  // Held inside the stage on both sides: a long line's pill ran past the image's edge (Ben's report on deep.u31.d3, 2026-11-17).
  lineup: { position: 'absolute', bottom: mk(40), right: mk(12), left: mk(12), gap: mk(4), alignItems: 'flex-end' },
  lineupItem: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(6), borderRadius: mkRadius(12), paddingHorizontal: mk(10), paddingVertical: mk(1), maxWidth: '100%' },
  lineupAr: { fontFamily: fonts.fontAr[500], fontSize: mkFont(15), lineHeight: mkLine(26), flexShrink: 1 },
  lineupHe: { fontFamily: fonts.fontUi[400], fontSize: mkFont(10), lineHeight: mkLine(14), flexShrink: 1 },
  bigMark: { alignSelf: 'center', borderRadius: mkRadius(14), paddingHorizontal: mk(14) },
  bigAr: { fontFamily: fonts.fontAr[700], fontSize: mkFont(40), lineHeight: mkLine(66) },
  opts: { gap: mk(8) },
  opt: { borderWidth: 1.5, borderRadius: mkRadius(16), paddingVertical: mk(11), paddingHorizontal: mk(14), alignItems: 'center' },
  examples: { gap: mk(8) },
  src: { flexDirection: rowFromRight, alignSelf: 'flex-start', alignItems: 'center', gap: mk(4), borderWidth: 1, borderRadius: mkRadius(10), paddingHorizontal: mk(8), paddingVertical: mk(2) },
  srcText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(10.5), lineHeight: mkLine(15) },
  whyBar: { flexDirection: rowFromRight, justifyContent: 'center', gap: mk(8) },
  whyChip: { borderWidth: 1.5, borderRadius: mkRadius(14), paddingHorizontal: mk(12), paddingVertical: mk(6) },
  whyText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16) },
});
