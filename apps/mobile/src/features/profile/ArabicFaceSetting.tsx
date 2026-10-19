import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import {
  ARABIC_FACE_LABELS,
  ARABIC_FACES,
  ARABIC_SAMPLE_FAMILY,
  AppText,
  SegmentedControl,
  arabicFaceStore,
  currentArabicFace,
  useTheme,
  type ArabicFace,
} from '@/ui';

const SAMPLE = 'كَيْفِك يا سَميرة؟';

/**
 * The temporary Arabic font comparison (docs/plans/2026-10-ui-redesign.md §9, decision 2; open-items D8): both faces
 * side by side, and a switch that makes the whole app use one of them from the next start. Delete this component with
 * the losing font once Ben has chosen.
 */
export function ArabicFaceSetting() {
  const { theme } = useTheme();
  const active = currentArabicFace();
  const [chosen, setChosen] = useState<ArabicFace>(active);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setChosen(active);
  }, [active]);

  const choose = async (face: ArabicFace) => {
    setChosen(face);
    try {
      await arabicFaceStore.write(face);
      setFailed(false);
      // The web app can apply it at once; the phone loads fonts only at startup.
      if (Platform.OS === 'web' && face !== active) globalThis.location?.reload();
    } catch {
      setFailed(true);
    }
  };

  return (
    <View style={{ paddingVertical: 8, gap: 8 }} testID="settings-arabic-face">
      <AppText variant="heBody" accessibilityRole="header">
        גופן ערבי (השוואה)
      </AppText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {ARABIC_FACES.map((face) => (
          <View
            key={face}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 4,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.bgSunken,
            }}
          >
            <Text
              accessibilityLanguage="ar"
              style={{
                fontFamily: ARABIC_SAMPLE_FAMILY[face],
                fontSize: face === 'scheherazade' ? 30 : 26,
                lineHeight: face === 'scheherazade' ? 54 : 48,
                color: theme.colors.text,
                writingDirection: 'rtl',
              }}
            >
              {SAMPLE}
            </Text>
            <AppText variant="heCaption" color="textSecondary">
              {ARABIC_FACE_LABELS[face]}
            </AppText>
          </View>
        ))}
      </View>
      <SegmentedControl<ArabicFace>
        label="גופן ערבי"
        value={chosen}
        onChange={(f) => void choose(f)}
        options={ARABIC_FACES.map((f) => ({ value: f, label: ARABIC_FACE_LABELS[f], testID: `settings-arabic-face-${f}` }))}
      />
      {failed ? (
        <AppText variant="heSmall" color="error">
          לא הצלחנו לשמור את הבחירה.
        </AppText>
      ) : chosen !== active ? (
        <AppText variant="heSmall" color="textSecondary" testID="settings-arabic-face-restart">
          הגופן יתחלף בכל האפליקציה אחרי שתסגרו ותפתחו אותה מחדש.
        </AppText>
      ) : null}
    </View>
  );
}
