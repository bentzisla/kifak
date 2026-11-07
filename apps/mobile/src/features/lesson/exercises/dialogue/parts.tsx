import type { Character } from '@app/content-schema';
import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText, fonts, radius, space, useTheme } from '@/ui';

import { characterImages } from '@/features/characters/art';

import { rowFromRight } from '../../components/layout';

type Colors = ReturnType<typeof useTheme>['theme']['colors'];

export type CharacterLike = Pick<Character, 'id' | 'nameHe' | 'descriptionHe' | 'gender'>;

/** Character = `primary`; learner = `secondary` (ember). Design-system tokens only — not a hashed palette. */
export function speakerTint(id: string, colors: Colors): string {
  return id === 'user' ? colors.secondary : colors.primary;
}

/** Skip kunya prefixes so אבו סמיר is ס, not the same א as אתה. */
function avatarInitial(id: string, label: string): string {
  const raw = label.trim();
  const name = id === 'user' ? raw : raw.replace(/^(אבו|אם)\s+/, '');
  return name.charAt(0) || raw.charAt(0) || '?';
}

export function Avatar({
  id,
  label,
  size = 32,
  talking = false,
  tint,
  round = false,
}: {
  id: string;
  label: string;
  size?: number;
  talking?: boolean;
  /** A round face (the 2026-11 chat's `.msg .av`) instead of the stone arch. */
  round?: boolean;
  /** A colour of its own (a story gives each of its two characters one); defaults to the dialogue's `speakerTint`. */
  tint?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const fg = tint ?? speakerTint(id, c);
  const initial = avatarInitial(id, label);
  // The portrait (docs/plans/2026-10-ui-redesign.md §5): a small stone arch with the character's art (a head crop, the
  // "talking" pose while they speak where it exists), or the speaker's initial in their colour when there is no art yet
  // (the learner always). The arch is symmetric, so it needs no direction.
  const height = round ? size : Math.round(size * 1.2);
  const art = id === 'user' ? undefined : characterImages(id, talking ? 'talking' : 'idle');
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label}
      style={[
        styles.avatar,
        {
          width: size,
          height,
          borderTopLeftRadius: size / 2,
          borderTopRightRadius: size / 2,
          borderBottomLeftRadius: round ? size / 2 : radius.sm / 2,
          borderBottomRightRadius: round ? size / 2 : radius.sm / 2,
          backgroundColor: round && art ? '#EBDCC0' : c.primarySoft,
          borderWidth: talking ? 2 : 0,
          borderColor: talking ? c.focusRing : 'transparent',
        },
      ]}
    >
      {art ? (
        <Image source={art.head} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" transition={0} accessible={false} />
      ) : (
        <AppText
          variant="heCaption"
          style={{
            color: fg,
            fontFamily: fonts.fontUi[700],
            fontSize: size * 0.44,
            lineHeight: size * 0.62,
            marginTop: size * 0.12,
          }}
        >
          {initial}
        </AppText>
      )}
    </View>
  );
}

/** Two facing chips: character(s) at start (right in RTL), learner at end. Active speaker is `primarySoft`. */
export function SceneHeader({
  cast,
  learnerLabel,
  currentSpeaker,
}: {
  cast: CharacterLike[];
  learnerLabel: string;
  currentSpeaker?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const userActive = currentSpeaker === 'user';
  return (
    <View style={[styles.scene, { borderColor: c.border, backgroundColor: c.surface }]} testID="dialogue-scene">
      <AppText variant="heCaption" color="textSecondary">
        מי בשיחה
      </AppText>
      <View style={styles.sides}>
        <View style={styles.sideCol} testID="dialogue-cast-chars">
          {cast.length === 0 ? (
            <AppText variant="heCaption" color="textTertiary">
              דמות
            </AppText>
          ) : (
            cast.map((ch) => (
              <PersonChip
                key={ch.id}
                id={ch.id}
                name={ch.nameHe}
                detail={ch.descriptionHe?.split(/[.;]/)[0]}
                active={currentSpeaker === ch.id}
                gender={ch.gender === 'f' ? 'f' : 'm'}
                colors={c}
              />
            ))
          )}
        </View>
        <View style={styles.sideCol} testID="dialogue-cast-user">
          <PersonChip id="user" name={learnerLabel} active={userActive} colors={c} />
        </View>
      </View>
    </View>
  );
}

function PersonChip({
  id,
  name,
  detail,
  active,
  gender,
  colors,
}: {
  id: string;
  name: string;
  detail?: string;
  active: boolean;
  gender?: 'm' | 'f';
  colors: Colors;
}) {
  const tint = speakerTint(id, colors);
  const nowLabel = gender === 'f' ? 'מדברת עכשיו' : 'מדבר עכשיו';
  return (
    <View
      testID={`dialogue-cast-${id}`}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primarySoft : colors.bgSunken,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <Avatar id={id} label={name} size={36} talking={active} />
      <View style={{ flexShrink: 1 }}>
        <AppText variant="heSmall" style={{ fontWeight: '700', color: tint }}>
          {name}
        </AppText>
        {active || detail ? (
          <AppText variant="heCaption" color={active ? 'onPrimarySoft' : 'textSecondary'} numberOfLines={1}>
            {active ? (id === 'user' ? 'התור שלך' : nowLabel) : detail}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  scene: { borderWidth: 1, borderRadius: radius.md, padding: space.s3, gap: space.s3 },
  sides: { flexDirection: rowFromRight, alignItems: 'flex-start', justifyContent: 'space-between', gap: space.s3 },
  sideCol: { flex: 1, gap: space.s2, minWidth: 0 },
  chip: {
    flexDirection: rowFromRight,
    alignItems: 'center',
    gap: space.s3,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: space.s3,
    paddingVertical: space.s2,
  },
});
