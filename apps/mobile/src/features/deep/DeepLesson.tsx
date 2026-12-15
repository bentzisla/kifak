import type { DeepChapter, Gender } from '@app/content-schema';
import { buildChapterLesson, chapterPassed, heG, resolveGender, type SessionState, type SessionSummary } from '@app/core';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { course, getLesson, getUnit, lexicon, useAppStore } from '@/data';
import { characterImages } from '@/features/characters/art';
import { LessonPlayer, type DeepPlayerParts } from '@/features/lesson/LessonPlayer';
import { rowFromRight } from '@/features/lesson/components/layout';
import { unitNumbers } from '@/features/profile/voiceCopy';
import { mkFont, mkLine, mkRadius,  AccentProvider, Button, Icon, accentForUnit, fonts, mk, mockBg2, space, useTheme } from '@/ui';

import { DeepHeader, InsightBeat, PredictBeat, SceneBeat, TutorSays } from './parts';
import { DEEP_LENGTHS, chapterSegments, deepPlans, segmentAt, type DeepLength } from './plan';

type Played = { chapter: DeepChapter; passed: boolean; saveFailed?: boolean };
type Phase = { kind: 'choose' } | { kind: 'chapter'; index: number } | { kind: 'between'; index: number } | { kind: 'end' };

/**
 * The deep lesson (ADR 0026, the mockup's "שיעור מעמיק" screens): pick a length, then the chapters one after another, each
 * in the lesson player with its tutor's beats; a minute of recall between chapters; and an end screen of what moved on
 * the path. A chapter whose check is not passed is recorded without completing its lesson, and the session ends there.
 */
export function DeepLesson({ initialMinutes }: { initialMinutes?: DeepLength }) {
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const gender = useAppStore((s) => s.prefs.addressGender) ?? 'm';
  // The plan is fixed when the screen opens: completing a chapter moves the frontier, which must not re-plan the session.
  const [plans] = useState(() => deepPlans(steps, nextIndex));
  const [minutes, setMinutes] = useState<DeepLength>(initialMinutes ?? 20);
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  const [played, setPlayed] = useState<Played[]>([]);
  const startedAt = useRef(Date.now());
  const plan = plans[minutes];
  const first = plans[20].chapters[0];
  const unitId = first ? (getLesson(first.covers) ? first.covers.split('.')[0] : undefined) : undefined;

  const onChapterDone = useCallback(
    (index: number, p: Played) => {
      setPlayed((prev) => [...prev, p]);
      setPhase(p.passed && index + 1 < plan.chapters.length ? { kind: 'between', index } : { kind: 'end' });
    },
    [plan.chapters.length],
  );

  if (!first || !unitId) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <TutorSays text="לשיעור הבא במסלול עוד אין פרק מעמיק. בינתיים אפשר להמשיך במסלול כרגיל." gender={gender} />
          <Button title="חזרה" onPress={() => router.back()} testID="deep-back" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <AccentProvider accent={accentForUnit(unitId)}>
      {phase.kind === 'choose' ? (
        <ChooseLength
          unitId={unitId}
          plans={plans}
          minutes={minutes}
          gender={gender}
          onPick={setMinutes}
          onStart={() => {
            startedAt.current = Date.now();
            setPhase({ kind: 'chapter', index: 0 });
          }}
        />
      ) : phase.kind === 'chapter' ? (
        <ChapterPlayer
          key={phase.index}
          chapter={plan.chapters[phase.index]!}
          chapterNo={phase.index + 1}
          chapterCount={plan.chapters.length}
          minutes={minutes}
          startedAt={startedAt.current}
          onDone={(p) => onChapterDone(phase.index, p)}
        />
      ) : phase.kind === 'between' ? (
        <Between
          done={plan.chapters[phase.index]!}
          next={plan.chapters[phase.index + 1]!}
          nextNo={phase.index + 2}
          gender={gender}
          onGo={() => setPhase({ kind: 'chapter', index: phase.index + 1 })}
        />
      ) : (
        <EndScreen planned={plan.chapters} played={played} gender={gender} startedAt={startedAt.current} />
      )}
    </AccentProvider>
  );
}

