import { MAX_NUDGE_TEXT } from '@app/sync-protocol';
import { useEffect, useState } from 'react';
import { TextInput } from 'react-native';

import { useAppStore } from '@/data';
import { Choice } from '@/features/onboarding/Choice';
import { lightHaptic } from '@/features/lesson/haptics';
import { AppText, Button, useTheme } from '@/ui';

import { nudgeCopy, nudgeFailureText, nudgeOptions, type FixedNudge } from './nudgeCopy';
import { Overlay } from './parts';
import { useFriendsStore } from './runtime';
import { showToast } from './toast';

/**
 * Sending a nudge (ADR 0010 §2): the six fixed messages as a single-choice list (the first is preselected) and "שלח". While
 * the free-text option is unlocked on this device a one-line field sits above the list; typing in it deselects the list and
 * sends `custom`. The sheet itself has no hidden gesture. The list shows the messages in the SENDER's gender: the recipient's
 * own device renders the form that agrees with them.
 */
export function NudgeSheet({ visible, userId, name, onClose }: { visible: boolean; userId: string; name: string; onClose: () => void }) {
  const { theme } = useTheme();
  const gender = useAppStore((s) => s.prefs.addressGender);
  const customUnlocked = useAppStore((s) => s.nudgePrefs.customNudgeUnlocked);
  const [selected, setSelected] = useState<FixedNudge>('wake_up');
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSelected('wake_up');
    setCustom('');
    setBusy(false);
  }, [visible]);

  const customText = customUnlocked ? custom.trim() : '';
  const usingCustom = customText !== '';

  const send = async () => {
    if (busy) return;
    setBusy(true);
    const res = await useFriendsStore.getState().nudge(userId, usingCustom ? 'custom' : selected, usingCustom ? customText : undefined);
    setBusy(false);
    onClose();
    if (res.ok) {
      lightHaptic();
      showToast(nudgeCopy.sent(name), 'success');
    } else {
      showToast(nudgeFailureText(res.reason, name), 'error');
    }
  };

  return (
    <Overlay visible={visible} placement="bottom" onClose={onClose} dismissable={!busy} scroll testID="nudge-sheet">
      <AppText variant="heH2" accessibilityRole="header">
        {nudgeCopy.sheetTitle(name)}
      </AppText>
      {customUnlocked ? (
        <TextInput
          testID="nudge-custom"
          value={custom}
          onChangeText={(v) => setCustom(v.replace(/[\r\n]+/g, ' ').slice(0, MAX_NUDGE_TEXT))}
          maxLength={MAX_NUDGE_TEXT}
          returnKeyType="done"
          autoCorrect={false}
          accessibilityLabel={nudgeCopy.customA11y}
          placeholder={nudgeCopy.customPlaceholder}
          placeholderTextColor={theme.colors.textTertiary}
          style={{
            minHeight: 56,
            borderRadius: theme.radius.lg,
            borderWidth: 2,
            borderColor: usingCustom ? theme.colors.primary : theme.colors.border,
            backgroundColor: theme.colors.surface,
            paddingHorizontal: theme.space.s5,
            fontFamily: theme.type.heBody.fontFamily,
            fontSize: theme.type.heBody.fontSize,
            color: theme.colors.text,
            textAlign: 'auto',
            writingDirection: 'auto',
          }}
        />
      ) : null}
      {nudgeOptions(gender).map((option) => (
        <Choice
          key={option.id}
          testID={`nudge-option-${option.id}`}
          title={option.text}
          selected={!usingCustom && selected === option.id}
          onPress={() => {
            setSelected(option.id);
            setCustom('');
            lightHaptic();
          }}
        />
      ))}
      <Button testID="nudge-send" title={nudgeCopy.send} fullWidth loading={busy} onPress={() => void send()} />
    </Overlay>
  );
}
