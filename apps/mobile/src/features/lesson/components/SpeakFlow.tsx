import type { ArText } from '@app/content-schema';
import { heG, normalizeArabic } from '@app/core';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useArabicAudio, useMicPermission, useMicRecording } from '@/features/audio';
import { useAppStore } from '@/data';
import { recordAttempt, useSpeechCheck, type SpeechCheck } from '@/features/speech';
import { AppText, Button, Icon, space, useTheme } from '@/ui';

import { AudioButton } from './AudioButton';

interface Props {
  /** Native speaker clip to imitate. */
  nativeAudio: ArText | string;
  disabled: boolean;
  /** "אמרתי נכון": the learner accepts their own attempt. */
  onSelfOk: () => void;
  /** Automatic speech check passed: the recognized transcript. */
  onStt: (transcript: string) => void;
  /** Arabic sentence(s) the learner should say (gender-resolved), for scoring and recognizer hints. */
  expected: string[];
  onCantSpeak?: () => void;
  /** Hide the native-speaker buttons (speak_respond: the clip is the answer, shown only with the hint). */
  hideNative?: boolean;
}

/**
 * With the device speech recognizer available (ADR 0004, `useSpeechCheck`) the mic runs the automatic check;
 * any error or timeout falls back silently, for that exercise, to the record & compare flow below.
 * Record & compare (ADR 0003 fallback flow, docs/screens/lesson-player.md §3 G):
 *  1. play the native speaker, 2. record with expo-audio, 3. play the recording back, 4. "אמרתי נכון" / "לנסות שוב".
 * When the microphone is denied or unavailable (web, no device, prefs.micOn off) only the self-check buttons
 * are shown, so the exercise is never blocked. The recording is temporary and never stored or sent anywhere.
 */
