import { validateHandle } from '@app/sync-protocol';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { AppText, Button, Icon, useTheme } from '@/ui';

import { ltr } from '../account/format';
import { copy } from './copy';
import type { FailureKind } from './errors';
import { Overlay } from './parts';
import { useFriendsStore } from './runtime';
import { showToast } from './toast';

const serverMessage = (reason: FailureKind): string => {
  switch (reason) {
    case 'handle_taken':
      return copy.handle.taken;
    case 'handle_invalid':
      return copy.handle.invalid;
    case 'offline':
      return copy.handle.network;
    case 'rate':
      return copy.tooMany;
    default:
      return copy.actionError;
  }
};

/**
 * Choosing (or changing) the handle (docs/screens/add-friend.md §3.4): live local checks with the protocol's own
 * `validateHandle`, a preview of how it will look, the server's answers (taken, not allowed, offline) under the field.
 * Opens before following when the account has no handle; `onSaved` then lets that action go on.
 */
export function HandleSheet({
  visible,
  onClose,
  onSaved,
  initial = '',
}: {
  visible: boolean;
  onClose: () => void;
  onSaved: (handle: string) => void;
  initial?: string;
}) {
  const { theme } = useTheme();
  const [text, setText] = useState(initial);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setText(initial);
    setServerError(null);
    setSaving(false);
  }, [visible, initial]);

  const checked = validateHandle(text);
  const localError = text.trim() === '' || checked.ok ? null : copy.handle[checked.reason];
  const error = localError ?? serverError;

  const save = async () => {
    if (!checked.ok || saving) return;
    setSaving(true);
    setServerError(null);
    const res = await useFriendsStore.getState().saveHandle(text);
    setSaving(false);
    if (!res.ok) {
      setServerError(serverMessage(res.reason));
      return;
    }
    showToast(copy.handle.saved, 'success');
    onSaved(res.value);
  };

  return (
    <Overlay visible={visible} placement="bottom" onClose={onClose} dismissable={!saving} scroll testID="handle-sheet">
      <AppText variant="heH2" accessibilityRole="header">
        {copy.handle.title}
      </AppText>
      <TextInput
        testID="handle-input"
        value={text}
        onChangeText={(v) => {
          setText(v);
          setServerError(null);
        }}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        maxLength={32}
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        accessibilityLabel={copy.handle.inputA11y}
        accessibilityHint={copy.handle.rules}
        placeholder="dana_k"
        placeholderTextColor={theme.colors.textTertiary}
        style={{
          minHeight: 56,
          borderRadius: theme.radius.lg,
          borderWidth: 2,
          borderColor: error ? theme.colors.error : theme.colors.border,
          backgroundColor: theme.colors.surface,
          paddingHorizontal: theme.space.s5,
          fontFamily: theme.type.heBody.fontFamily,
          fontSize: theme.type.heBody.fontSize,
          color: theme.colors.text,
          textAlign: 'auto',
          writingDirection: 'auto',
        }}
      />
      {checked.ok ? (
        <AppText variant="heSmall" color="textSecondary" testID="handle-preview">
          {copy.handle.preview(ltr(`@${checked.handle}`))}
        </AppText>
      ) : null}
      <AppText variant="heCaption" color="textSecondary">
        {copy.handle.rules}
      </AppText>
      {error ? (
        <View style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }} accessibilityLiveRegion="assertive" testID="handle-error">
          <View style={{ paddingTop: 2 }}>
            <Icon name="info" size={16} color="error" />
          </View>
          <AppText variant="heCaption" color="error" style={{ flex: 1 }}>
            {error}
          </AppText>
        </View>
      ) : null}
      <AppText variant="heCaption" color="textSecondary">
        {copy.handle.visible}
      </AppText>
      <Button testID="handle-save" title={copy.handle.save} fullWidth disabled={!checked.ok} loading={saving} onPress={() => void save()} />
      <Button testID="handle-cancel" title={copy.handle.cancel} variant="ghost" fullWidth disabled={saving} onPress={onClose} />
    </Overlay>
  );
}
