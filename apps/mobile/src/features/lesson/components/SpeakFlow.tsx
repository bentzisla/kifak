import type { ArText } from '@app/content-schema';
import { heG, normalizeArabic, type SpeechResult } from '@app/core';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Linking, Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { afterListening, micUsable, useArabicAudio, useMicPermission, useMicRecording } from '@/features/audio';
import { useAppStore } from '@/data';
import { getSpeechStatus, recordAttempt, useSpeechCheck, type SpeechCheck } from '@/features/speech';
import { mkFont, mkLine, mkRadius,  AppText, Button, Icon, fonts, mk, space, useReduceMotion, useTheme } from '@/ui';

import { AudioButton } from './AudioButton';
import { BarSlot, BarSlotLink } from './BottomBar';
import { rowFromRight } from './layout';
import { recallButtonsShown, recallLineHe, recallResultAction, type RecallClosedBy } from './recallRetry';
import { speechOffNote } from './speechOff';

interface Props {
  /** Native speaker clip to imitate. */
  nativeAudio: ArText | string;
  disabled: boolean;
  /**
   * "אמרתי נכון": the learner accepts their own attempt. `priorMisses` = recognizer results that missed before it (0 when
   * none): the answer carries it so the engine records a pass after a miss as not first-try (./speakRetry).
   */
  onSelfOk: (priorMisses: number) => void;
  /** Automatic speech check passed: the recognized transcript, and the recognizer misses before it (as for `onSelfOk`). */
  onStt: (transcript: string, priorMisses: number) => void;
  /** Arabic sentence(s) the learner should say (gender-resolved), for scoring and recognizer hints. */
  expected: string[];
  /** What the answer is scored against (core `spokenCandidates` / `sayCandidates`); absent: `expected`. */
  score?: string[];
  /** The other addressee gender's forms (`otherGenderArabic`): a transcript nearer to them is a miss (audit ENG-03). */
  rivals?: readonly string[];
  onCantSpeak?: () => void;
  /** Hide the native-speaker buttons (speak_respond: the clip is the answer, shown only with the hint). */
  hideNative?: boolean;
  /**
   * The unit's final `speak_respond` (ADR 0016 §4): called with the file of the learner's last attempt when the answer is
   * submitted, so the device keeps a copy. The recognizer is then asked to keep its audio too, where the device can.
   */
  onKeepRecording?: (uri: string) => void;
  /** The flow grew (a result, the heard words, the model clip): the lesson scrolls to its end so none of it is under the bar. */
  onGrow?: () => void;
}

/**
 * Calls `onGrow` when the flow becomes taller than it was (not on its first layout): what appeared after an attempt (the
 * result, what was heard, the answer and its clip) sat below the bottom bar (Ben's report on u31.l2, 2026-11-17).
 */
function useGrow(onGrow: (() => void) | undefined) {
  const height = useRef<number | undefined>(undefined);
  return (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    const before = height.current;
    height.current = h;
    if (before !== undefined && h > before + 1) onGrow?.();
  };
}

/**
 * With the device speech recognizer available (ADR 0004, `useSpeechCheck`) the mic runs the automatic check;
 * any error or timeout falls back silently, for that exercise, to the record & compare flow below.
 * Record & compare (ADR 0003 fallback flow, docs/screens/lesson-player.md §3 G):
 *  1. play the native speaker, 2. record with expo-audio, 3. play the recording back, 4. "אמרתי נכון" / "לנסות שוב".
 * When the microphone is denied or unavailable (no device, prefs.micOn off) only the self-check buttons are shown, so the
 * exercise is never blocked. On web the mic shows whenever the browser can record and its tap asks for permission
 * (features/audio/webMic); a site with the microphone blocked says how to allow it above the self-check. The recording is temporary and never sent anywhere; only with
 * `onKeepRecording` (the unit's final `speak_respond`) is a copy kept, on the device.
 */
