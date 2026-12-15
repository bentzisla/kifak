import { MAX_NUDGE_TEXT } from '@app/sync-protocol';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { useAppStore } from '@/data';
import { lightHaptic } from '@/features/lesson/haptics';
import { textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius,  AppText, Button, FocusPressable, fonts, mk, useTheme } from '@/ui';

import { nudgeCopy, nudgeFailureText, nudgeOptions, type FixedNudge } from './nudgeCopy';
import { Overlay } from './parts';
import { useFriendsStore } from './runtime';
import { showToast } from './toast';

/**
 * Sending a nudge (ADR 0010 §2), the mockup's `.ccard` with `.ffree` and `.nlist`: the six fixed messages as thin outlined
 * rows (the first is preselected, its edge drawn in ink) and "שליחה". While
 * the free-text option is unlocked on this device a one-line field sits above the list; typing in it deselects the list and
 * sends `custom`. The sheet itself has no hidden gesture. The list shows the messages in the SENDER's gender: the recipient's
 * own device renders the form that agrees with them.
 */
export function NudgeSheet({ visible, userId, name, onClose }: { visible: boolean; userId: string; name: string; onClose: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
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
      <AppText accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(18), lineHeight: mkLine(26), color: c.text, textAlign: textAlignStart }}>
        {nudgeCopy.sheetTitle(name)}
      </AppText>
      {customUnlocked ? (
        <View style={{ borderRadius: mkRadius(16), borderWidth: 2, borderColor: usingCustom ? c.text : c.border, paddingHorizontal: mk(12), paddingVertical: mk(8), gap: 2 }}>
          <AppText style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(10.5), lineHeight: mkLine(14), color: c.textTertiary, textAlign: textAlignStart }}>{nudgeCopy.customLabel}</AppText>
          <TextInput
            testID="nudge-custom"
            value={custom}
            onChangeText={(v) => setCustom(v.replace(/[\r\n]+/g, ' ').slice(0, MAX_NUDGE_TEXT))}
            maxLength={MAX_NUDGE_TEXT}
            returnKeyType="done"
            autoCorrect={false}
            accessibilityLabel={nudgeCopy.customA11y}
            placeholder={nudgeCopy.customPlaceholder}
            placeholderTextColor={c.textTertiary}
            style={{
              minHeight: mk(24),
              padding: 0,
              fontFamily: fonts.fontUi[400],
              fontSize: mkFont(13.5),
              color: c.text,
              textAlign: 'auto',
              writingDirection: 'auto',
            }}
          />
        </View>
      ) : null}
      <View style={{ gap: mk(6) }} accessibilityRole="radiogroup">
        {nudgeOptions(gender).map((option) => {
          const on = !usingCustom && selected === option.id;
          return (
            <FocusPressable
              key={option.id}
              ringRadius={mkRadius(14)}
              testID={`nudge-option-${option.id}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: on, checked: on }}
              {...({ 'aria-checked': on } as object)}
              onPress={() => {
                setSelected(option.id);
                setCustom('');
                lightHaptic();
              }}
              style={({ pressed }) => ({
                borderRadius: mkRadius(14),
                borderWidth: on ? 2 : 1,
                borderColor: on ? c.text : c.border,
                paddingHorizontal: on ? mk(12) - 1 : mk(12),
                paddingVertical: on ? mk(8) - 1 : mk(8),
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <AppText style={{ fontFamily: fonts.fontUi[on ? 600 : 400], fontSize: mkFont(13), lineHeight: mkLine(19), color: on ? c.text : c.textSecondary, textAlign: textAlignStart }}>{option.text}</AppText>
            </FocusPressable>
          );
        })}
      </View>
      <Button testID="nudge-send" title={nudgeCopy.send} fullWidth loading={busy} onPress={() => void send()} />
    </Overlay>
  );
}
