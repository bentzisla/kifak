import { Platform, type AccessibilityActionEvent, type ViewProps } from 'react-native';

/**
 * A control moved by a drag, as an ordinary button for a screen reader, a switch device or the keyboard: activating it does
 * what the drag does. A finger's tap or a mouse click does not (a click made by assistive technology has no pointer: its
 * `detail` is 0).
 */
export function activateProps(onActivate: () => void): ViewProps {
  if (Platform.OS !== 'web')
    return {
      accessible: true,
      accessibilityRole: 'button',
      accessibilityActions: [{ name: 'activate' }],
      onAccessibilityAction: (e: AccessibilityActionEvent) => {
        if (e.nativeEvent.actionName === 'activate') onActivate();
      },
      onAccessibilityTap: onActivate,
    };
  return {
    accessibilityRole: 'button',
    tabIndex: 0,
    onClick: (e: { detail?: number }) => {
      if (e.detail === 0) onActivate();
    },
    onKeyDown: (e: { key?: string; preventDefault?: () => void }) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault?.();
      onActivate();
    },
  } as ViewProps;
}