export function SpeakFlow({ nativeAudio, disabled, onSelfOk, onStt, expected, score, rivals, onCantSpeak, hideNative, onKeepRecording, onGrow }: Props) {
  const onLayout = useGrow(onGrow);
  const micOn = useAppStore((s) => s.prefs.micOn);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const { play, playing, enabled } = useArabicAudio();
  const speech = useSpeechCheck();
  // Set once the speech check errored: record & compare for the rest of this exercise.
  const [fellBack, setFellBack] = useState(false);
  useEffect(() => {
    if (speech.state === 'error') setFellBack(true);
  }, [speech.state]);
  const useStt = speech.available && !fellBack;
  // The expo-audio mic permission is only needed for record & compare: when the recognizer runs it asks for its own.
  const perm = useMicPermission(micOn && speech.ready && !useStt);
  // Recognizer results that missed. A miss is never submitted (the learner may "לנסות שוב"), so the count rides on the answer
  // that is: a pass after a miss goes on as before, but the engine does not grade it as a first-try answer (./speakRetry).
  // It lives here, not in `SttPanel`, so it survives a fall back to record & compare.
  const misses = useRef(0);
  const countMiss = () => {
    misses.current += 1;
  };
  const selfOk = () => onSelfOk(misses.current);

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {!hideNative && (
        <View style={styles.audioRow}>
          <AudioButton size="lg" strong muted={!enabled} playing={playing} onPress={() => play(nativeAudio)} testID="native-audio" label="דובר ילידי, השמעה" />
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(nativeAudio, { slow: true })} testID="native-audio-slow" />
        </View>
      )}

      {useStt ? (
        <SttPanel
          speech={speech}
          expected={expected}
          {...(score ? { score } : {})}
          rivals={rivals}
          disabled={disabled}
          onSelfOk={selfOk}
          onStt={(transcript) => onStt(transcript, misses.current)}
          onMiss={countMiss}
          onKeep={onKeepRecording}
        />
      ) : !speech.ready ? (
        <AppText variant="heSmall" color="textSecondary">
          בודקים מיקרופון…
        </AppText>
      ) : micUsable(perm) ? (
        <>
          <SpeechOffLine speech={speech} fellBack={fellBack} onRetry={() => retryStt(speech, setFellBack)} />
          <Recorder disabled={disabled} onSelfOk={selfOk} onKeep={onKeepRecording} />
        </>
      ) : perm === 'checking' ? (
        <AppText variant="heSmall" color="textSecondary">
          בודקים מיקרופון…
        </AppText>
      ) : (
        <>
          {perm === 'blocked' && <MicBlockedLine />}
          <SelfCheckButtons disabled={disabled} onSelfOk={selfOk} onRetry={undefined} />
        </>
      )}

      {onCantSpeak && !disabled && (
        <BarSlotLink label={heG('לא {יכול|יכולה} לדבר עכשיו', gender)} testID="cant-speak" onPress={onCantSpeak} />
      )}
    </View>
  );
}

/** The line under the record & compare mic. */
function recorderHint(rec: { phase: string; failed: boolean; asking: boolean }): string {
  if (rec.phase === 'recording') return LISTENING_HINT;
  // Web: the browser's microphone prompt, opened by the tap (features/audio/webMic).
  if (rec.asking) return '{אשר|אשרי} את המיקרופון בחלון של הדפדפן';
  return rec.failed ? 'ההקלטה לא הצליחה. {נסה|נסי} שוב.' : IDLE_HINT;
}

/**
 * Web: the site may not use the microphone (the learner or the browser blocked it). Says how to allow it; the exercise goes
 * on with the self-check below. Allowing it in the site settings brings the mic back at once (features/audio/webMic).
 */
function MicBlockedLine() {
  return (
    <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="mic-blocked">
      {'המיקרופון חסום באתר הזה. כדי לדבר, {פתח|פתחי} את הגדרות האתר (הסמל שליד הכתובת) {ואפשר|ואפשרי} מיקרופון.'}
    </AppText>
  );
}

/** Back from record & compare to the recognizer, for this exercise (a refused permission is asked again on the mic tap). */
function retryStt(speech: SpeechCheck, setFellBack: (v: boolean) => void) {
  speech.reset();
  setFellBack(false);
}

/**
 * One quiet line above record & compare saying why the automatic check is not running, with the one action that can bring
 * it back (./speechOff). Without it a lost permission looked like the transcript feature had been removed (Ben, 2026-10-25).
 */
function SpeechOffLine({ speech, fellBack, onRetry }: { speech: SpeechCheck; fellBack: boolean; onRetry: () => void }) {
  const prefOn = useAppStore((s) => s.prefs.speechCheck);
  if (Platform.OS === 'web') return null;
  const note = speechOffNote({
    prefOn,
    available: speech.available,
    fellBack,
    ...(speech.failure ? { failure: speech.failure } : {}),
    ...(getSpeechStatus()?.label ? { statusLabel: getSpeechStatus()!.label } : {}),
  });
  if (!note) return null;
  const act = note.action;
  const press = () => {
    if (!act) return;
    if (act.kind === 'enable') void useAppStore.getState().updatePrefs({ speechCheck: true });
    else if (act.kind === 'settings') void Linking.openSettings();
    else onRetry();
  };
  return (
    <View style={styles.offLine} testID="speech-off">
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
        {note.text}
      </AppText>
      {act && <Button title={act.label} size="sm" variant="secondary" testID={`speech-off-${act.kind}`} onPress={press} />}
    </View>
  );
}

/** Words of the best-matching expected sentence, each marked as recognized or missed. */
function markWords(expected: string[], missed: string[]): { word: string; ok: boolean }[] {
  const missedSet = new Set(missed);
  let best = expected[0] ?? '';
  let bestHits = -1;
  for (const e of expected) {
    const hits = e.split(/\s+/).filter((w) => missedSet.has(normalizeArabic(w))).length;
    if (hits > bestHits) {
      best = e;
      bestHits = hits;
    }
  }
  return best
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({ word, ok: !missedSet.has(normalizeArabic(word)) }));
}

/**
 * What the recognizer heard: "שמענו:" and the transcript on one line, then the expected words marked ✓/✕. Compact, so it
 * stays on screen together with a revealed answer card and the bar's buttons (Ben's report 2026-10-24, u26.l4).
 */
