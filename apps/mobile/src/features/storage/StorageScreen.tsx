import { heG } from '@app/core';
import { Redirect, useRouter } from 'expo-router';
import { Alert, Pressable, View } from 'react-native';

import { contentDownloadsEnabled, course, useAppStore } from '@/data';
import { getConnection } from '@/data/packs/network';
import type { UnitContentStatus } from '@/data/store/contentStatus';
import { AppText, Button, Card, Icon, Screen, useTheme, type IconName } from '@/ui';

import { ltr } from '@/features/account/format';
import { Divider, SectionTitle, SwitchRow } from '@/features/profile/parts';
import { formatBytes, getQueuedReasonLabel, getStatusLabel, moreUnitsLine, SOON_LABEL, storageRowMode } from './labels';

const KEEP_LABEL = { completed: 'התחלת אותה', current: 'היחידה הנוכחית', next: 'מהשתיים הבאות' } as const;

/** Bytes this device holds for a unit beyond the app itself: a downloaded pack, or a newer copy of a bundled unit. */
const downloadedBytes = (s: UnitContentStatus | undefined): number =>
  s && (s.state === 'downloaded' || s.state === 'bundled') ? (s.bytes ?? 0) : 0;

const STATUS_ICON: Record<UnitContentStatus['state'], { name: IconName; color: 'textSecondary' | 'success' | 'primary' | 'error' }> = {
  bundled: { name: 'check', color: 'textSecondary' },
  downloaded: { name: 'checkCircle', color: 'success' },
  downloading: { name: 'download', color: 'primary' },
  queued: { name: 'clock', color: 'textSecondary' },
  missing: { name: 'cloudOff', color: 'textSecondary' },
  failed: { name: 'info', color: 'error' },
};

/**
 * Settings → Storage & offline (docs/screens/offline-storage.md): what is kept on the device, the mobile-data switch,
 * and download / delete per unit. Only reachable when downloads are enabled (a backend is configured, native).
 */
