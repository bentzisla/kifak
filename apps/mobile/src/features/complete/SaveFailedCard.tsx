import { useState } from 'react';
import { View } from 'react-native';

import { useLastResult } from '@/features/lesson/result';
import { AppText, Button, Card, Icon, useTheme } from '@/ui';

/**
 * The lesson result could not be saved (audit PLY-10): say so above the recap, instead of a "כל הכבוד" that counts for
 * nothing, and offer to save it again (the summary is still in memory). Gone once a retry succeeds.
 */
export function SaveFailedCard() {
  const { theme } = useTheme();
  const last = useLastResult((s) => s.last);
  const [busy, setBusy] = useState(false);
  const [failedAgain, setFailedAgain] = useState(false);
  if (!last?.retrySave) return null;
  const retry = async () => {
    setBusy(true);
    try {
      const outcome = await last.retrySave!();
      useLastResult.getState().set({ ...last, outcome, retrySave: undefined });
    } catch (e) {
      console.warn('[complete] saving the result failed again', e);
      setFailedAgain(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card variant="flat" style={{ gap: theme.space.s3, marginBottom: theme.space.s4 }} testID="complete-save-failed">
      <View style={{ flexDirection: 'row', gap: theme.space.s2, alignItems: 'flex-start' }}>
        <Icon name="info" size={20} color="textSecondary" />
        <AppText variant="heBody" style={{ flex: 1 }} accessibilityLiveRegion="polite">
          {failedAgain ? 'עדיין לא הצלחנו לשמור את השיעור. אפשר לנסות שוב בעוד רגע.' : 'לא הצלחנו לשמור את השיעור הזה, ולכן הוא עוד לא נספר.'}
        </AppText>
      </View>
      <View style={{ alignItems: 'flex-start' }}>
        <Button testID="complete-save-retry" title="לנסות שוב" variant="secondary" size="sm" loading={busy} onPress={() => void retry()} />
      </View>
    </Card>
  );
}
