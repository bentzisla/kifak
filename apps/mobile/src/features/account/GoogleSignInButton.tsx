import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { mkFont, mkRadius,  AppText, fonts, mk, useTheme } from '@/ui';

import { copy } from './copy';
import { requestGoogleIdToken } from './google';
import { GoogleMark } from './GoogleMark';
import type { GoogleSignInButtonProps } from './googleTypes';
import { accountConfig } from './runtime';

export type { GoogleSignInButtonProps } from './googleTypes';

/**
 * "Continue with Google" (iOS and Android; the web version is GoogleSignInButton.web.tsx). It is the mockup's
 * white pill (surface face, a thin line), which meets Google's branding guidelines in light and dark, with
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
        // The mockup's `.btn` on white with a 1.5 pt line: a full pill, ink text.
        minHeight: mk(46),
        borderRadius: mkRadius(23),
        paddingHorizontal: theme.space.s5,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.space.s3,
        backgroundColor: theme.colors.surface,
        borderWidth: 1.5,
        borderColor: theme.colors.border,
        opacity: pressed ? 0.85 : 1,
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
          <AppText variant="heButton" maxFontSizeMultiplier={1.4} style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(15), color: theme.colors.text }}>
            {copy.google.cta}
          </AppText>
        </>
      )}
    </Pressable>
  );
}
