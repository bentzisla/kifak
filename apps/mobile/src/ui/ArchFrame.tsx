import React from 'react';
import { View, ViewProps } from 'react-native';

import { AppText } from './AppText';
import { useTheme } from './theme';
import { radius } from './tokens';

interface ArchFrameProps extends Omit<ViewProps, 'children'> {
  /** Frame width in dp; the height is 1.2 × the width and the top is a full half-circle (the stone arch, docs/03 §1.1). */
  width?: number;
  /** Shown centred when there are no children: a character's or the learner's initial (the fallback before art exists). */
  initial?: string;
  /** Character art, aligned to the bottom of the frame. */
  children?: React.ReactNode;
}

/**
 * ArchFrame: the stone-arch window for character portraits and the profile avatar
 * (docs/plans/2026-10-ui-redesign.md §5). Until character art is approved every slot shows the initial.
 */
export function ArchFrame({ width = 64, initial, children, style, ...props }: ArchFrameProps) {
  const { theme } = useTheme();
  const height = Math.round(width * 1.2);
  return (
    <View
      {...props}
      style={[
        {
          width,
          height,
          borderTopStartRadius: width / 2,
          borderTopEndRadius: width / 2,
          borderBottomStartRadius: radius.sm,
          borderBottomEndRadius: radius.sm,
          backgroundColor: theme.colors.primarySoft,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: children ? 'flex-end' : 'center',
        },
        style,
      ]}
    >
      {children ??
        (initial ? (
          <AppText
            variant="heH1"
            color="onPrimarySoft"
            style={{ fontSize: Math.round(width * 0.45), lineHeight: Math.round(width * 0.6), textAlign: 'center' }}
          >
            {initial}
          </AppText>
        ) : null)}
    </View>
  );
}
