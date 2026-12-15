import { goalSayings, type ExtensionProgress, type GoalProgress, type LevelExtras, type LineLevel, type LineStation } from '@app/core';
import { useRouter } from 'expo-router';
import type { ReactNode, RefObject } from 'react';
import { Pressable, StyleSheet, Text, View, type TextStyle } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import { course, getLesson, lexicon, useAppStore } from '@/data';
import { rowFromRight, startEdge, startMargin, textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius,  Icon, fonts, mk, mockBg2, useTheme } from '@/ui';

import { unitLabelHe, useContinueAction } from './ContinuePath';
import { goalLeftHe, lessonsHe, lineLevelLead, lineLevelShort, lineLevelTitle, spurSubtitle, spurTitle, spurTopics, stationLeftLine, wordsHe } from './lineFormat';
import type { RowPhase } from './pathRows';

/*
 * The pieces of the Path tab's line (ADR 0036; the design "המסלול, באמצע A2"): the rail at the start edge with its nodes,
 * the levels' stations, the speaking goals, the extension lessons of a level in the path, and the spur to a level's
 * extension words. The units on the line are LearnScreen's unit cards, drawn on the same rail.
 */

/** The rail's width and the line's: the design's 40 and 3 pt. */
export const RAIL = mk(29);
const LINE = mk(2.2);
/** The space between the rail and a row's content. */
export const RAIL_GAP = mk(9);

/** How the line runs through a row: solid behind the learner, dashed ahead, split at the current step (solid to its node). */
export type RailLine = 'solid' | 'dashed' | 'split';

export function lineOf(phase: RowPhase): RailLine {
  return phase === 'ahead' ? 'dashed' : 'solid';
}

type Edge = number | `${number}%`;

function Segment({ kind, top, bottom, height }: { kind: 'solid' | 'dashed'; top: Edge; bottom?: Edge; height?: Edge }) {
  const { theme } = useTheme();
  const box = {
    position: 'absolute' as const,
    top,
    ...(bottom !== undefined ? { bottom } : {}),
    ...(height !== undefined ? { height } : {}),
    [startEdge]: (RAIL - LINE) / 2,
    width: LINE,
  };
  if (kind === 'solid') return <View style={[box, { backgroundColor: theme.colors.text }]} />;
  return (
    <View style={box}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Line x1={LINE / 2} y1="0" x2={LINE / 2} y2="100%" stroke={theme.colors.outlineQuiet} strokeWidth={LINE} strokeDasharray={`${mk(4.5)} ${mk(3.5)}`} />
      </Svg>
    </View>
  );
}

/**
 * The line's column at the start of a row: the line through it and the row's node, centred on the line, at `nodeTop` or in
 * the middle of the row. `from="node"`: the line starts at the node (the first station); `to="node"`: it ends there (the last).
 */
export function Rail({ line, node, nodeTop, from, to }: { line: RailLine; node?: ReactNode; nodeTop?: number; from?: 'node'; to?: 'node' }) {
  const center: Edge = nodeTop ?? '50%';
  const start: Edge = from === 'node' ? center : 0;
  return (
    <View style={{ width: RAIL, alignSelf: 'stretch' }} pointerEvents="none">
      {line === 'split' ? (
        <>
          <Segment kind="solid" top={0} height={center} />
          <Segment kind="dashed" top={center} bottom={0} />
        </>
      ) : to === 'node' ? (
        <Segment kind={line} top={0} height={center} />
      ) : (
        <Segment kind={line} top={start} bottom={0} />
      )}
      {node ? (
        <View
          style={
            nodeTop === undefined
              ? { position: 'absolute', top: 0, bottom: 0, [startEdge]: 0, width: RAIL, alignItems: 'center', justifyContent: 'center' }
              : { position: 'absolute', top: nodeTop, [startEdge]: 0, width: RAIL, height: 0, alignItems: 'center', justifyContent: 'center', overflow: 'visible' }
          }
        >
          {node}
        </View>
      ) : null}
    </View>
  );
}

/** A row on the line: the rail, then the content. */
export function LineRow({ rail, children, style }: { rail: ReactNode; children: ReactNode; style?: object }) {
  return (
    <View style={[{ flexDirection: rowFromRight, gap: RAIL_GAP }, style]}>
      {rail}
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
    </View>
  );
}