export function SpeakFlow({ nativeAudio, disabled, onSelfOk, onStt, expected, onCantSpeak, hideNative }: Props) {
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

  return (
    <View style={styles.wrap}>
      {!hideNative && (
        <View style={styles.audioRow}>
          <AudioButton size="lg" muted={!enabled} playing={playing} onPress={() => play(nativeAudio)} testID="native-audio" label="דובר ילידי, השמעה" />
          <AudioButton size="md" slow muted={!enabled} onPress={() => play(nativeAudio, { slow: true })} testID="native-audio-slow" />
        </View>
      )}

      {useStt ? (
        <SttPanel speech={speech} expected={expected} disabled={disabled} onSelfOk={onSelfOk} onStt={onStt} />
      ) : !speech.ready ? (
        <AppText variant="heSmall" color="textSecondary">
          בודקים מיקרופון…
        </AppText>
      ) : perm === 'granted' ? (
        <Recorder disabled={disabled} onSelfOk={onSelfOk} />
      ) : perm === 'checking' ? (
        <AppText variant="heSmall" color="textSecondary">
          בודקים מיקרופון…
        </AppText>
      ) : (
        <SelfCheckButtons disabled={disabled} onSelfOk={onSelfOk} onRetry={undefined} />
      )}

      {onCantSpeak && !disabled && (
        <Pressable testID="cant-speak" accessibilityRole="button" onPress={onCantSpeak} style={styles.ghost}>
          <AppText variant="heSmall" color="primary">
            {heG('לא {יכול|יכולה} לדבר עכשיו', gender)}
          </AppText>
        </Pressable>
      )}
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

/** Automatic check: listen, show what was heard with the missed words marked, accept or let the learner retry. */
function SttPanel({
  speech,
  expected,
  disabled,
  onSelfOk,
  onStt,
}: {
  speech: SpeechCheck;
  expected: string[];
  disabled: boolean;
  onSelfOk: () => void;
  onStt: (transcript: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { state, result, transcript } = speech;
  const listening = state === 'listening';
  const processing = state === 'processing';
  const passed = state === 'result' && result?.verdict === 'correct';
  const missed = state === 'result' && !passed;
  const [offer, setOffer] = useState(false);

  // Count the attempt once per result (session-level, survives remounts) and submit passes after a beat.
  useEffect(() => {
    if (state !== 'result' || !result) return;
    const ok = result.verdict === 'correct';
    if (recordAttempt(ok)) setOffer(true);
    if (!ok) return;
    const t = setTimeout(() => onStt(transcript), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, result]);

  const marked = state === 'result' && result ? markWords(expected, result.missedTokens) : [];

  return (
    <View style={styles.wrap}>
      {state !== 'result' && (
        <>
          <Pressable
            testID="mic"
            accessibilityRole="button"
            accessibilityLabel={listening ? 'מקשיב, לחצו לעצירה' : processing ? 'בודקים' : 'לחצו כדי לדבר'}
            accessibilityState={{ busy: listening || processing }}
            disabled={disabled || processing}
            onPress={() => (listening ? speech.stop() : speech.start(expected))}
            style={[styles.mic, { backgroundColor: listening ? c.error : c.primary, borderColor: listening ? c.errorDepth : c.primaryDepth, opacity: processing ? 0.6 : 1 }]}
          >
            <MicGlyph state={listening ? 'stop' : processing ? 'wait' : 'mic'} />
          </Pressable>
          <AppText variant="heSmall" color="textSecondary">
            {listening ? 'מקשיבים' : processing ? 'בודקים…' : 'לחצו, אמרו, לחצו שוב (בדיקה אוטומטית)'}
          </AppText>
        </>
      )}
      {state === 'result' && (
        <View style={styles.wrap} testID="speech-result">
          <AppText variant="heSmall" color="textSecondary">
            שמענו:
          </AppText>
          <AppText variant="heBody" testID="speech-transcript">
            {transcript}
          </AppText>
          <View style={styles.words}>
            {marked.map((w, i) => (
              <View key={i} style={styles.wordRow}>
                <Icon name={w.ok ? 'check' : 'close'} size={16} color={w.ok ? 'success' : 'error'} strokeWidth={3} />
                <Text style={[styles.word, { color: w.ok ? c.success : c.error, textDecorationLine: w.ok ? 'none' : 'underline' }]}>
                  {w.word}
                </Text>
              </View>
            ))}
          </View>
          {missed && (
            <AppText variant="heBody" testID="speech-miss">
              לא בדיוק, נסו שוב
            </AppText>
          )}
          {missed && (
            <SelfCheckButtons disabled={disabled} onSelfOk={onSelfOk} onRetry={speech.reset} />
          )}
        </View>
      )}
      {offer && (
        <View style={[styles.offer, { borderColor: c.border, backgroundColor: c.surface }]} testID="speech-offer">
          <AppText variant="heSmall">נראה שזיהוי הדיבור מתקשה. לעבור לבדיקה עצמית?</AppText>
          <View style={styles.selfRow}>
            <Button
              title="כן, עברו"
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
function MicGlyph({ state }: { state: 'mic' | 'stop' | 'wait' }) {
  if (state === 'stop') return <View style={[styles.stopSquare, { backgroundColor: '#FFFFFF' }]} />;
  if (state === 'wait') return <AppText variant="heH2" style={{ color: '#FFFFFF' }}>...</AppText>;
  return <Icon name="mic" size={32} color="#FFFFFF" />;
}

function Recorder({ disabled, onSelfOk }: { disabled: boolean; onSelfOk: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const rec = useMicRecording();
  const recording = rec.phase === 'recording';

  return (
    <View style={styles.wrap}>
      {rec.phase !== 'recorded' && (
        <>
          <Pressable
            testID="mic"
            accessibilityRole="button"
            accessibilityLabel={recording ? 'מקליט, לחצו לעצירה' : 'לחצו כדי להקליט'}
            accessibilityState={{ busy: recording }}
            disabled={disabled}
            onPress={() => void (recording ? rec.stop() : rec.start())}
            style={[styles.mic, { backgroundColor: recording ? c.error : c.primary, borderColor: recording ? c.errorDepth : c.primaryDepth }]}
          >
            <MicGlyph state={recording ? 'stop' : 'mic'} />
          </Pressable>
          <AppText variant="heSmall" color="textSecondary">
            {recording ? 'מקליט' : rec.failed ? 'ההקלטה לא הצליחה. נסו שוב.' : 'לחצו, אמרו, לחצו שוב'}
          </AppText>
        </>
      )}
      {rec.phase === 'recorded' && (
        <>
          <Button title="השמע הקלטה שלי" variant="secondary" size="sm" onPress={rec.playMine} testID="play-mine" />
          <SelfCheckButtons disabled={disabled} onSelfOk={onSelfOk} onRetry={rec.reset} />
        </>
      )}
    </View>
  );
}

function SelfCheckButtons({ disabled, onSelfOk, onRetry }: { disabled: boolean; onSelfOk: () => void; onRetry: (() => void) | undefined }) {
  // Local guard so a double tap cannot submit twice.
  const [done, setDone] = useState(false);
  return (
    <View style={styles.selfRow}>
      <Button
        title="אמרתי נכון"
        variant="success"
        disabled={disabled || done}
        testID="self-ok"
        onPress={() => {
          setDone(true);
          onSelfOk();
        }}
      />
      {onRetry && (
        <Button title="לנסות שוב" variant="secondary" disabled={disabled || done} testID="self-retry" onPress={onRetry} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: space.s4 },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: space.s5 },
  selfRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s4 },
  mic: { width: 80, height: 80, borderRadius: 40, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  wordRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stopSquare: { width: 22, height: 22, borderRadius: 4 },
  words: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.s3 },
  word: { fontSize: 20, fontWeight: '600' },
  offer: { borderWidth: 1, borderRadius: 16, padding: space.s4, gap: space.s3, alignItems: 'center', alignSelf: 'stretch' },
  ghost: { minHeight: 48, justifyContent: 'center', paddingHorizontal: space.s5 },
});
