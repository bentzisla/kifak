import { SubScreen } from '@/features/profile/SubScreen';
import { VoiceCard } from '@/features/profile/VoiceCard';

/** `/voice`: the learner's recordings by unit beside the original ("הקול שלי", ADR 0016 §4), opened from Me. */
export default function VoiceRoute() {
  return (
    <SubScreen title="הקול שלי" testID="voice-screen">
      <VoiceCard />
    </SubScreen>
  );
}
