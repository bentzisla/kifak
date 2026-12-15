import { levelExtras, type ExtensionProgress, type LineLevel } from '@app/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { getLesson, getUnit, useAppStore } from '@/data';
import { unitLabelHe, useContinueAction } from '@/features/learn/ContinuePath';
import { extrasCostLine, lessonsHe, lineLevelShort, lineLevelTitle, wordsHe } from '@/features/learn/lineFormat';
import { lessonArabic, usePathLine } from '@/features/learn/usePathLine';
import { startMargin, textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius,  Icon, ProgressBar, Screen, accentForUnit, accents, fonts, mk, mockBg2, useTheme } from '@/ui';

/** A unit's group shows this many lessons; the rest fold into "ועוד {n} שיעורים" until it is opened. */
const GROUP_SHOWN = 3;

/**
 * A level's extension area (ADR 0036 §5; the design's "מילים נוספות ל-A2"): what these words are, the choice of §6 (beside
 * the path, the default, or in it, with its cost), the words learned of the total, and the extension lessons grouped by the
 * unit they follow. A unit's lessons open once the unit's last path step is done, one after the other. Practice never pushes
 * them (ADR 0035 §3).
 */
export function ExtrasScreen({ level }: { level: LineLevel }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const line = usePathLine();
  const extras = levelExtras(level, line.extensions);
  const inPath = useAppStore((s) => s.extrasInPath.includes(level));
  const next = useContinueAction();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/path'));
  const short = lineLevelShort(level);
  // The lesson to play next here: the one Continue plays when the level is in the path, else the first open one.
  const firstOpen = extras?.byUnit.flatMap((g) => g.lessons).find((e) => e.state === 'open');
  const highlight = next.kind === 'extra' && extras?.byUnit.some((g) => g.lessons.some((e) => e.lessonId === next.lessonId)) ? next.lessonId : firstOpen?.lessonId;

  return (
    <Screen scroll>
      <View testID="extras-screen" style={{ gap: mk(4), paddingBottom: mk(24) }}>
        <Pressable testID="extras-back" accessibilityRole="button" accessibilityLabel="חזרה למסלול" onPress={back} hitSlop={10} style={{ width: mk(32), height: mk(32), justifyContent: 'center', [startMargin]: mk(-6) }}>
          <Icon name="back" size={mk(17.5)} color="text" strokeWidth={2.5} />
        </Pressable>
        <Text accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(23.5), lineHeight: mkLine(29), letterSpacing: -0.8, color: c.text, textAlign: textAlignStart }}>
          מילים נוספות
        </Text>
        <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11.3), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart }}>{lineLevelTitle(level)}</Text>
        <Text style={{ marginTop: mk(8), fontFamily: fonts.fontUi[500], fontSize: mkFont(12), lineHeight: mkLine(18), color: c.text, textAlign: textAlignStart, writingDirection: 'rtl' }}>
          {`מילים שלא צריך כדי לדבר ב${level === 'reading' || level === 'deep' ? short : `-${short}`}, אבל טוב להכיר. הן לא חוסמות את ההתקדמות ולא משנות את הרמה.`}
        </Text>

        {!extras ? (
          <Text testID="extras-none" style={{ marginTop: mk(14), fontFamily: fonts.fontUi[600], fontSize: mkFont(12), lineHeight: mkLine(18), color: c.textSecondary, textAlign: textAlignStart }}>
            עוד אין שיעורים של מילים נוספות לרמה הזאת.
          </Text>
        ) : (
          <>
            <View accessibilityRole="radiogroup" style={{ marginTop: mk(13), padding: mk(10), borderRadius: mkRadius(17.5), backgroundColor: mockBg2(c, colorScheme), gap: mk(6) }}>
              <Text accessibilityRole="header" style={{ paddingHorizontal: mk(3), fontFamily: fonts.fontUi[800], fontSize: mkFont(12.4), lineHeight: mkLine(17.5), color: c.text, textAlign: textAlignStart }}>
                איך ללמוד אותן?
              </Text>
              <Choice testID="extras-beside" title="בצד, כשבא לי" body="המסלול ממשיך בלעדיהן" selected={!inPath} onPress={() => void useAppStore.getState().setExtrasInPath(level, false)} />
              <Choice
                testID="extras-in-path"
                title="בתוך המסלול שלי"
                body={extrasCostLine(level, extras.lessons - extras.lessonsDone)}
                selected={inPath}
                onPress={() => void useAppStore.getState().setExtrasInPath(level, true)}
              />
            </View>

            <View style={{ marginTop: mk(16), gap: mk(6) }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: mk(6) }}>
                <Text accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(14.5), lineHeight: mkLine(19.5), color: c.text }}>{lessonsHe(extras.lessons)}</Text>
                <Text testID="extras-words" style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textSecondary }}>{`${extras.wordsLearned} מתוך ${wordsHe(extras.words)}`}</Text>
              </View>
              <ProgressBar ratio={extras.words > 0 ? extras.wordsLearned / extras.words : 0} variant="thin" />
            </View>

            {extras.byUnit.map((group) => (
              <UnitGroup key={group.unitId} unitId={group.unitId} lessons={group.lessons} highlight={highlight} />
            ))}
          </>
        )}
      </View>
    </Screen>
  );
}

