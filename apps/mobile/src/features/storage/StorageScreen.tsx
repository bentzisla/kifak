import { useAppStore, courseUnitIds, getUnit, contentDownloadsEnabled, course } from '@/data';
import { AppText, Button, Card, Icon, ProgressBar, Screen, useTheme } from '@/ui';
import { useRouter } from 'expo-router';
import { Platform, Pressable, View, Alert, ScrollView } from 'react-native';

import { Divider, SectionTitle } from '@/features/profile/parts';
import { formatBytes, getStatusLabel } from './labels';

export function StorageScreen() {
  const { theme } = useTheme();
  const router = useRouter();

  // Only render if downloads are enabled
  if (!contentDownloadsEnabled()) {
    return null;
  }

  const contentStatus = useAppStore((s) => s.contentStatus);
  const contentKeep = useAppStore((s) => s.contentKeep);
  const refreshContent = useAppStore((s) => s.refreshContent);
  const removeDownloadedUnit = useAppStore((s) => s.removeDownloadedUnit);
  const contentUpdating = useAppStore((s) => s.contentUpdating);

  // Calculate usage
  let totalBytes = 0;
  for (const status of Object.values(contentStatus)) {
    if ((status.state === 'downloaded' || status.state === 'bundled') && status.bytes) {
      totalBytes += status.bytes;
    }
  }

  const downloadedCount = Object.values(contentStatus).filter((s) => s.state === 'downloaded').length;
  const bundledCount = Object.values(contentStatus).filter((s) => s.state === 'bundled').length;

  const units = courseUnitIds();

  // Build a map of unit ID to its number in the course (replicate LearnScreen logic)
  const unitNumbers: Record<string, number> = {};
  let n = 0;
  for (const section of course.course.sections) {
    for (const unit of section.units) {
      unitNumbers[unit.id] = section.id === 0 ? 0 : ++n;
    }
  }

  return (
    <Screen scroll>
      <View style={{ gap: 16 }}>
        <Pressable
          onPress={() => router.back()}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, marginBottom: 8 }}
        >
          <Icon name="chevron" size={24} color="primary" />
          <AppText variant="heBody" color="primary">
            חזרה
          </AppText>
        </Pressable>

        <AppText variant="heH1">אחסון ואופליין</AppText>

        {/* Summary Card */}
        <Card variant="raised" style={{ gap: 12 }}>
          <AppText variant="heBodyStrong">
            בשימוש: {formatBytes(totalBytes)} מתוך ללא הגבלה
          </AppText>
          <AppText variant="heSmall" color="textSecondary">
            {units.length} יחידות במכשיר · {bundledCount} מובנות באפליקציה
          </AppText>
        </Card>

        {/* Auto Save Card */}
        <Card style={{ gap: 12 }}>
          <AppText variant="heBodyStrong">נשמר אוטומטית</AppText>
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="check" size={16} color="success" />
              <AppText variant="heSmall">יחידות שהתחלתם</AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="check" size={16} color="success" />
              <AppText variant="heSmall">היחידה הנוכחית</AppText>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="check" size={16} color="success" />
              <AppText variant="heSmall">השתיים הבאות</AppText>
            </View>
          </View>
          <AppText variant="heSmall" color="textSecondary">
            יורדות לבד כשיש Wi-Fi.
          </AppText>
        </Card>

        {/* Settings Card */}
        <Card style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 56, paddingVertical: 8 }}>
            <AppText variant="heBody">הורדה בנתונים סלולריים</AppText>
            <Button
              title="רענון"
              size="sm"
              variant="secondary"
              disabled={contentUpdating}
              onPress={() => void refreshContent({ force: true })}
            />
          </View>
        </Card>

        {/* Units Section */}
        <AppText variant="heH3">היחידות</AppText>

        {units.length === 0 ? (
          <AppText variant="heSmall" color="textSecondary">
            אין יחידות זמינות כרגע.
          </AppText>
        ) : (
          units.map((unitId) => {
            const unit = getUnit(unitId);
            const unitNumber = unitNumbers[unitId];
            const status = contentStatus[unitId];
            const keepReason = contentKeep[unitId];

            if (!unit) return null;

            return (
              <View key={unitId} style={{ gap: 8 }}>
                <Card style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <AppText variant="heCaption" color="textSecondary">
                        יחידה {unitNumber ?? ''}
                      </AppText>
                      <AppText variant="heBodyStrong">{unit.titleHe}</AppText>
                      {keepReason && (
                        <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                          <View
                            style={{
                              backgroundColor: theme.colors.primarySoft,
                              paddingHorizontal: 8,
                              paddingVertical: 2,
                              borderRadius: theme.radius.pill,
                            }}
                          >
                            <AppText variant="heCaption" color="primary">
                              {keepReason === 'current' ? 'היחידה הנוכחית' : keepReason === 'completed' ? 'התחלתם אותה' : 'מהשתיים הבאות'}
                            </AppText>
                          </View>
                        </View>
                      )}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        {status?.state === 'bundled' && (
                          <>
                            <Icon name="check" size={16} color="textSecondary" />
                            <AppText variant="heSmall" color="textSecondary">
                              {getStatusLabel(status)}
                            </AppText>
                          </>
                        )}
                        {status?.state === 'downloaded' && (
                          <>
                            <Icon name="checkCircle" size={16} color="success" />
                            <AppText variant="heSmall">
                              {getStatusLabel(status)}
                            </AppText>
                          </>
                        )}
                        {status?.state === 'downloading' && (
                          <>
                            <Icon name="download" size={16} color="primary" />
                            <AppText variant="heSmall">
                              {getStatusLabel(status)}
                            </AppText>
                          </>
                        )}
                        {status?.state === 'queued' && (
                          <>
                            <Icon name="clock" size={16} color="textSecondary" />
                            <AppText variant="heSmall" color="textSecondary">
                              {getStatusLabel(status)}
                            </AppText>
                          </>
                        )}
                        {status?.state === 'missing' && (
                          <>
                            <Icon name="cloudOff" size={16} color="textSecondary" />
                            <AppText variant="heSmall" color="textSecondary">
                              {getStatusLabel(status)}
                            </AppText>
                          </>
                        )}
                        {status?.state === 'failed' && (
                          <>
                            <Icon name="info" size={16} color="error" />
                            <AppText variant="heSmall" color="error">
                              {getStatusLabel(status)}
                            </AppText>
                          </>
                        )}
                      </View>
                    </View>

                    {status?.state === 'downloaded' && (
                      <Pressable
                        onPress={() => {
                          void removeDownloadedUnit(unitId);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="מחיקה"
                      >
                        <Icon name="trash" size={24} color="textSecondary" />
                      </Pressable>
                    )}
                    {status?.state === 'missing' && (
                      <Button
                        title="הורדה"
                        size="sm"
                        variant="secondary"
                        onPress={() => void refreshContent({ unitIds: [unitId] })}
                      />
                    )}
                    {status?.state === 'failed' && (
                      <Button
                        title="נסו שוב"
                        size="sm"
                        variant="secondary"
                        onPress={() => void refreshContent({ unitIds: [unitId] })}
                      />
                    )}
                  </View>

                  {status?.state === 'downloading' && (
                    <ProgressBar ratio={0.5} variant="thin" />
                  )}
                </Card>
              </View>
            );
          })
        )}

        {/* Delete All Button */}
        <Button
          title="מחיקת כל מה שהורד"
          size="sm"
          variant="secondary"
          disabled={downloadedCount === 0}
          onPress={() => {
            // Handle delete all
          }}
        />
      </View>
    </Screen>
  );
}
