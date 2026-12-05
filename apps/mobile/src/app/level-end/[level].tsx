import { LINE_CEFR_LEVELS } from '@app/core';
import { Redirect, useLocalSearchParams } from 'expo-router';

import { LevelEndScreen } from '@/features/levelEnd/LevelEndScreen';

/** `/level-end/<A1|A2|B1|B2>`: the end of a level (ADR 0036 §7), shown once after the session that closed it. */
export default function LevelEndRoute() {
  const { level } = useLocalSearchParams<{ level: string }>();
  const found = LINE_CEFR_LEVELS.find((l) => l === level);
  if (!found) return <Redirect href="/learn" />;
  return <LevelEndScreen level={found} />;
}