function Heard({ transcript, marked }: { transcript: string; marked: { word: string; ok: boolean }[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={styles.heard}>
      <View style={styles.heardLine}>
        <AppText variant="heSmall" color="textSecondary">
          שמענו:
        </AppText>
        {/* The Arabic face, as the marked words under it: in the Hebrew one the phone fell back to its own Arabic font. */}
        <Text style={[styles.transcript, { color: c.text }]} accessibilityLanguage="ar" testID="speech-transcript">
          {transcript}
        </Text>
      </View>
      {/* One Text with the words as spans: the line breaks are the text's own. A row of separate word views wrapped, but Android
          measured it as one line, so the second line was drawn over the answer under it (Ben's reports 2026-11-13, 2026-11-15
          and on u08.l9, 2026-11-20). */}
      <Text style={styles.words} testID="speech-marks">
        {marked.map((w, i) => (
          <Text key={i}>
            {i > 0 ? '\u2003' : ''}
            <Text style={[styles.mark, { color: w.ok ? c.success : c.error }]}>{w.ok ? '\u2713' : '\u2715'}</Text>
            {'\u2009'}
            <Text style={{ color: w.ok ? c.success : c.error, textDecorationLine: w.ok ? 'none' : 'underline' }}>{w.word}</Text>
          </Text>
        ))}
      </Text>
    </View>
  );
}

/** Automatic check: listen, show what was heard with the missed words marked, accept or let the learner retry. */
function SttPanel({
  speech,
  expected,
  score,
  rivals,
  disabled,
  onSelfOk,
  onStt,
  onMiss,
  onKeep,
}: {
  speech: SpeechCheck;
  expected: string[];
  /** What the answer is scored against (core `spokenCandidates` / `sayCandidates`); absent: `expected`. */
  score?: string[];
  rivals?: readonly string[];
  disabled: boolean;
  onSelfOk: () => void;
  onStt: (transcript: string) => void;
  /** A recognizer result that missed (once per result): the flow counts it for the answer that is finally submitted. */
  onMiss: () => void;
  /** Keep the recognizer's audio of the submitted attempt (see `Props.onKeepRecording`). */
  onKeep?: (uri: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { state, result, transcript } = speech;
  const listening = state === 'listening';
  const passed = state === 'result' && result?.verdict === 'correct';
  const missed = state === 'result' && !passed;
  const [offer, setOffer] = useState(false);
  const keep = () => {
    const uri = onKeep ? speech.recording() : null;
    if (uri) onKeep!(uri);
  };

  // Count the attempt once per result (session-level, survives remounts) and submit passes after a beat.
  useEffect(() => {
    if (state !== 'result' || !result) return;
    const ok = result.verdict === 'correct';
    if (recordAttempt(ok)) setOffer(true);
    if (!ok) {
      onMiss();
      return;
    }
    const t = setTimeout(() => {
      keep();
      onStt(transcript);
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, result]);

  const marked = state === 'result' && result ? markWords(expected, result.missedTokens) : [];

  return (
    <View style={styles.wrap}>
      {state !== 'result' && (
        <>
          <MicButton
            phase={micPhase(state)}
            disabled={disabled}
            level={speech.level}
            onPress={() => (listening || state === 'starting' ? speech.stop() : speech.start(expected, { ...(onKeep ? { keepAudio: true } : {}), ...(rivals ? { rivals } : {}), ...(score ? { score } : {}) }))}
          />
          <SpeechHint state={state} heardNothing={speech.heardNothing} />
        </>
      )}
      {state === 'result' && (
        <View style={styles.wrap} testID="speech-result">
          <Heard transcript={transcript} marked={marked} />
          {missed && (
            <AppText variant="heBody" testID="speech-miss">
              {'לא בדיוק, {נסה|נסי} שוב'}
            </AppText>
          )}
          {missed && (
            <SelfCheckButtons
              disabled={disabled}
              onSelfOk={() => {
                keep();
                onSelfOk();
              }}
              onRetry={speech.reset}
            />
          )}
        </View>
      )}
      {offer && (
        <View style={[styles.offer, { borderColor: c.border, backgroundColor: c.surface }]} testID="speech-offer">
          <AppText variant="heSmall">נראה שזיהוי הדיבור מתקשה. לעבור לבדיקה עצמית?</AppText>
          <View style={styles.selfRow}>
            <Button
              title="כן, {עבור|עברי}"
              size="sm"
              testID="speech-offer-yes"
              onPress={() => {
                setOffer(false);
                void useAppStore.getState().updatePrefs({ speechCheck: false });
              }}
            />
            <Button title="לא, נמשיך לנסות" size="sm" variant="secondary" testID="speech-offer-no" onPress={() => setOffer(false)} />
          </View>
        </View>
      )}
    </View>
  );
}

/** Mic / stop / waiting glyph inside the round mic button (icons, not emoji). */
function MicGlyph({ state, color }: { state: 'mic' | 'stop' | 'wait'; color: string }) {
  if (state === 'stop') return <View style={[styles.stopSquare, { backgroundColor: color }]} />;
  if (state === 'wait') return <AppText variant="heH2" style={{ color }}>...</AppText>;
  return <Icon name="mic" size={mk(28)} color={color} />;
}

const IDLE_HINT = '{לחץ|לחצי} על המיקרופון {ודבר|ודברי}';
/** Said while the microphone is open: the app waits (features/audio/listenWindow), so the learner may take time to think. */
const LISTENING_HINT = 'מקשיבים. {קח|קחי} את הזמן';

type MicPhase = 'idle' | 'starting' | 'listening' | 'processing';
const micPhase = (s: SpeechCheck['state']): MicPhase => (s === 'starting' || s === 'listening' || s === 'processing' ? s : 'idle');

/** The line under the recognizer's mic button. */
function SpeechHint({ state, heardNothing }: { state: SpeechCheck['state']; heardNothing: boolean }) {
  const nothing = heardNothing && state === 'idle';
  const text =
    state === 'starting'
      ? 'רגע…'
      : state === 'listening'
        ? LISTENING_HINT
        : state === 'processing'
          ? 'בודקים…'
          : nothing
            ? 'לא שמענו כלום. {לחץ|לחצי} {ונסה|ונסי} שוב'
            : IDLE_HINT;
  return (
    <AppText variant="heSmall" color="textSecondary" testID={nothing ? 'speech-nothing' : undefined}>
      {text}
    </AppText>
  );
}

/**
 * The round mic button of every speaking flow. Listening (the microphone is open): red with a stop square inside a soft
 * halo that follows the input level (`level`, 0..1: the recognizer's volumechange or the recorder's metering), so the learner
 * sees the app hearing them; still at its resting size when the room is quiet or no level is reported. Reduce motion: the
 * resting halo, not moving. Starting: red, no halo yet (the start earcon plays and the microphone opens; a tap cancels).
 * Processing: dimmed, "...".
 */
function MicButton({
  phase,
  disabled,
  onPress,
  recorder,
  level,
}: {
  phase: MicPhase;
  disabled: boolean;
  onPress: () => void;
  recorder?: boolean;
  level?: Animated.Value;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const reduce = useReduceMotion();
  const listening = phase === 'listening';
  const live = listening || phase === 'starting';
  const follow = listening && reduce === false && level !== undefined;

  const label = listening
    ? recorder
      ? 'מקליט, הקשה עוצרת'
      : 'מקשיב, הקשה עוצרת'
    : phase === 'starting'
      ? 'מתחיל להקשיב, הקשה מבטלת'
      : phase === 'processing'
        ? 'בודקים'
        : recorder
          ? 'הקשה להתחלת הקלטה'
          : 'הקשה להתחלת דיבור';
  return (
    <View style={styles.micCol}>
      <View style={styles.micWrap}>
        {listening && (
          <Animated.View
            pointerEvents="none"
            testID="mic-listening"
            style={[
              styles.micRing,
              { borderColor: c.errorFill, backgroundColor: c.errorFill },
              follow
                ? {
                    opacity: level.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.4], extrapolate: 'clamp' }),
                    transform: [{ scale: level.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1.45], extrapolate: 'clamp' }) }],
                  }
                : { opacity: 0.18, transform: [{ scale: 1.12 }] },
            ]}
          />
        )}
        <Pressable
          testID="mic"
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ busy: live || phase === 'processing' }}
          disabled={disabled || phase === 'processing'}
          onPress={onPress}
          style={[
            styles.mic,
            // The *Fill / on*Fill pairs (docs/03 §5): in dark the bright `primary` / `error` are text colours, and a light
            // glyph on them fails 3:1 (audit UI-02).
            {
              backgroundColor: live ? c.errorFill : c.primaryFill,
              opacity: phase === 'processing' ? 0.6 : 1,
              ...(live ? {} : { outlineWidth: mk(8), outlineColor: c.primarySoft, outlineStyle: 'solid' as const }),
            },
          ]}
        >
          <MicGlyph state={live ? 'stop' : phase === 'processing' ? 'wait' : 'mic'} color={live ? c.onErrorFill : c.onPrimaryFill} />
        </Pressable>
      </View>
      <Wave color={live ? c.errorFill : c.primaryFill} level={follow ? level : undefined} live={listening} />
    </View>
  );
}

