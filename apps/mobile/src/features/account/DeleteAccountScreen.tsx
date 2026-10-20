import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, View } from 'react-native';

import { Choice } from '@/features/onboarding/Choice';
import { Divider } from '@/features/profile/parts';
import { AppText, Button, Card, Icon, Screen, Star8, useTheme, type IconName } from '@/ui';

import { BackRow, InfoCard } from './AccountParts';
import { copy } from './copy';
import { ltr } from './format';
import { accountConfig, useAccountStore } from './runtime';
import { useOnline } from './useOnline';
import type { DeleteResult } from './store';

type Failure = Exclude<DeleteResult, 'ok'>;

const FAILURE_COPY: Record<Failure, string> = {
  network: copy.delete.errorNetwork,
  server: copy.delete.errorServer,
  unknown: copy.delete.errorUnknown,
  expired: copy.delete.errorExpired,
};

/** The address of the public deletion page of the backend (works without the app: Google Play requires it). It stays `/account/delete`: that is the Worker's page, not a route of the app. */
const deletionPageUrl = (): string => {
  const origin = accountConfig.baseUrl || (typeof location !== 'undefined' ? location.origin : '');
  return `${origin}/account/delete`;
};

function Row({ icon, text, color }: { icon: IconName; text: string; color: 'error' | 'success' }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
      <View style={{ paddingTop: 3 }}>
        <Icon name={icon} size={18} color={color} strokeWidth={3} />
      </View>
      <AppText variant="heBody" style={{ flex: 1 }}>
        {text}
      </AppText>
    </View>
  );
}

/**
 * /account/remove: what is deleted, then a second, explicit confirmation. Needs the network (the server must answer).
 * Not `/account/delete`: the Worker answers that path with its public deletion page (what Google Play links to), so on
 * web a reload of the app's own screen of that name would have shown the static page instead (security review F17).
 */
export function DeleteAccountScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const status = useAccountStore((s) => s.status);
  const user = useAccountStore((s) => s.user);
  const online = useOnline();
  const [removeLocal, setRemoveLocal] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [done, setDone] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/account'));
  const goLearn = () => router.replace('/learn');

  const confirmDelete = async () => {
    setBusy(true);
    setFailure(null);
    // The account is deleted on the server; this device keeps its progress as a guest unless the learner said otherwise
    // (`removeLocal`), and the data layer does either as part of the deletion.
    const result = await useAccountStore.getState().deleteAccount({ removeLocal });
    if (result === 'ok') {
      setDone(true);
      setBusy(false);
      setConfirming(false);
      return;
    }
    setBusy(false);
    setConfirming(false);
    setFailure(result);
  };

  if (done) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: theme.space.s6 }} testID="delete-done">
          <Star8 size={120}>
            <Icon name="check" size={56} color="onPrimarySoft" strokeWidth={3} />
          </Star8>
          <AppText variant="heH1" style={{ textAlign: 'center' }} accessibilityRole="header">
            {copy.delete.doneTitle}
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
            {copy.delete.doneBody}
          </AppText>
          <Button testID="delete-done-continue" title={copy.delete.doneCta} fullWidth onPress={goLearn} />
        </View>
      </Screen>
    );
  }

  // Not signed in (a direct link, or the session ended): there is nothing to delete from here.
  if (status !== 'signed-in' && !failure) {
    return (
      <Screen scroll>
        <View style={{ gap: theme.space.s5 }} testID="delete-not-signed-in">
          <BackRow onPress={back} />
          <AppText variant="heH1" accessibilityRole="header">
            {copy.delete.title}
          </AppText>
          <AppText variant="heBody">{copy.delete.notSignedIn}</AppText>
          <Button title={copy.google.cta} variant="secondary" fullWidth onPress={() => router.replace('/account')} />
        </View>
      </Screen>
    );
  }

  const email = user?.email ?? null;
  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s5 }} testID="delete-screen">
        <BackRow onPress={back} testID="delete-back" />
        <AppText variant="heH1" accessibilityRole="header">
          {copy.delete.title}
        </AppText>
        <AppText variant="heBody">{copy.delete.intro}</AppText>

        <Card variant="flat" style={{ gap: theme.space.s4 }}>
          <AppText variant="heH3">{copy.delete.deletedTitle}</AppText>
          <Row icon="close" color="error" text={copy.delete.itemProfile} />
          <Row icon="close" color="error" text={copy.delete.itemProgress} />
          <Row icon="close" color="error" text={copy.delete.itemSocial} />
          <Row icon="close" color="error" text={copy.delete.itemInvites} />
          <Divider />
          <AppText variant="heH3">{copy.delete.staysTitle}</AppText>
          <Row icon="check" color="success" text={copy.delete.staysBody} />
        </Card>

        <AppText variant="heH3">{copy.delete.deviceTitle}</AppText>
        <Choice testID="delete-keep" title={copy.delete.deviceKeep} selected={!removeLocal} onPress={() => setRemoveLocal(false)} />
        <Choice testID="delete-remove" title={copy.delete.deviceRemove} selected={removeLocal} onPress={() => setRemoveLocal(true)} />

        {failure ? (
          <InfoCard
            testID="delete-error"
            body={FAILURE_COPY[failure]}
            actionTitle={failure === 'expired' ? copy.google.cta : copy.error.retry}
            onAction={() => (failure === 'expired' ? router.replace('/account') : setConfirming(true))}
          />
        ) : null}

        <Button testID="delete-next" title={copy.delete.next} variant="secondary" size="lg" fullWidth onPress={() => setConfirming(true)} />
        <Button
          testID="delete-web"
          title={copy.delete.web}
          variant="ghost"
          size="sm"
          onPress={() => void Linking.openURL(deletionPageUrl())}
        />
      </View>

      <Modal visible={confirming} transparent animationType="fade" onRequestClose={busy ? undefined : () => setConfirming(false)}>
        <View style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: theme.space.s7 }}>
          <View style={{ backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s6, gap: theme.space.s4 }} accessibilityViewIsModal>
            <AppText variant="heH3" accessibilityRole="header" testID="delete-confirm-title">
              {copy.delete.confirmTitle}
            </AppText>
            <AppText variant="heBody" color="textSecondary">
              {email ? copy.delete.confirmBody(ltr(email)) : copy.delete.confirmBodyNoEmail}
            </AppText>
            {!online ? (
              <AppText variant="heSmall" color="textSecondary" testID="delete-offline">
                {copy.delete.offline}
              </AppText>
            ) : null}
            {/* The red button appears only here, in the last step; "keep the account" is the way out. */}
            <Button
              testID="delete-confirm"
              title={busy ? copy.delete.progress : copy.delete.confirmCta}
              variant="danger"
              fullWidth
              loading={busy}
              disabled={!online}
              onPress={() => void confirmDelete()}
            />
            <Button testID="delete-cancel" title={copy.delete.cancel} variant="ghost" fullWidth disabled={busy} onPress={() => setConfirming(false)} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
}