export function StorageScreen() {
  const { theme } = useTheme();
  const router = useRouter();
  const contentStatus = useAppStore((s) => s.contentStatus);
  const contentKeep = useAppStore((s) => s.contentKeep);
  const downloadOnCellular = useAppStore((s) => s.downloadOnCellular);
  const setDownloadOnCellular = useAppStore((s) => s.setDownloadOnCellular);
  const refreshContent = useAppStore((s) => s.refreshContent);
  const removeDownloadedUnit = useAppStore((s) => s.removeDownloadedUnit);
  const gender = useAppStore((s) => s.prefs.addressGender);

  // Downloads off (the web, no backend): an old link lands back on Settings instead of a blank page (UX audit 2026-11-21).
  if (!contentDownloadsEnabled()) return <Redirect href="/settings" />;

  const statuses = Object.entries(contentStatus);
  const usedBytes = statuses.reduce((sum, [, s]) => sum + downloadedBytes(s), 0);
  const onDevice = statuses.filter(([, s]) => s.state === 'bundled' || s.state === 'downloaded').length;
  const bundledCount = statuses.filter(([, s]) => s.state === 'bundled').length;
  const deletable = statuses.filter(([, s]) => downloadedBytes(s) > 0).map(([id]) => id);

  // A download that ends with the unit still not on the device, not waiting and not failed (the server has no pack for
  // it) says so, instead of the button seeming to do nothing.
  const run = async (unitId: string, opts: { force?: boolean } = {}) => {
    await refreshContent({ unitIds: [unitId], ...opts });
    const after = useAppStore.getState().contentStatus[unitId];
    if (after?.state === 'missing') {
      Alert.alert('אי אפשר להוריד כרגע', after.reason === 'unpublished' ? 'היחידה הזאת עוד לא זמינה להורדה.' : heG('ההורדה לא התחילה. {נסה|נסי} שוב בעוד רגע.', gender));
    }
  };

  const download = async (unitId: string, bytes: number | undefined) => {
    if (!downloadOnCellular && (await getConnection()) === 'metered') {
      Alert.alert('להוריד בנתונים סלולריים?', bytes ? `ההורדה היא כ-${ltr(formatBytes(bytes))}. אפשר להמתין ל-Wi-Fi.` : 'אפשר להמתין ל-Wi-Fi.', [
        { text: 'להמתין ל-Wi-Fi', style: 'cancel', onPress: () => void refreshContent({ unitIds: [unitId] }) },
        { text: 'הורדה עכשיו', onPress: () => void run(unitId, { force: true }) },
      ]);
      return;
    }
    void run(unitId);
  };

  const deleteAll = () => {
    Alert.alert(
      'למחוק את כל ההורדות?',
      `יימחקו ${deletable.length} יחידות (${ltr(formatBytes(usedBytes))}). היחידות המובנות באפליקציה נשארות. אפשר להוריד שוב בכל רגע, וחזרות על יחידות שנמחקו יצטרכו חיבור עד שיורדו שוב.`,
      [
        { text: 'ביטול', style: 'cancel' },
        { text: 'מחיקה', style: 'destructive', onPress: () => void Promise.all(deletable.map((id) => removeDownloadedUnit(id))) },
      ],
    );
  };

  // Units in course order, grouped by section. A unit with no content at all (a course placeholder: no `dir`) is not
  // listed, only counted below; one whose pack the server does not have yet is listed disabled with "בקרוב".
  let unitNumber = 0;
  let placeholders = 0;
  const sections = course.course.sections.map((section) => ({
    section,
    units: section.units
      .map((u) => ({ ...u, number: section.id === 0 ? undefined : ++unitNumber, status: contentStatus[u.id] }))
      .map((u) => ({ ...u, mode: storageRowMode(u, u.status) }))
      .filter((u) => {
        if (u.mode === 'hidden' && u.status) placeholders += 1;
        return u.mode !== 'hidden';
      }),
  }));

  return (
    <Screen scroll>
      <View style={{ gap: theme.space.s4, paddingBottom: theme.space.s8 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="אחורה"
          testID="storage-back"
          style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2, minHeight: 44 }}
        >
          <View style={{ transform: [{ rotate: '-90deg' }] }}>
            <Icon name="chevronDown" size={22} color="primary" />
          </View>
          <AppText variant="heBodyStrong" color="primary">אחורה</AppText>
        </Pressable>
        <AppText variant="heH1">אחסון ואופליין</AppText>

        <Card variant="raised" style={{ gap: theme.space.s2 }}>
          <AppText variant="heBodyStrong">{`בשימוש: ${ltr(formatBytes(usedBytes))}`}</AppText>
          <AppText variant="heSmall" color="textSecondary">{`${onDevice} יחידות במכשיר · ${bundledCount} מובנות באפליקציה`}</AppText>
        </Card>

        <Card style={{ gap: theme.space.s2 }}>
          <AppText variant="heBodyStrong">נשמר אוטומטית</AppText>
          {['יחידות שהתחלת. החזרות צריכות את התרגילים שלהן.', 'היחידה הנוכחית', 'השתיים הבאות'].map((line) => (
            <View key={line} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
              <Icon name="check" size={16} color="success" />
              <AppText variant="heSmall" style={{ flex: 1 }}>{line}</AppText>
            </View>
          ))}
          <AppText variant="heSmall" color="textSecondary">יורדות לבד כשיש Wi-Fi.</AppText>
        </Card>

        <Card>
          <SwitchRow
            title="הורדה בנתונים סלולריים"
            note={downloadOnCellular ? undefined : 'כבוי: ההורדות האוטומטיות מחכות ל-Wi-Fi.'}
            value={downloadOnCellular}
            onChange={(on) => void setDownloadOnCellular(on)}
            testID="storage-cellular"
          />
        </Card>

        <AppText variant="heH3" accessibilityRole="header">היחידות</AppText>
        {sections.map(({ section, units }) =>
          units.length === 0 ? null : (
            <View key={section.id} style={{ gap: theme.space.s2 }}>
              <SectionTitle>{section.id === 0 ? `פתיחה · ${section.titleHe}` : `חלק ${section.id} · ${section.titleHe}`}</SectionTitle>
              {units.map((unit) => {
                const status = unit.status!;
                const keep = contentKeep[unit.id];
                const icon = STATUS_ICON[status.state];
                const soon = unit.mode === 'soon';
                return (
                  <Card key={unit.id} testID={`storage-unit-${unit.id}`} style={{ gap: theme.space.s2, opacity: soon ? 0.55 : 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
                          {unit.number !== undefined ? (
                            <AppText variant="heCaption" color="textSecondary">{`יחידה ${unit.number}`}</AppText>
                          ) : null}
                          {keep ? (
                            <View style={{ backgroundColor: theme.colors.primarySoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: theme.radius.pill }}>
                              <AppText variant="heCaption" color="primary">{KEEP_LABEL[keep]}</AppText>
                            </View>
                          ) : null}
                        </View>
                        <AppText variant="heBodyStrong">{unit.titleHe}</AppText>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
                          <Icon name={icon.name} size={16} color={icon.color} />
                          <AppText variant="heSmall" color={status.state === 'failed' ? 'error' : status.state === 'downloaded' ? 'text' : 'textSecondary'}>
                            {soon
                              ? 'עוד לא זמינה להורדה'
                              : status.state === 'queued'
                                ? `${getStatusLabel(status)} · ${getQueuedReasonLabel(status.reason)}`
                                : getStatusLabel(status)}
                          </AppText>
                        </View>
                      </View>
                      {status.state === 'downloaded' ? (
                        <Pressable
                          onPress={() => void removeDownloadedUnit(unit.id)}
                          accessibilityRole="button"
                          accessibilityLabel={`מחיקה: ${unit.titleHe}`}
                          testID={`storage-delete-${unit.id}`}
                          style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Icon name="trash" size={22} color="textSecondary" />
                        </Pressable>
                      ) : soon ? (
                        <Button title={SOON_LABEL} size="sm" variant="secondary" disabled testID={`storage-soon-${unit.id}`} onPress={() => undefined} />
                      ) : status.state === 'missing' || status.state === 'failed' ? (
                        <Button
                          title={status.state === 'failed' ? '{נסה|נסי} שוב' : 'הורדה'}
                          size="sm"
                          variant="secondary"
                          testID={`storage-download-${unit.id}`}
                          onPress={() => void download(unit.id, status.bytes)}
                        />
                      ) : status.state === 'queued' ? (
                        <Button title="ביטול" size="sm" variant="ghost" onPress={() => void removeDownloadedUnit(unit.id)} />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
            </View>
          ),
        )}

        {placeholders > 0 ? (
          <AppText variant="heSmall" color="textSecondary" testID="storage-more-units">
            {moreUnitsLine(placeholders)}
          </AppText>
        ) : null}

        <Divider />
        <Button
          title={deletable.length === 0 ? 'אין מה למחוק' : 'מחיקת כל מה שהורד'}
          variant="secondary"
          disabled={deletable.length === 0}
          testID="storage-delete-all"
          onPress={deleteAll}
        />
      </View>
    </Screen>
  );
}
