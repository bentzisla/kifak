import { View } from 'react-native';

import { AppText, Card } from '@/ui';
import { ltr } from '@/features/account/format';
import { useLearningReport } from './useLearningReport';

/**
 * Weekly learning report card showing metrics for words strengthened,
 * core-word retention, production share, and accuracy band.
 */
export function LearningReportCard() {
  const report = useLearningReport();

  if (!report) {
    return null;
  }

  const hasData =
    report.strengthenedWeek > 0 ||
    report.coreRetention !== null ||
    report.productionShare !== null ||
    report.accuracyWeek !== null;

  return (
    <Card variant="raised" testID="learning-report" style={{ gap: 16 }}>
      <AppText variant="heH3">הדוח השבועי</AppText>

      {!hasData ? (
        <AppText variant="heSmall" color="textSecondary">
          עוד אין נתונים לשבוע הזה.
        </AppText>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {/* Row 1: Strengthened */}
          <View style={{ minWidth: '40%', gap: 4 }}>
            <AppText variant="heH2" testID="report-strengthened">
              {report.strengthenedWeek}
            </AppText>
            <AppText variant="heSmall" color="textSecondary">
              מילים שהתחזקו השבוע
            </AppText>
          </View>

          {/* Row 2: Core Retention (if not null) */}
          {report.coreRetention !== null && (
            <View style={{ minWidth: '40%', gap: 4 }}>
              <View>
                <AppText variant="heH2" testID="report-core">
                  {ltr(`${Math.round(report.coreRetention * 100)}%`)}
                </AppText>
              </View>
              <AppText variant="heSmall" color="textSecondary">
                זכירת מילות הליבה
              </AppText>
              {report.coreAtRisk > 0 && (
                <AppText variant="heSmall" color="warning" testID="report-core-at-risk">
                  {ltr(`${report.coreAtRisk}`)} בסיכון לשכחה
                </AppText>
              )}
            </View>
          )}

          {/* Row 3: Production Share (if not null) */}
          {report.productionShare !== null && (
            <View style={{ minWidth: '40%', gap: 4 }}>
              <AppText variant="heH2" testID="report-production">
                {ltr(`${Math.round(report.productionShare * 100)}%`)}
              </AppText>
              <AppText variant="heSmall" color="textSecondary">
                תרגילי הפקה השבוע
              </AppText>
            </View>
          )}

          {/* Row 4: Accuracy (if not null) */}
          {report.accuracyWeek !== null && (
            <View style={{ minWidth: '40%', gap: 4 }}>
              <AppText variant="heH2" testID="report-accuracy">
                {ltr(`${Math.round(report.accuracyWeek * 100)}%`)}
              </AppText>
              <AppText variant="heSmall" color="textSecondary">
                דיוק השבוע
              </AppText>
              {report.band && (
                <AppText variant="heSmall" color="textSecondary">
                  {report.band === 'below' && `מתחת לטווח המאתגר (${ltr('75–85%')})`}
                  {report.band === 'target' && `בטווח המאתגר (${ltr('75–85%')})`}
                  {report.band === 'above' && `מעל הטווח המאתגר (${ltr('75–85%')})`}
                </AppText>
              )}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}
