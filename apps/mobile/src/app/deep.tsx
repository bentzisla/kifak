import { useLocalSearchParams } from 'expo-router';

import { DeepLesson } from '@/features/deep/DeepLesson';
import { DEEP_LENGTHS, type DeepLength } from '@/features/deep/plan';

/** `/deep?minutes=20|40|60`: the deep lesson (ADR 0026), opened from its Today card with that length chosen. */
export default function DeepRoute() {
  const { minutes } = useLocalSearchParams<{ minutes?: string }>();
  const m = Number(minutes);
  const initial = (DEEP_LENGTHS as readonly number[]).includes(m) ? (m as DeepLength) : undefined;
  return <DeepLesson initialMinutes={initial} />;
}
