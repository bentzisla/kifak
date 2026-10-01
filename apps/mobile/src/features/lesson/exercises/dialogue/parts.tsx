import type { Character } from '@app/content-schema';
import { StyleSheet, View } from 'react-native';

import { AppText, space } from '@/ui';

/** Stable, white-text-safe colour per speaker. */
const PALETTE = ['#B4532A', '#2F6F8F', '#6B4E9B', '#2E7D5B', '#A23B72', '#8A6D1D'];
export const LEARNER_COLOR = '#4B5563';

export function speakerColor(id: string): string {
  if (id === 'user') return LEARNER_COLOR;
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length]!;
}

export function Avatar({ id, label, size = 28 }: { id: string; label: string; size?: number }) {
  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius: size / 2, backgroundColor: speakerColor(id) }]}>
      <AppText variant="heCaption" style={{ color: '#FFFFFF', fontWeight: '700', fontSize: size * 0.5, lineHeight: size * 0.75 }}>
        {label.trim().charAt(0)}
      </AppText>
    </View>
  );
}

export type CharacterLike = Pick<Character, 'id' | 'nameHe' | 'descriptionHe'>;

/** "Who is in this conversation": one row per character plus the learner. */
export function SceneHeader({ cast, learnerLabel, borderColor, bg }: { cast: CharacterLike[]; learnerLabel: string; borderColor: string; bg: string }) {
  return (
    <View style={[styles.scene, { borderColor, backgroundColor: bg }]} testID="dialogue-scene">
      <AppText variant="heCaption" color="textSecondary">
        מי בשיחה
      </AppText>
      {cast.map((ch) => (
        <View key={ch.id} style={styles.castRow}>
          <Avatar id={ch.id} label={ch.nameHe} />
          <View style={{ flex: 1 }}>
            <AppText variant="heSmall" style={{ fontWeight: '700' }}>
              {ch.nameHe}
            </AppText>
            {ch.descriptionHe ? (
              <AppText variant="heCaption" color="textSecondary" numberOfLines={1}>
                {ch.descriptionHe.split(/[.;]/)[0]}
              </AppText>
            ) : null}
          </View>
        </View>
      ))}
      <View style={styles.castRow}>
        <Avatar id="user" label={learnerLabel} />
        <AppText variant="heSmall" style={{ fontWeight: '700' }}>
          {learnerLabel}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center' },
  scene: { borderWidth: 1, borderRadius: 16, padding: space.s3, gap: space.s2 },
  castRow: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
});
