import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View, type PressableProps } from 'react-native';

import { useTheme } from './theme';

/**
 * Keyboard focus for a `Pressable` (web, hardware keyboards; docs/03 §2.2 `focusRing`): the same 3 dp ring `Button` draws.
 * A tap also focuses a Pressable on web, so a press clears the ring: it shows for keyboard focus only.
 *
 *   const focus = useFocusRing();
 *   <Pressable {...focus.bind} …>
 *     <FocusRing visible={focus.focused} radius={16} />
 *
 * `bind` spreads `onFocus`, `onBlur` and `onPressIn`; a Pressable that needs its own `onPressIn` calls `focus.clear()` in it.
 */
export function useFocusRing() {
  const [focused, setFocused] = useState(false);
  const clear = useCallback(() => setFocused(false), []);
  const bind = useMemo(() => ({ onFocus: () => setFocused(true), onBlur: () => setFocused(false), onPressIn: clear }), [clear]);
  return { focused, clear, bind };
}

/**
 * The ring itself, drawn inside the Pressable. `inset` is how far it sits outside the edge (5 dp like the Button: 2 dp gap +
 * 3 dp line); pass a negative number such as -2 to draw inside a container that clips (overflow hidden) or a row that spans
 * the full width. `radius` is the corner radius of the element itself.
 */
export function FocusRing({ visible, radius, inset = 5 }: { visible: boolean; radius: number; inset?: number }) {
  const { theme } = useTheme();
  if (!visible) return null;
  const edge = -inset;
  return (
    <View
      pointerEvents="none"
      style={[styles.ring, { top: edge, bottom: edge, start: edge, end: edge, borderRadius: Math.max(0, radius + inset), borderColor: theme.colors.focusRing }]}
    />
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 3 },
});

type FocusPressableProps = PressableProps & {
  /** Corner radius of the element, so the ring follows its shape. */
  ringRadius: number;
  /** See `FocusRing`; negative draws the ring inside (for an element that clips or spans the full width). */
  ringInset?: number;
};

/** A `Pressable` that shows the keyboard focus ring (web, hardware keyboards). Everything else is a plain Pressable. */
export function FocusPressable({ ringRadius, ringInset, children, onFocus, onBlur, onPressIn, ...props }: FocusPressableProps) {
  const focus = useFocusRing();
  return (
    <Pressable
      {...props}
      onFocus={(e) => {
        focus.bind.onFocus();
        onFocus?.(e);
      }}
      onBlur={(e) => {
        focus.bind.onBlur();
        onBlur?.(e);
      }}
      onPressIn={(e) => {
        focus.clear();
        onPressIn?.(e);
      }}
    >
      {(state) => (
        <>
          <FocusRing visible={focus.focused && !props.disabled} radius={ringRadius} inset={ringInset} />
          {typeof children === 'function' ? children(state) : children}
        </>
      )}
    </Pressable>
  );
}