function lessonTitle(lessonId: string): string {
  return getLesson(lessonId)?.titleHe ?? lessonId;
}

const LENGTH_COPY: Record<DeepLength, string> = {
  20: 'אינטואיציה, אנקדוטה ושיחה קצרה',
  40: 'ועוד חידוד שמחבר בין הפרקים',
  60: 'כל מה שנשאר ביחידה',
};

/** The mockup's "בוחרים אורך": the tutor's line, the three lengths with what each covers, the start button in the unit colour. */
function ChooseLength({
  unitId,
  plans,
  minutes,
  gender,
  onPick,
  onStart,
}: {
  unitId: string;
  plans: ReturnType<typeof deepPlans>;
  minutes: DeepLength;
  gender: Gender;
  onPick: (m: DeepLength) => void;
  onStart: () => void;
}) {
  const c = useTheme().theme.colors;
  const n = unitNumbers(course.course.sections).get(unitId);
  const unit = getUnit(unitId);
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]} testID="deep-choose">
      {/* The back mark first, at the right edge pointing right, as on every screen (I56). */}
      <View style={[styles.chooseHead, { justifyContent: 'flex-start', gap: mk(8) }]}>
        <Pressable testID="intro-back" accessibilityRole="button" accessibilityLabel="חזרה" onPress={() => router.back()} hitSlop={10}>
          <Icon name="back" size={22} color="textSecondary" />
        </Pressable>
        <Text style={[styles.h1, { color: c.text }]} accessibilityRole="header">
          שיעור מעמיק
        </Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TutorSays
          gender={gender}
          text={`נמשיך מאיפה שעצרת: ${n !== undefined ? `יחידה ${n}, ` : ''}{b:${unit?.titleHe ?? ''}}. נלמד את זה לעומק, עם ההיגיון והסיפורים שמאחורי המילים.`}
        />
        <View style={{ gap: mk(8) }}>
          {DEEP_LENGTHS.map((m, i) => {
            const p = plans[m];
            const prev = i > 0 ? plans[DEEP_LENGTHS[i - 1]!] : undefined;
            const same = !!prev && prev.chapters.length === p.chapters.length;
            const on = m === minutes;
            const k = p.chapters.length;
            return (
              <Pressable
                key={m}
                testID={`deep-length-${m}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, disabled: same }}
                disabled={same}
                onPress={() => onPick(m)}
                style={[
                  styles.len,
                  { borderColor: c.border, opacity: same ? 0.5 : 1 },
                  on && { borderColor: c.primary, borderWidth: 2, backgroundColor: c.primarySoft },
                ]}
              >
                <View style={styles.lenNum}>
                  <Text style={[styles.lenBig, { color: c.text }]}>{m}</Text>
                  <Text style={[styles.lenMin, { color: c.textSecondary }]}>דק'</Text>
                </View>
                <View style={{ flex: 1, gap: mk(2) }}>
                  <Text style={[styles.lenT, { color: c.text }]}>{k === 1 ? 'פרק אחד' : `${k} פרקים`}</Text>
                  <Text style={[styles.lenD, { color: c.textSecondary }]}>{same ? 'אין עוד פרקים מוכנים כרגע' : LENGTH_COPY[m]}</Text>
                  {on ? (
                    <View style={styles.chapChips}>
                      {p.chapters.map((ch) => (
                        <View key={ch.id} style={[styles.chapChip, { backgroundColor: c.bg }]}>
                          <Text style={[styles.chapChipText, { color: c.text }]}>{lessonTitle(ch.covers)}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <View style={styles.bottom}>
        <Button title={`מתחילים · ${minutes} דקות`} variant="primary" fullWidth testID="deep-start" onPress={onStart} />
      </View>
    </SafeAreaView>
  );
}

/** Who stands in the scene: the first character the unit's checkpoint talks with, else the tutor. */
function sceneCharacter(unitId: string): string {
  const turns = getUnit(unitId)?.checkpoint?.turns ?? [];
  return turns.find((t) => t.speaker !== 'user')?.speaker ?? 'samira';
}

/** One chapter in the lesson player: its beats are drawn here, its exercises by the player; recorded when it ends. */
function ChapterPlayer({
  chapter,
  chapterNo,
  chapterCount,
  minutes,
  startedAt,
  onDone,
}: {
  chapter: DeepChapter;
  chapterNo: number;
  chapterCount: number;
  minutes: number;
  startedAt: number;
  onDone: (p: Played) => void;
}) {
  const gender = useAppStore((s) => s.prefs.addressGender) ?? 'm';
  const covered = getLesson(chapter.covers);
  const built = useMemo(() => (covered ? buildChapterLesson(chapter, covered) : undefined), [chapter, covered]);
  const segments = useMemo(() => (built ? chapterSegments(built) : []), [built]);
  const [guess, setGuess] = useState<Record<number, { choice?: number; revealed: boolean }>>({});
  const unitId = chapter.covers.split('.')[0]!;
  const actor = useMemo(() => sceneCharacter(unitId), [unitId]);

  const parts: DeepPlayerParts | undefined = useMemo(() => {
    if (!built) return undefined;
    return {
      contextLessonId: chapter.covers,
      header: ({ authoredIndex, onClose }) => (
        <DeepHeader
          chapterNo={chapterNo}
          chapterCount={chapterCount}
          title={chapter.titleHe}
          minutes={minutes}
          startedAt={startedAt}
          segments={segments}
          current={segmentAt(segments, authoredIndex)}
          onClose={onClose}
        />
      ),
      beat: (i) => {
        const b = built.beats[i];
        if (!b) return undefined;
        const nextIsExercise = i + 1 < built.checkStart && !built.beats[i + 1];
        if (b.kind === 'scene') {
          return { body: <SceneBeat beat={b} gender={gender} characterId={actor} />, button: { label: heG('{בוא|בואי} נבין', gender) } };
        }
        if (b.kind === 'predict') {
          const g = guess[i] ?? { revealed: false };
          return {
            body: (
              <PredictBeat
                beat={b}
                gender={gender}
                choice={g.choice}
                revealed={g.revealed}
                onChoose={(choice) => setGuess((s) => ({ ...s, [i]: { choice, revealed: false } }))}
              />
            ),
            button: g.revealed
              ? { label: 'הבנתי' }
              : {
                  label: 'זה הניחוש שלי',
                  disabled: g.choice === undefined,
                  onPress: () => {
                    setGuess((s) => ({ ...s, [i]: { choice: s[i]?.choice, revealed: true } }));
                    return false;
                  },
                },
          };
        }
        return { body: <InsightBeat beat={b} gender={gender} />, button: { label: nextIsExercise ? 'לתרגל' : 'המשך' } };
      },
    };
  }, [built, chapter, chapterNo, chapterCount, minutes, startedAt, segments, gender, guess, actor]);

  const onFinish = useCallback(
    async (summary: SessionSummary, state: SessionState) => {
      if (!built) return;
      const passed = chapterPassed(state, built.checkStart);
      const store = useAppStore.getState();
      const stepIndex = store.steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === chapter.covers);
      let saveFailed = false;
      try {
        await store.recordLessonResult({ lessonId: chapter.covers, stepIndex, result: summary, now: new Date(), completes: passed });
      } catch (e) {
        console.warn('[deep] could not save the chapter', e instanceof Error ? e.message : String(e));
        saveFailed = true;
      }
      onDone({ chapter, passed, saveFailed });
    },
    [built, chapter, onDone],
  );

  if (!built || !parts) return null;
  return <LessonPlayer key={built.lesson.id} lesson={built.lesson} stepIndex={-1} onFinish={onFinish} deep={parts} />;
}

/** The mockup's "דקה של שליפה": what the last chapter taught, recalled without looking, and a hint of the next one. */
function Between({ done, next, nextNo, gender, onGo }: { done: DeepChapter; next: DeepChapter; nextNo: number; gender: Gender; onGo: () => void }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const [shown, setShown] = useState(false);
  const item = (getLesson(done.covers)?.newItems ?? []).map((id) => lexicon[id]).find((it) => it && it.kind !== 'grammar');
  const text = item ? resolveGender(item.text, gender) : undefined;
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.bg }]} testID="deep-between">
      <View style={styles.chooseHead}>
        <Text style={[styles.betweenTitle, { color: c.text }]}>{`בין פרק ${nextNo - 1} לפרק ${nextNo}`}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.scroll}>
        <TutorSays gender={gender} text={`פרק ${nextNo - 1} מאחוריך. לפני פרק ${nextNo}, דקה אחת: {תיזכר|תיזכרי} בלי לגלול.`} />
        {item && text ? (
          <Pressable
            testID="deep-recall"
            accessibilityRole="button"
            onPress={() => setShown(true)}
            style={[styles.recall, { backgroundColor: c.primarySoft }]}
          >
            <Text style={[styles.recallQ, { color: c.text }]}>{`איך אומרים "${heG(item.he[0] ?? '', gender)}"?`}</Text>
            {shown ? (
              <>
                <Text style={[styles.recallAr, { color: c.text }]}>{text.ar}</Text>
                <Text style={[styles.recallTr, { color: c.textSecondary }]}>{text.heTranslit}</Text>
              </>
            ) : (
              <Text style={[styles.recallTap, { color: c.textSecondary }]}>{heG('{נסה|נסי} בראש, ואז {הקש|הקישי} לבדיקה', gender)}</Text>
            )}
          </Pressable>
        ) : null}
        <View style={[styles.teaser, { backgroundColor: mockBg2(c, colorScheme) }]}>
          <Text style={[styles.teaserK, { color: c.text }]}>{`בפרק ${nextNo}`}</Text>
          <Text style={[styles.teaserT, { color: c.textSecondary }]}>{next.titleHe}</Text>
        </View>
      </ScrollView>
      <View style={styles.bottom}>
        <Button title={`לפרק ${nextNo}`} fullWidth testID="deep-next-chapter" onPress={onGo} />
      </View>
    </SafeAreaView>
  );
}

/** The mockup's "מה קרה במסלול": the unit colour, the tutor celebrating, each chapter with what it did on the path. */
function EndScreen({ planned, played, gender, startedAt }: { planned: readonly DeepChapter[]; played: readonly Played[]; gender: Gender; startedAt: number }) {
  const c = useTheme().theme.colors;
  const art = characterImages('samira', 'celebrate')?.full ?? characterImages('samira')?.full;
  const minutesPlayed = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
  const allPassed = played.every((p) => p.passed);
  const last = played[played.length - 1];
  const line = !allPassed
    ? 'הבדיקה של הפרק האחרון עוד לא עברה, אז השיעור שלו נשאר פתוח במסלול. בפעם הבאה נתחיל ממנו.'
    : (last?.chapter.missionHe ?? 'כל הכבוד. נתראה בפרק הבא.');
  const rows = planned.slice(0, Math.max(played.length, 1));
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: c.primaryFill }]} testID="deep-end">
      <ScrollView contentContainerStyle={[styles.scroll, { alignItems: 'stretch' }]}>
        {art ? <Image source={art} style={styles.endArt} contentFit="contain" accessibilityIgnoresInvertColors /> : null}
        <Text style={[styles.endH, { color: c.onPrimaryFill }]} accessibilityRole="header">
          {`${minutesPlayed === 1 ? 'דקה אחת' : `${minutesPlayed} דקות`}, ${played.length === 1 ? 'פרק אחד' : `${played.length} פרקים`}`}
        </Text>
        <View style={[styles.endCard, { backgroundColor: c.bg }]}>
          {rows.map((ch) => {
            const p = played.find((x) => x.chapter.id === ch.id);
            const ok = !!p?.passed;
            return (
              <View key={ch.id} style={styles.endRow} testID={`deep-end-${ch.covers}`}>
                <View style={[styles.endDot, { backgroundColor: c.primaryFill }]}>
                  <Icon name={ok ? 'check' : 'play'} size={14} color="onPrimaryFill" />
                </View>
                <Text style={[styles.endLesson, { color: c.text }]}>{lessonTitle(ch.covers)}</Text>
                <View style={[styles.endTag, { backgroundColor: ok ? c.successSoft : c.warningSoft }]}>
                  <Text style={[styles.endTagText, { color: ok ? c.onSuccessSoft : c.onWarningSoft }]}>{ok ? 'הושלם במסלול' : 'נתחיל מכאן'}</Text>
                </View>
              </View>
            );
          })}
          {played.some((p) => p.saveFailed) ? (
            <Text style={[styles.endWarn, { color: c.error }]}>חלק מהתוצאות לא נשמרו. השיעור יישאר פתוח במסלול.</Text>
          ) : null}
          <TutorSays text={line} gender={gender} testID="deep-end-line" />
        </View>
      </ScrollView>
      <View style={styles.bottom}>
        <Button title="לראות את המסלול" variant="secondary" fullWidth testID="deep-to-path" onPress={() => router.replace('/path')} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', padding: space.gutter, gap: mk(16) },
  chooseHead: { flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, paddingTop: mk(6), paddingBottom: mk(8) },
  h1: { fontFamily: fonts.fontUi[900], fontSize: mkFont(22), lineHeight: mkLine(30), letterSpacing: -0.4 },
  betweenTitle: { fontFamily: fonts.fontUi[900], fontSize: mkFont(14), lineHeight: mkLine(20), flex: 1, textAlign: 'center' },
  scroll: { paddingHorizontal: space.gutter, paddingTop: mk(4), paddingBottom: space.s6, gap: mk(12) },
  bottom: { paddingHorizontal: space.gutter, paddingBottom: space.s5, paddingTop: space.s3 },
  len: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(12), borderWidth: 1.5, borderRadius: mkRadius(18), paddingHorizontal: mk(12), paddingVertical: mk(10) },
  lenNum: { minWidth: mk(44), alignItems: 'center' },
  lenBig: { fontFamily: fonts.fontUi[900], fontSize: mkFont(22), lineHeight: mkLine(28), fontVariant: ['tabular-nums'] },
  lenMin: { fontFamily: fonts.fontUi[700], fontSize: mkFont(10), lineHeight: mkLine(13) },
  lenT: { fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(18), textAlign: 'auto' },
  lenD: { fontFamily: fonts.fontUi[400], fontSize: mkFont(11), lineHeight: mkLine(16), textAlign: 'auto' },
  chapChips: { flexDirection: rowFromRight, flexWrap: 'wrap', gap: mk(4), marginTop: mk(4) },
  chapChip: { borderRadius: mkRadius(8), paddingHorizontal: mk(6), paddingVertical: 1 },
  chapChipText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(10), lineHeight: mkLine(14) },
  recall: { borderRadius: mkRadius(22), padding: mk(16), alignItems: 'center', gap: mk(8) },
  recallQ: { fontFamily: fonts.fontUi[800], fontSize: mkFont(13), lineHeight: mkLine(18) },
  recallAr: { fontFamily: fonts.fontAr[700], fontSize: mkFont(30), lineHeight: mkLine(46) },
  recallTr: { fontFamily: fonts.fontUi[400], fontSize: mkFont(12), lineHeight: mkLine(16) },
  recallTap: { fontFamily: fonts.fontUi[400], fontSize: mkFont(12), lineHeight: mkLine(16) },
  teaser: { borderRadius: mkRadius(20), padding: mk(14), alignItems: 'center', gap: mk(4) },
  teaserK: { fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16) },
  teaserT: { fontFamily: fonts.fontUi[700], fontSize: mkFont(15), lineHeight: mkLine(20) },
  endArt: { alignSelf: 'center', width: mk(150), height: mk(150) },
  endH: { fontFamily: fonts.fontUi[900], fontSize: mkFont(22), lineHeight: mkLine(30), textAlign: 'center', letterSpacing: -0.4 },
  endCard: { borderRadius: mkRadius(22), padding: mk(14), gap: mk(10) },
  endRow: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(8) },
  endDot: { width: mk(26), height: mk(26), borderRadius: mkRadius(13), alignItems: 'center', justifyContent: 'center' },
  endLesson: { flex: 1, fontFamily: fonts.fontUi[700], fontSize: mkFont(12.5), lineHeight: mkLine(17), textAlign: 'auto' },
  endTag: { borderRadius: mkRadius(10), paddingHorizontal: mk(8), paddingVertical: 2 },
  endTagText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(10.5), lineHeight: mkLine(14) },
  endWarn: { fontFamily: fonts.fontUi[700], fontSize: mkFont(12), lineHeight: mkLine(16), textAlign: 'auto' },
});