/** Bar heights of the mockup's `.gwave` under the mic, in mockup points. */
const WAVE = [10, 20, 13, 26, 16, 28, 13, 22, 10];

/**
 * The mockup's live sound wave (`.gwave`) under the mic: nine thin bars in the unit colour. Resting they are drawn quiet;
 * while the microphone is open they follow the input level, so the learner sees the app hearing them.
 */
function Wave({ color, level, live }: { color: string; level?: Animated.Value; live: boolean }) {
  return (
    <View style={styles.wave} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {WAVE.map((h, i) => (
        <Animated.View
          key={i}
          style={[
            styles.waveBar,
            { height: mk(h), backgroundColor: color, opacity: live ? 1 : 0.35 },
            level ? { transform: [{ scaleY: level.interpolate({ inputRange: [0, 1], outputRange: [0.35 + (i % 3) * 0.1, 1], extrapolate: 'clamp' }) }] } : null,
          ]}
        />
      ))}
    </View>
  );
}

function Recorder({ disabled, onSelfOk, onKeep }: { disabled: boolean; onSelfOk: () => void; onKeep?: (uri: string) => void }) {
  const rec = useMicRecording();
  const recording = rec.phase === 'recording';

  return (
    <View style={styles.wrap}>
      {rec.phase !== 'recorded' && (
        <>
          <MicButton recorder level={rec.level} phase={recording ? 'listening' : 'idle'} disabled={disabled} onPress={() => void (recording ? rec.stop() : rec.start())} />
          <AppText variant="heSmall" color="textSecondary">
            {recorderHint(rec)}
          </AppText>
        </>
      )}
      {rec.phase === 'recorded' && (
        <>
          <Button title="השמעת ההקלטה שלי" variant="secondary" size="sm" onPress={rec.playMine} testID="play-mine" />
          <SelfCheckButtons
            disabled={disabled}
            onSelfOk={() => {
              const uri = onKeep ? rec.recorded() : null;
              if (uri) onKeep!(uri);
              onSelfOk();
            }}
            onRetry={rec.reset}
          />
        </>
      )}
    </View>
  );
}

