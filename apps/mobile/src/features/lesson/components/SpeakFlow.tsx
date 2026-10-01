import type { ArText } from '@app/content-schema';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useArabicAudio, useMicPermission, useMicRecording } from '@/features/audio';
import { useAppStore } from '@/data';
import { AppText, Button, space, useTheme } from '@/ui';

import { AudioButton } from './AudioButton';

interface Props {
  /** Native speaker clip to imitate. */
  nativeAudio: ArText | string;
  disabled: boolean;
  /** "אמרתי נכון": the learner accepts their own attempt. */
  onSelfOk: () => void;
  onCantSpeak?: () => void;
}

/**
 * Record & compare (STT comes later; ADR 0003 fallback flow, docs/screens/lesson-player.md §3 G):
 *  1. play the native speaker, 2. record with expo-audio, 3. play the recording back, 4. "אמרתי נכון" / "לנסות שוב".
 * When the microphone is denied or unavailable (web, no device, prefs.micOn off) only the self-check buttons
 * are shown, so the exercise is never blocked. The recording is temporary and never stored or sent anywhere.
 */
export function SpeakFlow({ nativeAudio, disabled, onSelfOk, onCantSpeak }: Props) {
  const micOn = useAppStore((s) => s.prefs.micOn);
  const perm = useMicPermission(micOn);
  const { play, playing, enabled } = useArabicAudio();

  return (
    <View style={styles.wrap}>
      <View style={styles.audioRow}>
        <AudioButton size="lg" muted={!enabled} playing={playing} onPress={() => play(nativeAudio)} testID="native-audio" label="דובר ילידי, השמעה" />
        <AudioButton size="md" slow muted={!enabled} onPress={() => play(nativeAudio, { slow: true })} testID="native-audio-slow" />
      </View>

      {perm === 'granted' ? (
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
            לא יכול/ה לדבר עכשיו
          </AppText>
        </Pressable>
      )}
    </View>
  );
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
            <Text style={styles.micIcon}>{recording ? '⏹' : '🎤'}</Text>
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
  micIcon: { fontSize: 32 },
  ghost: { minHeight: 48, justifyContent: 'center', paddingHorizontal: space.s5 },
});
