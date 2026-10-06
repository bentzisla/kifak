import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { AppText, Button, Card, Icon, useTheme } from '@/ui';

import { copy } from './copy';
import { loadGoogleIdentityScript, renderGoogleButton } from './google.web';
import type { GoogleSignInButtonProps } from './googleTypes';
import { accountConfig } from './runtime';

/**
 * The web "Continue with Google": Google's own button from Google Identity Services (GIS), drawn into a container
 * (`type: 'standard'`, `theme: 'outline'`, `size: 'large'`, `text: 'continue_with'`, Hebrew). It signs in by REDIRECT
 * (see google.web.ts): the page navigates to Google and the browser comes back through the backend, so `onResult` is
 * never called here. When the GIS script cannot be loaded (offline, blocked) this shows its own message with a retry
 * button in place of Google's button.
 */
export function GoogleSignInButton({ testID = 'account-google-web' }: GoogleSignInButtonProps) {
  const { theme } = useTheme();
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFailed(false);
    loadGoogleIdentityScript()
      .then(() => {
        if (!live || !host.current) return;
        renderGoogleButton(host.current, accountConfig, host.current.clientWidth || 320);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  return (
    <View style={{ gap: theme.space.s3 }}>
      <div
        ref={host}
        data-testid={testID}
        style={{ display: failed ? 'none' : 'flex', justifyContent: 'center', minHeight: 44, width: '100%' }}
      />
      {failed ? (
        <Card variant="soft" accessibilityLiveRegion="polite" testID="account-gis-failed" style={{ gap: theme.space.s3 }}>
          <View style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
            <View style={{ paddingTop: 3 }}>
              <Icon name="info" size={20} color="textSecondary" />
            </View>
            <AppText variant="heBody" style={{ flex: 1 }}>
              {copy.error.gisLoad}
            </AppText>
          </View>
          <Button title={copy.error.retry} size="sm" variant="secondary" onPress={() => setAttempt((n) => n + 1)} testID="account-google-web-retry" />
        </Card>
      ) : null}
    </View>
  );
}