function SelfCheckButtons({ disabled, onSelfOk, onRetry }: { disabled: boolean; onSelfOk: () => void; onRetry: (() => void) | undefined }) {
  // Local guard so a double tap cannot submit twice.
  const [done, setDone] = useState(false);
  const press = () => {
    setDone(true);
    onSelfOk();
  };
  // Nothing to retry (no microphone): the mockup's `.gtwo`, "אמרתי נכון ✓" as a small green pill on the same line as
  // "לא יכול לדבר עכשיו", not a big button floating mid-screen.
  if (!onRetry) {
    return (
      <BarSlot order={2}>
        <OkPill disabled={disabled || done} onPress={press} />
      </BarSlot>
    );
  }
  return (
    <BarButtons
      primary={
        <Button
          title="אמרתי נכון"
          fullWidth
          disabled={disabled || done}
          testID="self-ok"
          onPress={() => {
            setDone(true);
            onSelfOk();
          }}
        />
      }
      secondary={onRetry ? [<Button key="retry" title="לנסות שוב" variant="secondary" fullWidth disabled={disabled || done} testID="self-retry" onPress={onRetry} />] : []}
    />
  );
}

// ---- recall (say_he_to_ar, ADR 0017 §2) ---------------------------------------------------------------------------

interface RecallProps {
  /** The model clip, played once when the answer is revealed (and by the replay buttons). */
  nativeAudio: ArText;
  /** Accepted answers (target + alsoAccept, gender-resolved), for scoring and for marking the heard words. */
  expected: string[];
  /** What the answer is scored against (core `spokenCandidates` / `sayCandidates`); absent: `expected`. */
  score?: string[];
  /** Scores the transcript itself (an unscripted checkpoint turn, core `scoreOpenTurn`): `expected` is then empty. */
  scorer?: (transcript: string) => SpeechResult;
  /** The other addressee gender's forms (`otherGenderArabic`): a transcript nearer to them is a miss (audit ENG-03). */
  rivals?: readonly string[];
  disabled: boolean;
  /** The answer is on screen (the parent shows the Arabic card). Set by `onReveal`. */
  revealed: boolean;
  onReveal: () => void;
  /** A transcript was heard (it passed, or the learner pressed "המשך" after a miss): the engine grades it. */
  onStt: (transcript: string) => void;
  /** "אמרתי נכון" (true) or "לא הצלחתי" (false) after the reveal. */
  onSelf: (ok: boolean) => void;
  /** "לא יודע/ת". */
  onDontKnow: () => void;
  onCantSpeak?: () => void;
  /**
   * The revealed answer card (`say_he_to_ar`), drawn once `revealed` under what was heard and above the replay buttons, so
   * prompt, "שמענו", answer and the bar fit a phone screen. A dialogue `say` line shows its answer in the bubble instead.
   */
  answer?: ReactNode;
  /**
   * A heard pass is graded only once the reveal's clip has played to its end: a dialogue `say` line closes its panel when
   * graded, which cut the clip (Ben, 2026-10-26). `say_he_to_ar` grades after the short beat: its sheet does not stop the
   * clip, and waiting for it made the microphone feel slow to close (Ben's report 2026-10-28, u12.l9).
   */
  holdForClip?: boolean;
  /** As `SpeakFlow`'s `onGrow`. */
  onGrow?: () => void;
}

/**
 * Recall flow of `say_he_to_ar`: the same mic, recognizer, record & compare and self-check as `SpeakFlow`, in the order
 * that makes the learner recall first. Nothing of the answer is shown or played before an attempt; the reveal (Arabic card in
 * the parent, model clip once, replay and slow buttons) follows ANY attempt.
 *  - Recognizer: a pass is submitted after a beat; a miss shows what was heard with the missed words marked, then "אמרתי נכון"
 *    (the recognizer misheard), "לנסות שוב" (practice: not graded, see ./recallRetry) or "המשך" (wrong). The recognizer gets
 *    no phrase hints (ADR 0017 decision 7).
 *  - Record & compare: record FIRST, then the reveal, the clip, the learner's own recording, "אמרתי נכון" / "לנסות שוב" /
 *    "לא הצלחתי".
 *  - No microphone: "אמרו בקול, ואז הציגו את התשובה", "הצג תשובה", then the same two self-check buttons. Never blocks.
 */