/** A level's node: a check when finished, its name when current (with a halo), hollow ahead. */
function StationNode({ level, state }: { level: LineLevel; state: LineStation['state'] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const filled = state !== 'ahead';
  const size = RAIL;
  const label = level === 'reading' || level === 'deep' ? null : level;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? c.text : c.bg,
        borderWidth: filled ? 0 : 2,
        borderColor: c.outlineQuiet,
        ...(state === 'current' ? { outlineWidth: mk(4.5), outlineColor: c.border, outlineStyle: 'solid' as const } : {}),
      }}
    >
      {state === 'done' ? (
        <Icon name="check" size={mk(13)} color={c.bg} strokeWidth={3} />
      ) : label ? (
        <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(11), lineHeight: mkLine(15), color: filled ? c.bg : c.textSecondary }}>{label}</Text>
      ) : (
        <Icon name={level === 'reading' ? 'book' : 'sparkles'} size={mk(13)} color={filled ? c.bg : c.textSecondary} strokeWidth={2.5} />
      )}
    </View>
  );
}

/** The sections of a level, by name ("השיחה הראשונה · חיים יומיומיים"). */
function sectionsOf(units: readonly string[]): string[] {
  return course.course.sections.filter((s) => s.units.some((u) => units.includes(u.id))).map((s) => s.titleHe);
}

/**
 * A level's station (ADR 0036 §1). Finished: one row that opens on a tap. Current: its name and meaning, its units as
 * segments filled by the share done, and the lessons left to its end. Ahead: its name, its sections and its unit count.
 */
