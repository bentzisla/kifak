import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppText, useTheme } from '@/ui';

import { copy } from './copy';
import { requestGoogleIdToken } from './google';
import { GoogleMark } from './GoogleMark';
import type { GoogleSignInButtonProps } from './googleTypes';
import { accountConfig } from './runtime';

export type { GoogleSignInButtonProps } from './googleTypes';

/**
 * "Continue with Google" (iOS and Android; the web version is GoogleSignInButton.web.tsx). It looks like the app's
 * secondary button (surface face, outline depth), which meets Google's branding guidelines in light and dark, with
 * Google's own mark at the start. It never throws: every outcome comes back through `onResult`.
 */
export function GoogleSignInButton({ onResult, loading = false, offline = false, testID = 'account-google' }: GoogleSignInButtonProps) {
  const { theme } = useTheme();
  const [asking, setAsking] = useState(false);
  const busy = loading || asking;

  const press = async () => {
    if (busy) return;
    if (offline) {
      onResult({ ok: false, reason: 'network' });
      return;
    }
    setAsking(true);
    try {
      onResult(await requestGoogleIdToken(accountConfig));
    } finally {
      setAsking(false);
    }
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={copy.google.cta}
      accessibilityState={{ busy }}
      disabled={busy}
      onPress={press}
      style={({ pressed }) => ({
        minHeight: 56,
        paddingVertical: theme.space.s2,
        borderRadius: 16,
        paddingHorizontal: theme.space.s5,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space.s4,
        backgroundColor: theme.colors.surface,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderBottomWidth: pressed ? 1 : 4,
        borderBottomColor: theme.colors.outline,
        transform: [{ translateY: pressed ? 3 : 0 }],
      })}
    >
      {busy ? (
        <View style={{ flexDirection: 'row', gap: theme.space.s2 }} importantForAccessibility="no-hide-descendants">
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.primary }} />
          ))}
        </View>
      ) : (
        <>
          <GoogleMark size={20} />
          <AppText variant="heButton" color="primary" maxFontSizeMultiplier={1.4}>
            {copy.google.cta}
          </AppText>
        </>
      )}
    </Pressable>
  );
}