export function RecallFlow({ nativeAudio, expected, score, scorer, rivals, disabled, revealed, onReveal, onStt, onSelf, onDontKnow, onCantSpeak, answer, holdForClip = false, onGrow }: RecallProps) {
  const onLayout = useGrow(onGrow);
  const micOn = useAppStore((s) => s.prefs.micOn);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const { play, playing, enabled, silentByDesign } = useArabicAudio();
  const speech = useSpeechCheck();
  const [fellBack, setFellBack] = useState(false);
  useEffect(() => {
    if (speech.state === 'error') setFellBack(true);
  }, [speech.state]);
  const useStt = speech.available && !fellBack;
  const perm = useMicPermission(micOn && speech.ready && !useStt);

  // The model clip plays once, when the answer is first shown, and only once the listening has fully ended (its end earcon,
  // the recognizer letting go of the audio): started under them it was sometimes silent or cut off. Replay and slow are the
  // buttons below. `clipHeard` resolves when that first play is over, so a heard pass moves on only after it (see RecallStt).
  const played = useRef(false);
  const clipHeard = useRef(deferred());
  useEffect(() => {
    if (!revealed || played.current) return;
    played.current = true;
    let live = true;
    void afterListening().then(() => {
      if (live) play(nativeAudio, { onEnd: () => clipHeard.current.resolve() });
      else clipHeard.current.resolve();
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed]);

  // After the reveal: what was heard first (under the prompt), then the answer, then its replay buttons.
  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {useStt ? (
        <RecallStt speech={speech} expected={expected} {...(score ? { score } : {})} {...(scorer ? { scorer } : {})} rivals={rivals} disabled={disabled} onReveal={onReveal} onSelf={onSelf} onStt={onStt} clipHeard={holdForClip ? clipHeard.current.promise : Promise.resolve()} />
      ) : !speech.ready || perm === 'checking' ? (
        <AppText variant="heSmall" color="textSecondary">
          בודקים מיקרופון…
        </AppText>
      ) : micUsable(perm) ? (
        <>
          {!revealed && <SpeechOffLine speech={speech} fellBack={fellBack} onRetry={() => retryStt(speech, setFellBack)} />}
          <RecallRecorder disabled={disabled} revealed={revealed} onReveal={onReveal} onSelf={onSelf} />
        </>
      ) : (
        <View style={styles.wrap} testID="recall-no-mic">
          {!revealed ? (
            <>
              {perm === 'blocked' && <MicBlockedLine />}
              <AppText variant="heBody" style={{ textAlign: 'center' }}>
                {'{אמור|אמרי} בקול, ואז {הצג|הציגי} את התשובה'}
              </AppText>
              <BarSlot>
                <Button title="הצגת התשובה" fullWidth disabled={disabled} testID="show-answer" onPress={onReveal} />
              </BarSlot>
            </>
          ) : (
            <SelfJudgeButtons disabled={disabled} onSelf={onSelf} />
          )}
        </View>
      )}

      {revealed && answer}
      {revealed && !silentByDesign(nativeAudio) && (
        <View style={styles.audioRow}>
          <AudioButton size="lg" strong muted={!enabled} playing={playing} onPress={() => play(nativeAudio)} testID="native-audio" label="דובר ילידי, השמעה" />
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(nativeAudio, { slow: true })} testID="native-audio-slow" />
        </View>
      )}

      {!revealed && !disabled && (
        <BarSlotLink label={heG('לא {יודע|יודעת}', gender)} testID="dont-know" onPress={onDontKnow} />
      )}
      {onCantSpeak && !disabled && (
        <BarSlotLink label={heG('לא {יכול|יכולה} לדבר עכשיו', gender)} testID="cant-speak" onPress={onCantSpeak} />
      )}
    </View>
  );
}

