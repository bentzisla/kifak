import { LevelCard } from '@/features/learn/LevelCard';
import { SubScreen } from '@/features/profile/SubScreen';

/** `/level`: the level map ("הרמה שלי"), opened from the level line on Me. */
export default function LevelRoute() {
  return (
    <SubScreen title="הרמה שלי" testID="level-screen">
      <LevelCard testID="profile-level-map" ladder />
    </SubScreen>
  );
}