function Choice({ title, body, selected, onPress, testID }: { title: string; body: string; selected: boolean; onPress: () => void; testID: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: mk(9),
        paddingVertical: mk(9),
        paddingHorizontal: mk(10),
        borderRadius: mkRadius(13),
        backgroundColor: c.surface,
        borderWidth: selected ? 2 : 1.5,
        borderColor: selected ? c.text : c.border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <View style={{ marginTop: mk(1.5), width: mk(16), height: mk(16), borderRadius: mkRadius(8), borderWidth: 2, borderColor: selected ? c.text : c.outline, alignItems: 'center', justifyContent: 'center' }}>
        {selected ? <View style={{ width: mk(8), height: mk(8), borderRadius: mkRadius(4), backgroundColor: c.text }} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(12.4), lineHeight: mkLine(17.5), color: c.text, textAlign: textAlignStart }}>{title}</Text>
        <Text style={{ fontFamily: fonts.fontUi[500], fontSize: mkFont(10.6), lineHeight: mkLine(15.3), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>{body}</Text>
      </View>
    </Pressable>
  );
}

/** "אחרי יחידה 21 · לתאר אנשים ומקומות" and the unit's extension lessons; a long group folds after its first lessons. */
function UnitGroup({ unitId, lessons, highlight }: { unitId: string; lessons: ExtensionProgress[]; highlight: string | undefined }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const shown = open || lessons.length <= GROUP_SHOWN + 1 ? lessons : lessons.slice(0, GROUP_SHOWN);
  const hidden = lessons.slice(shown.length);
  const hiddenTopics = hidden.map((e) => getLesson(e.lessonId)?.titleHe?.split(':')[0]?.trim()).filter((t): t is string => !!t).slice(0, 3);
  return (
    <View testID={`extras-group-${unitId}`} style={{ marginTop: mk(14) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: mk(6), marginBottom: mk(3) }}>
        <View style={{ width: mk(7), height: mk(7), borderRadius: mkRadius(3.5), backgroundColor: accents[accentForUnit(unitId)][colorScheme].primaryFill }} />
        <Text accessibilityRole="header" style={{ flex: 1, fontFamily: fonts.fontUi[800], fontSize: mkFont(10.2), lineHeight: mkLine(14.5), color: c.textSecondary, textAlign: textAlignStart }}>
          {`אחרי ${unitLabelHe(unitId) ?? ''} · ${getUnit(unitId)?.titleHe ?? ''}`}
        </Text>
      </View>
      {shown.map((e) => (
        <ExtraLessonRow key={e.lessonId} lesson={e} highlighted={e.lessonId === highlight} />
      ))}
      {hidden.length > 0 ? (
        <Pressable testID={`extras-more-${unitId}`} accessibilityRole="button" onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: mk(9), paddingVertical: mk(8), paddingHorizontal: mk(3) }}>
          <View style={{ width: mk(26), alignItems: 'center' }}>
            <Icon name="chevronDown" size={mk(13)} color="textSecondary" strokeWidth={2.5} />
          </View>
          <Text style={{ flex: 1, fontFamily: fonts.fontUi[700], fontSize: mkFont(11), lineHeight: mkLine(16), color: c.textSecondary, textAlign: textAlignStart }}>
            {`ועוד ${lessonsHe(hidden.length)}${hiddenTopics.length ? `: ${hiddenTopics.join(', ')}` : ''}`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One extension lesson: done (a check), open (a dashed plus; the next one to play is highlighted) or locked (faded). */
function ExtraLessonRow({ lesson: e, highlighted }: { lesson: ExtensionProgress; highlighted: boolean }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const router = useRouter();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const lesson = getLesson(e.lessonId);
  const title = lesson?.titleHe?.trim() || 'מילים נוספות';
  const arabic = lessonArabic(lesson, gender);
  const locked = e.state === 'locked';
  const done = e.state === 'done';
  const node = mk(26);
  return (
    <Pressable
      testID={`extras-lesson-${e.lessonId}`}
      accessibilityRole="button"
      accessibilityState={{ disabled: locked }}
      accessibilityHint={locked ? 'נפתח בסוף היחידה' : undefined}
      disabled={locked}
      onPress={() => router.push({ pathname: '/lesson/[id]', params: { id: e.lessonId, step: '-1' } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: mk(9),
        paddingVertical: mk(7),
        paddingHorizontal: highlighted ? mk(7) : mk(3),
        marginHorizontal: highlighted ? mk(-4) : 0,
        borderRadius: mkRadius(16),
        backgroundColor: highlighted ? mockBg2(c, colorScheme) : 'transparent',
        opacity: locked ? 0.55 : pressed ? 0.8 : 1,
      })}
    >
      <View
        style={{
          width: node,
          height: node,
          borderRadius: node / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: done || highlighted ? c.text : 'transparent',
          borderWidth: done || highlighted ? 0 : 2,
          borderStyle: locked ? 'solid' : 'dashed',
          borderColor: locked ? c.border : c.outline,
        }}
      >
        {done ? (
          <Icon name="check" size={mk(12)} color={c.bg} strokeWidth={3} />
        ) : highlighted ? (
          <Icon name="play" size={mk(11)} color={c.bg} fill={c.bg} />
        ) : locked ? (
          <Icon name="lock" size={mk(11)} color="textTertiary" />
        ) : (
          <Icon name="plus" size={mk(11.5)} color="textSecondary" strokeWidth={2.5} />
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(19), color: c.text, textAlign: textAlignStart, writingDirection: 'rtl' }}>{title}</Text>
        {arabic && !locked ? (
          <Text numberOfLines={1} accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(12.4), lineHeight: mkLine(22), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>
            {arabic}
          </Text>
        ) : null}
      </View>
      <Text style={{ fontFamily: fonts.fontUi[done ? 800 : 700], fontSize: mkFont(10.6), lineHeight: mkLine(14.5), color: done ? c.text : c.textTertiary }}>
        {done ? `${e.wordsLearned} מתוך ${e.newItems.length}` : wordsHe(e.newItems.length)}
      </Text>
    </Pressable>
  );
}