/** Recognizer panel of the recall flow: mic, then the reveal with what was heard; a pass is submitted, a miss waits for the learner. */
function RecallStt({
  speech,
  expected,
  score,
  scorer,
  rivals,
  disabled,
  onReveal,
  onSelf,
  onStt,
  clipHeard,
}: {
  speech: SpeechCheck;
  expected: string[];
  /** What the answer is scored against (core `spokenCandidates` / `sayCandidates`); absent: `expected`. */
  score?: string[];
  scorer?: (transcript: string) => SpeechResult;
  rivals?: readonly string[];
  disabled: boolean;
  onReveal: () => void;
  onSelf: (ok: boolean) => void;
  onStt: (transcript: string) => void;
  /** Resolves when the model clip the reveal plays is over (played to its end, cut off, or there is none). */
  clipHeard: Promise<void>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { state, result, transcript } = speech;
  const listening = state === 'listening';
  const passed = state === 'result' && result?.verdict === 'correct';
  const [offer, setOffer] = useState(false);
  // Which button closed the result: both lock the buttons, only "אמרתי נכון" changes the line (`recallLineHe`).
  const [closedBy, setClosedBy] = useState<RecallClosedBy>();
  const done = closedBy !== undefined;
  // The first result is the attempt the engine grades; the results after "לנסות שוב" are practice (see ./recallRetry).
  const heard = useRef(0);
  const firstTranscript = useRef('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (state !== 'result' || !result) return;
    onReveal();
    const index = heard.current++;
    setAttempt(index);
    const ok = result.verdict === 'correct';
    if (index === 0) firstTranscript.current = transcript;
    if (recordAttempt(ok)) setOffer(true);
    if (recallResultAction(index, ok) !== 'submit') return;
    // A beat to read what was heard, see the answer and hear it to its end, then the engine grades it. Grading earlier let a
    // dialogue `say` line close its panel under the clip and cut it off (Ben, 2026-10-26).
    let live = true;
    void revealHeard(clipHeard).then(() => live && onStt(transcript));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, result]);
  const buttons = state === 'result' && recallButtonsShown(attempt, passed);

  const marked = state === 'result' && result ? markWords(expected, result.missedTokens) : [];

  return (
    <View style={styles.wrap}>
      {state !== 'result' && (
        <>
          <MicButton
            phase={micPhase(state)}
            disabled={disabled}
            level={speech.level}
            // No phrase hints: the answer is recalled, not read (ADR 0017 decision 7).
            onPress={() => (listening || state === 'starting' ? speech.stop() : speech.start(expected, { hints: false, ...(rivals ? { rivals } : {}), ...(score ? { score } : {}), ...(scorer ? { scorer } : {}) }))}
          />
          <SpeechHint state={state} heardNothing={speech.heardNothing} />
        </>
      )}
      {state === 'result' && (
        <View style={styles.wrap} testID="speech-result">
          <Heard transcript={transcript} marked={marked} />
          {buttons && (
            <AppText variant="heBody" testID="speech-miss">
              {recallLineHe(attempt, passed, closedBy)}
            </AppText>
          )}
          {buttons && (
            <BarButtons
              primary={
                <Button
                  title="אמרתי נכון"
                  fullWidth
                  disabled={disabled || done}
                  testID="self-ok"
                  onPress={() => {
                    setClosedBy('self');
                    onSelf(true);
                  }}
                />
              }
              secondary={[
                <Button key="retry" title="לנסות שוב" variant="secondary" fullWidth disabled={disabled || done} testID="self-retry" onPress={speech.reset} />,
                <Button
                  key="continue"
                  title="המשך"
                  variant="secondary"
                  fullWidth
                  disabled={disabled || done}
                  testID="miss-continue"
                  // The transcript of the FIRST attempt is the answer: the engine grades it wrong and names the words it missed.
                  onPress={() => {
                    setClosedBy('continue');
                    onStt(firstTranscript.current);
                  }}
                />,
              ]}
            />
          )}
        </View>
      )}
      {offer && (
        <View style={[styles.offer, { borderColor: c.border, backgroundColor: c.surface }]} testID="speech-offer">
          <AppText variant="heSmall">נראה שזיהוי הדיבור מתקשה. לעבור לבדיקה עצמית?</AppText>
          <View style={styles.selfRow}>
            <Button
              title="כן, {עבור|עברי}"
              size="sm"
              testID="speech-offer-yes"
              onPress={() => {
                setOffer(false);
                void useAppStore.getState().updatePrefs({ speechCheck: false });
              }}
            />
            <Button title="לא, נמשיך לנסות" size="sm" variant="secondary" testID="speech-offer-no" onPress={() => setOffer(false)} />
          </View>
        </View>
      )}
    </View>
  );
}

/** A promise with its resolve outside (the reveal's model clip, see RecallFlow). */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/** The shortest beat after a heard pass, to read what was heard and see the answer. */
const PASS_BEAT_MS = 900;
/** The longest wait for the reveal's clip (a clip the system paused never reports its end). */
const CLIP_WAIT_MAX_MS = 8000;

/** After a heard pass: the beat AND the reveal's clip, whichever ends later (the clip waited for at most CLIP_WAIT_MAX_MS). */
function revealHeard(clipHeard: Promise<void>): Promise<void> {
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  return Promise.all([wait(PASS_BEAT_MS), Promise.race([clipHeard, wait(CLIP_WAIT_MAX_MS)])]).then(() => undefined);
}

/** Record & compare of the recall flow: record first (nothing shown), then the reveal, the learner's recording and the self-check. */
function RecallRecorder({ disabled, revealed, onReveal, onSelf }: { disabled: boolean; revealed: boolean; onReveal: () => void; onSelf: (ok: boolean) => void }) {
  const rec = useMicRecording();
  const recording = rec.phase === 'recording';
  const recorded = rec.phase === 'recorded';
  useEffect(() => {
    if (recorded && !revealed) onReveal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorded]);

  return (
    <View style={styles.wrap}>
      {!recorded && (
        <>
          <MicButton recorder level={rec.level} phase={recording ? 'listening' : 'idle'} disabled={disabled} onPress={() => void (recording ? rec.stop() : rec.start())} />
          <AppText variant="heSmall" color="textSecondary">
            {recorderHint(rec)}
          </AppText>
        </>
      )}
      {recorded && (
        <>
          <Button title="השמעת ההקלטה שלי" variant="secondary" size="sm" onPress={rec.playMine} testID="play-mine" />
          <SelfJudgeButtons disabled={disabled} onSelf={onSelf} onRetry={rec.reset} />
        </>
      )}
    </View>
  );
}

