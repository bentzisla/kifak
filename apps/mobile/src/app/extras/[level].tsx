import { LINE_LEVELS } from '@app/core';
import { useLocalSearchParams } from 'expo-router';

import { NotFound } from '@/features/errors/NotFound';
import { ExtrasScreen } from '@/features/extras/ExtrasScreen';

/** `/extras/<level>`: a level's extension words (ADR 0036 §5), opened from the spur on the path or from the level end. */
export default function ExtrasRoute() {
  const { level } = useLocalSearchParams<{ level: string }>();
  const found = LINE_LEVELS.find((l) => l === level);
  if (!found) return <NotFound title="הרמה לא נמצאה" testID="extras-not-found" />;
  return <ExtrasScreen level={found} />;
}