export function StationRow(props: {
  station: LineStation;
  open: boolean;
  onToggle: () => void;
  first: boolean;
  last: boolean;
  /** The current level's time left at the learner's own pace, in days (only when the pace is from their history). */
  days?: number;
  /** A level in the path: its extension lessons not played yet, which the line also counts (ADR 0036 §6). */
  extrasLeft?: number;
  inPath: boolean;
}) {
  const { station, open, onToggle, first, last } = props;
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const { level, state } = station;
  const units = station.units.length;
  const sub = [...sectionsOf(station.units), units === 1 ? 'יחידה אחת' : `${units} יחידות`].join(' · ');
  const line: RailLine = state === 'ahead' ? 'dashed' : 'solid';

  if (state === 'current') {
    const left = stationLeftLine({
      level,
      stepsLeft: station.stepsLeft,
      estimated: station.estimated,
      ...(props.days !== undefined ? { days: props.days } : {}),
      ...(props.extrasLeft ? { extrasLeft: props.extrasLeft } : {}),
    });
    return (
      <LineRow rail={<Rail line="solid" node={<StationNode level={level} state={state} />} nodeTop={mk(26)} {...(first ? { from: 'node' as const } : {})} />}>
        <View testID={`station-${level}`} style={{ paddingTop: mk(10), paddingBottom: mk(13), gap: mk(4) }}>
          <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(9.8), lineHeight: mkLine(13), color: c.textSecondary, textAlign: textAlignStart }}>
            {gender === 'f' ? 'לומדת עכשיו' : 'לומד עכשיו'}
          </Text>
          <Text accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(16), lineHeight: mkLine(20.5), letterSpacing: -0.3, color: c.text, textAlign: textAlignStart }}>
            {lineLevelTitle(level)}
          </Text>
          <View style={{ flexDirection: 'row', gap: mk(3), marginTop: mk(4) }} accessible accessibilityLabel={`${Math.round((station.unitShares.reduce((a, b) => a + b, 0) / Math.max(1, units)) * 100)}% מהיחידות של ${lineLevelShort(level)}`}>
            {station.unitShares.map((share, i) => (
              <View key={station.units[i]} style={{ flex: 1, height: mk(5), borderRadius: mkRadius(3), backgroundColor: c.border, overflow: 'hidden' }}>
                <View style={{ position: 'absolute', top: 0, bottom: 0, [startEdge]: 0, width: `${Math.round(share * 100)}%`, backgroundColor: c.text }} />
              </View>
            ))}
          </View>
          <Text testID="station-left" style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(10.2), lineHeight: mkLine(14.5), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>
            {left}
          </Text>
          {props.inPath ? (
            <Pressable
              testID={`station-extras-${level}`}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/extras/[level]', params: { level } })}
              style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: mk(6), marginTop: mk(3), minHeight: mk(26), paddingHorizontal: mk(9), borderRadius: 999, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.outline, opacity: pressed ? 0.75 : 1 })}
            >
              <Icon name="plus" size={mk(11.5)} color="textSecondary" strokeWidth={2.5} />
              <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(10.6), lineHeight: mkLine(14.5), color: c.textSecondary }}>מילים נוספות: בתוך המסלול · לשנות</Text>
            </Pressable>
          ) : null}
        </View>
      </LineRow>
    );
  }

  if (state === 'done') {
    const catchUpLeft = station.hasCatchUp ? station.stepsLeft : 0;
    const name = `${lineLevelLead(level)} · ${catchUpLeft > 0 ? (catchUpLeft === 1 ? 'שיעור השלמה פתוח' : `${catchUpLeft} שיעורי השלמה פתוחים`) : 'הושלם'}`;
    return (
      <LineRow rail={<Rail line={line} node={<StationNode level={level} state={state} />} nodeTop={mk(24)} {...(first ? { from: 'node' as const } : {})} />}>
        <Pressable
          testID={`station-${level}`}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={onToggle}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: mk(7), marginVertical: mk(4), paddingVertical: mk(8.5), paddingHorizontal: mk(11.5), borderRadius: mkRadius(16), backgroundColor: mockBg2(c, colorScheme), opacity: pressed ? 0.8 : 1 })}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(19), color: c.text, textAlign: textAlignStart }}>{name}</Text>
            <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(10.2), lineHeight: mkLine(15.3), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>{sub}</Text>
          </View>
          <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
            <Icon name="chevronDown" size={mk(14.5)} color="textSecondary" strokeWidth={2.5} />
          </View>
        </Pressable>
      </LineRow>
    );
  }

  return (
    <LineRow rail={<Rail line="dashed" node={<StationNode level={level} state={state} />} nodeTop={mk(23)} {...(last && !open ? { to: 'node' as const } : {})} />}>
      <Pressable
        testID={`station-${level}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: mk(7), paddingTop: mk(8.5), paddingBottom: mk(14.5), opacity: pressed ? 0.75 : 1 })}
      >
        <View style={{ flex: 1, gap: mk(2) }}>
          <Text style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(14.5), lineHeight: mkLine(19.5), color: c.textSecondary, textAlign: textAlignStart }}>{lineLevelTitle(level)}</Text>
          <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(10.2), lineHeight: mkLine(14.5), color: c.textTertiary, textAlign: textAlignStart, writingDirection: 'rtl' }}>{sub}</Text>
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={mk(14.5)} color="textTertiary" strokeWidth={2.5} />
        </View>
      </Pressable>
    </LineRow>
  );
}

/** The design's highlighter: a band over the lower part of a line, from 55% of its height down to 92%. */
const MARK_TOP = '55%';
const MARK_BOTTOM = '8%';
/** Half the word space of Heebo (0.25 em), the room a word's band takes on each side so a line's bands join up. */
const HALF_SPACE = 0.125;

/**
 * Text under the highlighter (the design's `linear-gradient(transparent 55%, mark 55%, mark 92%, transparent 92%)` on the
 * text): each word is a box with the band behind its lower part and half a space on each side, so the bands of a line
 * meet and every wrapped line has its own. A nested Text's background colours the whole line, top to bottom (Ben,
 * 2026-12-07). The text keeps the page's ink, since its upper half is on the page.
 */
function MarkedText({ text, style }: { text: string; style: TextStyle & { fontSize: number; lineHeight: number } }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const half = style.fontSize * HALF_SPACE;
  return (
    <View style={{ flexDirection: rowFromRight, flexWrap: 'wrap', marginHorizontal: -half }}>
      {text
        .trim()
        .split(/\s+/)
        .map((word, i) => (
          <View key={i} style={{ paddingHorizontal: half }}>
            <View style={{ position: 'absolute', left: 0, right: 0, top: MARK_TOP, bottom: MARK_BOTTOM, backgroundColor: c.markBand }} />
            <Text style={[style, { color: c.text }]}>{word}</Text>
          </View>
        ))}
    </View>
  );
}

/** A speaking goal's node: a yellow diamond once reached, an outlined one with a glow when next, a small grey one ahead. */
function GoalNode({ state }: { state: GoalProgress['state'] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const small = state === 'ahead';
  const size = small ? mk(8.7) : mk(13);
  return (
    <View
      style={{
        width: size,
        height: size,
        transform: [{ rotate: '45deg' }],
        backgroundColor: state === 'reached' ? c.mark : c.bg,
        borderWidth: small ? 2 : 2.5,
        borderColor: small ? c.outlineSoft : c.text,
        // The design's glow: the highlighter at three quarters, so the line's dashes show through it.
        ...(state === 'next' ? { outlineWidth: mk(3.6), outlineColor: `${c.mark}BF`, outlineStyle: 'solid' as const } : {}),
      }}
    />
  );
}

/** A goal's sentences in Arabic, for the learner's gender: "شو عملت مبارح؟ · لسّا ما أكلت". */
function useGoalArabic(goal: GoalProgress['goal']): string {
  const gender = useAppStore((s) => s.prefs.addressGender);
  return goalSayings(goal, lexicon, gender)
    .map((s) => s.ar)
    .join(' · ');
}

/**
 * A speaking goal on the line (ADR 0036 §2): reached ("עכשיו אפשר", the task highlighted, its sentences), next (a card: the
 * lessons left, the task, its sentences and a bar of its lessons) or ahead (the task, in one quiet line).
 */
export function GoalRow({ goal, phase, anchorRef }: { goal: GoalProgress; phase: RowPhase; anchorRef?: RefObject<View | null> }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const arabic = useGoalArabic(goal.goal);
  const line = lineOf(phase);
  if (goal.state === 'reached') {
    return (
      <LineRow rail={<Rail line={line} node={<GoalNode state="reached" />} nodeTop={mk(21)} />}>
        <View testID={`goal-${goal.goal.id}`} accessible accessibilityLabel={`עכשיו אפשר ${goal.goal.he}`} style={{ paddingTop: mk(9), paddingBottom: mk(10) }}>
          <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(9.8), lineHeight: mkLine(14), color: c.textSecondary, textAlign: textAlignStart }}>עכשיו אפשר</Text>
          <MarkedText text={goal.goal.he} style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12.75), lineHeight: mkLine(18) }} />
          {arabic ? (
            <Text accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(12.4), lineHeight: mkLine(22), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>
              {arabic}
            </Text>
          ) : null}
        </View>
      </LineRow>
    );
  }
  if (goal.state === 'next') {
    const segments = goal.stepsTotal <= 12;
    return (
      <LineRow rail={<Rail line={line} node={<GoalNode state="next" />} nodeTop={mk(26)} />}>
        <View
          ref={anchorRef}
          testID={`goal-${goal.goal.id}`}
          accessible
          accessibilityLabel={`היעד הבא, ${goalLeftHe(goal.stepsLeft)}: ${goal.goal.he}`}
          style={{ marginTop: mk(6), marginBottom: mk(9), paddingTop: mk(9), paddingBottom: mk(10), paddingHorizontal: mk(11.5), borderRadius: mkRadius(16), backgroundColor: c.markSoft }}
        >
          <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(9.8), lineHeight: mkLine(14), color: c.onMarkSoft, textAlign: textAlignStart }}>{`היעד הבא · ${goalLeftHe(goal.stepsLeft)}`}</Text>
          <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12.75), lineHeight: mkLine(18), color: c.text, textAlign: textAlignStart, writingDirection: 'rtl' }}>{goal.goal.he}</Text>
          {arabic ? (
            <Text accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(12.4), lineHeight: mkLine(22), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>
              {arabic}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: mk(3), marginTop: mk(6) }}>
            {segments ? (
              Array.from({ length: goal.stepsTotal }, (_, i) => (
                <View key={i} style={{ flex: 1, height: mk(4.4), borderRadius: mkRadius(2.2), backgroundColor: c.text, opacity: i < goal.stepsDone ? 1 : 0.14 }} />
              ))
            ) : (
              <View style={{ flex: 1, height: mk(4.4), borderRadius: mkRadius(2.2), overflow: 'hidden' }}>
                <View style={[StyleSheet.absoluteFill, { backgroundColor: c.text, opacity: 0.14 }]} />
                <View style={{ position: 'absolute', top: 0, bottom: 0, [startEdge]: 0, width: `${Math.round((goal.stepsDone / Math.max(1, goal.stepsTotal)) * 100)}%`, backgroundColor: c.text }} />
              </View>
            )}
          </View>
        </View>
      </LineRow>
    );
  }
  return (
    <LineRow rail={<Rail line={line} node={<GoalNode state="ahead" />} />}>
      <Text testID={`goal-${goal.goal.id}`} style={{ paddingVertical: mk(6), fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textTertiary, textAlign: textAlignStart, writingDirection: 'rtl' }}>
        {goal.goal.he}
      </Text>
    </LineRow>
  );
}

/** An extension lesson's node on the line: a dashed circle, with a check once played, a plus while open. */
function ExtraNode({ state, current }: { state: ExtensionProgress['state']; current: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const size = mk(26);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: current ? c.text : c.bg,
        borderWidth: current ? 0 : 2,
        borderStyle: 'dashed',
        borderColor: c.outline,
      }}
    >
      {current ? (
        <Icon name="play" size={mk(10)} color={c.bg} fill={c.bg} />
      ) : state === 'done' ? (
        <Icon name="check" size={mk(11)} color="text" strokeWidth={3.5} />
      ) : state === 'open' ? (
        <Icon name="plus" size={mk(11)} color="textTertiary" strokeWidth={2.5} />
      ) : null}
    </View>
  );
}

/** The "מילים נוספות" tag on an extension lesson in the path. */
function ExtraTag() {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ borderRadius: 999, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.outline, paddingHorizontal: mk(7), paddingVertical: mk(1) }}>
      <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(9.5), lineHeight: mkLine(14), color: c.textSecondary }}>מילים נוספות</Text>
    </View>
  );
}

/** A unit's extension lessons show this many on the line; the rest are one row that opens the extension area. */
const EXTRAS_SHOWN = 3;

/**
 * A unit's extension lessons on the line of a level in the path (ADR 0036 §6): the played ones fold into one row, the rest
 * follow one by one with a dashed node and a "מילים נוספות" tag; a long group ends with "ועוד {n}".
 */
export function ExtrasRows({ unitId, level, lessons, phase, onLocked }: { unitId: string; level: LineLevel; lessons: ExtensionProgress[]; phase: RowPhase; onLocked: () => void }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const next = useContinueAction();
  const line = lineOf(phase);
  const done = lessons.filter((e) => e.state === 'done');
  const rest = lessons.filter((e) => e.state !== 'done');
  const shown = rest.slice(0, EXTRAS_SHOWN);
  const more = rest.length - shown.length;
  const openArea = () => router.push({ pathname: '/extras/[level]', params: { level } });
  const doneWords = done.reduce((n, e) => n + e.newItems.length, 0);
  const doneTopics = spurTopics(done.map((e) => getLesson(e.lessonId)?.titleHe ?? ''), 2).filter((t) => t !== 'ועוד');
  return (
    <View testID={`line-extras-${unitId}`}>
      {done.length > 0 ? (
        <Pressable accessibilityRole="button" onPress={openArea}>
          <LineRow rail={<Rail line={line} node={<ExtraNode state="done" current={false} />} />}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: mk(7), paddingVertical: mk(6.5) }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13.5), lineHeight: mkLine(19), color: c.text, textAlign: textAlignStart }}>{`${unitLabelHe(unitId) ?? ''}: ${lessonsHe(done.length)}`}</Text>
                <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>{[wordsHe(doneWords), doneTopics.join(', ')].filter(Boolean).join(' · ')}</Text>
              </View>
              <ExtraTag />
            </View>
          </LineRow>
        </Pressable>
      ) : null}
      {shown.map((e) => {
        const current = next.kind === 'extra' && next.lessonId === e.lessonId;
        const locked = e.state === 'locked';
        const title = getLesson(e.lessonId)?.titleHe?.trim() || 'מילים נוספות';
        return (
          <Pressable
            key={e.lessonId}
            testID={`line-extra-${e.lessonId}`}
            accessibilityRole="button"
            accessibilityHint={locked ? 'נפתח בסוף היחידה' : undefined}
            onPress={() => (locked ? onLocked() : router.push({ pathname: '/lesson/[id]', params: { id: e.lessonId, step: '-1' } }))}
            style={{ borderRadius: mkRadius(18), backgroundColor: current ? mockBg2(c, colorScheme) : 'transparent' }}
          >
            <LineRow rail={<Rail line={current ? 'split' : line} node={<ExtraNode state={e.state} current={current} />} />}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: mk(7), paddingVertical: mk(10) }}>
                <Text style={{ flex: 1, minWidth: 0, fontFamily: fonts.fontUi[800], fontSize: mkFont(13.5), lineHeight: mkLine(19), color: locked ? c.textTertiary : c.text, textAlign: textAlignStart, writingDirection: 'rtl' }}>{title}</Text>
                <ExtraTag />
              </View>
            </LineRow>
          </Pressable>
        );
      })}
      {more > 0 ? (
        <Pressable accessibilityRole="button" onPress={openArea}>
          <LineRow rail={<Rail line={line} />}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: mk(6), paddingVertical: mk(8) }}>
              <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart }}>{`ועוד ${lessonsHe(more)} של מילים נוספות`}</Text>
              <Icon name="chevron" size={mk(12)} color="textSecondary" strokeWidth={2.5} />
            </View>
          </LineRow>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The dashed curve that leaves the line for the spur: down along the line, then round toward the card. */
function SpurCurve({ height }: { height: number }) {
  const { theme } = useTheme();
  const w = RAIL / 2 + RAIL_GAP + mk(19);
  const r = mk(11.5);
  // The start edge is on the right in every layout of the app (layout.ts), so the line is at the box's right.
  const x = w - 1;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, [startEdge]: RAIL / 2 - 1, width: w, height }}>
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Path d={`M ${x} 0 V ${height - r - 1} Q ${x} ${height - 1} ${x - r} ${height - 1} H 0`} stroke={theme.colors.outline} strokeWidth={2} strokeDasharray={`${mk(4)} ${mk(3)}`} fill="none" />
      </Svg>
    </View>
  );
}

/**
 * The spur to a level's extension words (ADR 0036 §4): off the line, dashed, "לבחירה", what it holds and a few of its
 * topics. It blocks nothing and the path never points at it.
 */
export function SpurRow({ level, extras, phase, topics }: { level: LineLevel; extras: LevelExtras; phase: RowPhase; topics: boolean }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const titles = extras.byUnit.flatMap((g) => g.lessons).map((e) => getLesson(e.lessonId)?.titleHe ?? '');
  const chips = topics ? spurTopics(titles) : [];
  return (
    <View>
      <SpurCurve height={topics ? mk(45) : mk(32)} />
      <LineRow rail={<Rail line={lineOf(phase)} />}>
        <Pressable
          testID={`spur-${level}`}
          accessibilityRole="button"
          accessibilityLabel={`${spurTitle(level)}, ${spurSubtitle(extras)}`}
          onPress={() => router.push({ pathname: '/extras/[level]', params: { level } })}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: mk(9),
            marginVertical: mk(11),
            [startMargin]: mk(19),
            paddingVertical: mk(8),
            paddingHorizontal: mk(10),
            borderRadius: mkRadius(14.5),
            borderWidth: 2,
            borderStyle: 'dashed',
            borderColor: c.outline,
            opacity: pressed ? 0.75 : 1,
          })}
        >
          <View style={{ width: mk(23), height: mk(23), borderRadius: mkRadius(11.5), borderWidth: 2, borderStyle: 'dashed', borderColor: c.outline, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="plus" size={mk(11.5)} color="textSecondary" strokeWidth={2.5} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(11.65), lineHeight: mkLine(16.75), color: c.text, textAlign: textAlignStart }}>{spurTitle(level)}</Text>
            <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mkFont(10.2), lineHeight: mkLine(14.5), color: c.textSecondary, textAlign: textAlignStart }}>{spurSubtitle(extras)}</Text>
            {chips.length > 0 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: mk(3.6), marginTop: mk(5) }}>
                {chips.map((t) => (
                  <View key={t} style={{ borderRadius: 999, backgroundColor: mockBg2(c, colorScheme), paddingHorizontal: mk(6.5), paddingVertical: mk(0.7) }}>
                    <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(9.5), lineHeight: mkLine(14), color: c.textSecondary }}>{t}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
          <Icon name="chevron" size={mk(13)} color="textTertiary" strokeWidth={2.5} />
        </Pressable>
      </LineRow>
    </View>
  );
}