/**
 * "אמרתי נכון" / "לא הצלחתי": the learner judges their own attempt after seeing and hearing the answer. With a recording to
 * redo, "לנסות שוב" records again (the answer stays on screen; only the final judgement is submitted).
 */
/** The mockup's `.gok`: a green-tinted pill, 800 12 pt, "אמרתי נכון ✓". testID `self-ok`. */
function OkPill({ disabled, onPress }: { disabled: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID="self-ok"
      accessibilityRole="button"
      accessibilityLabel="אמרתי נכון"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.okPill, { opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] }]}
    >
      <View style={[styles.okInner, { backgroundColor: c.successSoft }]}>
        <Text style={[styles.okText, { color: c.success }]}>אמרתי נכון ✓</Text>
      </View>
    </Pressable>
  );
}

function SelfJudgeButtons({ disabled, onSelf, onRetry }: { disabled: boolean; onSelf: (ok: boolean) => void; onRetry?: () => void }) {
  const [done, setDone] = useState(false);
  const press = (ok: boolean) => {
    setDone(true);
    onSelf(ok);
  };
  return (
    <BarButtons
      primary={<Button title="אמרתי נכון" fullWidth disabled={disabled || done} testID="self-ok" onPress={() => press(true)} />}
      secondary={[
        ...(onRetry ? [<Button key="retry" title="לנסות שוב" variant="secondary" fullWidth disabled={disabled || done} testID="self-retry" onPress={onRetry} />] : []),
        <Button key="not" title="לא הצלחתי" variant="secondary" fullWidth disabled={disabled || done} testID="self-not" onPress={() => press(false)} />,
      ]}
    />
  );
}

/** The self-check actions in the lesson's bottom bar (R7): the main one full width, the others side by side under it. */
function BarButtons({ primary, secondary }: { primary: ReactNode; secondary: ReactNode[] }) {
  return (
    <BarSlot>
      <View style={styles.barButtons}>
        {primary}
        {secondary.length > 0 ? (
          <View style={styles.barRow}>
            {secondary.map((b, i) => (
              <View key={i} style={styles.barCell}>
                {b}
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </BarSlot>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.s4 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: space.s5 },
  selfRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s4 },
  micCol: { alignItems: 'center', gap: mk(4) },
  wave: { flexDirection: 'row', alignItems: 'center', gap: mk(3), height: mk(30) },
  waveBar: { width: mk(4), borderRadius: mkRadius(2) },
  micWrap: { width: mk(66) + 2 * mk(8) + 16, height: mk(66) + 2 * mk(8) + 16, alignItems: 'center', justifyContent: 'center' },
  micRing: { position: 'absolute', width: mk(66), height: mk(66), borderRadius: mkRadius(33), borderWidth: 4 },
  // The mockup's `.mic`: a 66 pt disc in the unit colour inside an 8 pt halo of it.
  mic: { width: mk(66), height: mk(66), borderRadius: mkRadius(33), alignItems: 'center', justifyContent: 'center' },
  stopSquare: { width: 22, height: 22, borderRadius: 4 },
  heard: { alignItems: 'center', gap: space.s2, alignSelf: 'stretch' },
  heardLine: { flexDirection: rowFromRight, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'baseline', columnGap: space.s2 },
  // Full width: centred by `heard` (alignItems center) the row was measured as one line, so when the marks wrapped the
  // second line was drawn over "לא בדיוק" below it (Ben's reports 2026-11-13 and 2026-11-15, u32.l2 and deep.u31.d5).
  // The Arabic font with a line height of its own: with the system font Android measured the line too short, and the
  // "try again" line under it was drawn over the marked words (Ben's report 2026-10-26, u10.l9).
  words: { alignSelf: 'stretch', textAlign: 'center', writingDirection: 'rtl', fontFamily: fonts.fontAr[700], fontSize: 20, lineHeight: 34 },
  transcript: { flexShrink: 1, textAlign: 'center', writingDirection: 'rtl', fontFamily: fonts.fontAr[500], fontSize: 20, lineHeight: 34 },
  mark: { fontFamily: fonts.fontUi[800], fontSize: 16 },
  offLine: { flexDirection: rowFromRight, flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: space.s3 },
  offer: { borderWidth: 1, borderRadius: 16, padding: space.s4, gap: space.s3, alignItems: 'center', alignSelf: 'stretch' },
  barButtons: { gap: space.s3 },
  okPill: { minHeight: 44, justifyContent: 'center' },
  okInner: { borderRadius: mkRadius(16), paddingHorizontal: mk(12), paddingVertical: mk(8) },
  okText: { fontFamily: fonts.fontUi[800], fontSize: mkFont(12), lineHeight: mkLine(16) },
  barRow: { flexDirection: 'row', gap: space.s3 },
  barCell: { flex: 1 },
});
