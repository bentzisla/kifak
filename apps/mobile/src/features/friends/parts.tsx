/*
 * The small building blocks of the friends screens that the app's `ui` set does not have yet (docs/screens/friends.md
 * header: `IconButton`, `Chip`, `Skeleton`, `EmptyState`, `ErrorState`, `Modal`). Feature-local; they can move to `ui`
 * when that is next touched. Theme tokens only, 48dp touch targets, logical (RTL-safe) styles.
 */
import { useEffect, type ReactNode } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { mkFont, mkLine, mkRadius,  AppText, ArchFrame, Button, SheetGrabber, SheetRise, fonts, light, mk, useTheme } from '@/ui';

import { AccountIcon } from '../account/AccountIcon';
import { ToastHost } from './toast';

/** A 48dp round icon button with a spoken label. */
export function IconButton({
  label,
  onPress,
  children,
  testID,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}
    >
      {children}
    </Pressable>
  );
}

/** A small info chip (the level of a friend). */
export function Chip({ label, accessible = false, testID }: { label: string; accessible?: boolean; testID?: string }) {
  const { theme } = useTheme();
  return (
    <View
      testID={testID}
      accessible={accessible}
      style={{ backgroundColor: theme.colors.primarySoft, borderRadius: theme.radius.pill, paddingHorizontal: theme.space.s4, minHeight: 24, justifyContent: 'center' }}
    >
      <AppText variant="heCaption" color="onPrimarySoft" style={{ fontVariant: ['tabular-nums'] }}>
        {label}
      </AppText>
    </View>
  );
}

/** A grey bar or circle standing in for text while the first load runs. */
export function SkeletonBlock({ width, height, round = false }: { width?: number | `${number}%`; height: number; round?: boolean }) {
  const { theme } = useTheme();
  return <View style={{ width: width ?? '100%', height, borderRadius: round ? height / 2 : 8, backgroundColor: theme.colors.border }} />;
}

/** Four rows in the shape of a friend row, shown while the first load (with no offline copy) runs. */
export function FriendsSkeleton() {
  const { theme } = useTheme();
  return (
    <View style={{ gap: theme.space.s3 }} testID="friends-skeleton" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={{ minHeight: 112, flexDirection: 'row', gap: theme.space.s4, padding: theme.space.s5, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}
        >
          <SkeletonBlock width={56} height={56} round />
          <View style={{ flex: 1, gap: theme.space.s3 }}>
            <SkeletonBlock width="60%" height={16} />
            <SkeletonBlock width="35%" height={12} />
            <SkeletonBlock width="80%" height={14} />
          </View>
        </View>
      ))}
    </View>
  );
}

/** An empty or error state: a stone arch with an icon (a character's place, R9), a title, a body and up to two actions. */
/** The mockup's three friends (מ, נ, א) in their own colours. */
const FACES = [
  { l: 'מ', bg: '#5E7A2E' },
  { l: 'נ', bg: '#E06A2B' },
  { l: 'א', bg: '#2F5BD8' },
];

export function StatePanel({
  icon = 'friends',
  title,
  body,
  children,
  testID,
}: {
  icon?: 'friends' | 'cloud';
  title: string;
  body?: string;
  children?: ReactNode;
  testID?: string;
}) {
  const { theme } = useTheme();
  return (
    <View testID={testID} style={{ alignItems: 'center', gap: mk(10), paddingTop: theme.space.s6 }}>
      {icon === 'friends' ? (
        // The mockup's friends: three overlapping faces in a row, not an icon.
        <View style={{ flexDirection: 'row', marginBottom: mk(8) }} accessible={false}>
          {FACES.map((f, i) => (
            <View key={f.l} style={{ width: mk(46), height: mk(46), borderRadius: mkRadius(23), backgroundColor: f.bg, borderWidth: 3, borderColor: theme.colors.bg, alignItems: 'center', justifyContent: 'center', marginLeft: i === 0 ? 0 : -mk(10) }}>
              <Text style={{ color: light.onPrimaryFill, fontFamily: fonts.fontUi[900], fontSize: mkFont(18), lineHeight: mkLine(24) }}>{f.l}</Text>
            </View>
          ))}
        </View>
      ) : (
        <ArchFrame width={104}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <AccountIcon name={icon} size={44} color="onPrimarySoft" />
          </View>
        </ArchFrame>
      )}
      <AppText variant="heH2" style={{ textAlign: 'center', fontFamily: fonts.fontUi[900], fontSize: mkFont(17), lineHeight: mkLine(23) }} accessibilityRole="header">
        {title}
      </AppText>
      {body ? (
        <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center', fontSize: mkFont(12.5), lineHeight: Math.round(mk(12.5) * 1.5), marginBottom: mk(8) }}>
          {body}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

/** A retry action under an error panel. */
export function RetryButton({ onPress, title, testID }: { onPress: () => void; title: string; testID?: string }) {
  return <Button testID={testID} title={title} variant="secondary" size="lg" fullWidth onPress={onPress} />;
}

/**
 * A modal sheet (`bottom`) or dialog (`center`) over a scrim. ONE overlay per screen: the screen swaps its content
 * (a sheet, then a confirmation) instead of stacking two native modals, which iOS does not do reliably.
 * The hardware back button and a tap on the scrim close it, unless `dismissable` is false (a confirmation in progress).
 */
export function Overlay({
  visible,
  placement,
  onClose,
  dismissable = true,
  children,
  testID,
  scroll = false,
}: {
  visible: boolean;
  placement: 'bottom' | 'center';
  onClose: () => void;
  dismissable?: boolean;
  children: ReactNode;
  testID?: string;
  /** The content may be taller than the screen: scroll it. */
  scroll?: boolean;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!visible || Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (dismissable) onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, dismissable, onClose]);

  // A bottom sheet rises from below (the mockup's `.acc`); a centred dialog only fades with its scrim.
  const Sheet = placement === 'bottom' ? SheetRise : View;
  const body = scroll ? (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: theme.space.s4 }}>
      {children}
    </ScrollView>
  ) : (
    <View style={{ gap: theme.space.s4 }}>{children}</View>
  );

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={dismissable ? onClose : undefined}>
      <View style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: placement === 'bottom' ? 'flex-end' : 'center', padding: placement === 'center' ? theme.space.s7 : 0 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="סגירה"
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }}
          onPress={dismissable ? onClose : undefined}
        />
        <Sheet
          testID={testID}
          accessibilityViewIsModal
          style={
            placement === 'bottom'
              ? {
                  backgroundColor: theme.colors.surfaceRaised,
                  borderTopLeftRadius: theme.radius.xl,
                  borderTopRightRadius: theme.radius.xl,
                  padding: theme.space.s6,
                  paddingBottom: theme.space.s6 + insets.bottom,
                  maxHeight: '85%',
                  width: '100%',
                  maxWidth: 560,
                  alignSelf: 'center',
                }
              : { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s6, maxHeight: '85%', width: '100%', maxWidth: 480, alignSelf: 'center' }
          }
        >
          {placement === 'bottom' ? <SheetGrabber /> : null}
          {body}
        </Sheet>
        {/* The screen's own host is hidden behind the modal, so a toast shown while a sheet is open needs one here. */}
        <ToastHost bottom={insets.bottom + theme.space.s5} />
      </View>
    </Modal>
  );
}

/** The body of a confirmation dialog: title, text, a confirm button (danger or primary) and a cancel button. */
export function ConfirmBody({
  title,
  body,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  testID,
}: {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
}) {
  return (
    <>
      <AppText variant="heH3" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="heBody" color="textSecondary">
        {body}
      </AppText>
      <Button testID={testID ? `${testID}-confirm` : undefined} title={confirmLabel} variant={danger ? 'danger' : 'primary'} fullWidth loading={busy} onPress={onConfirm} />
      <Button testID={testID ? `${testID}-cancel` : undefined} title={cancelLabel} variant="ghost" fullWidth disabled={busy} onPress={onCancel} />
    </>
  );
}

/** A 56dp tappable row of a sheet (icon, text, optional chevron). */
export function SheetRow({
  label,
  onPress,
  icon,
  danger = false,
  testID,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  icon?: ReactNode;
  danger?: boolean;
  testID?: string;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: theme.space.s4, opacity: disabled ? 0.5 : 1 }}
    >
      {icon}
      <AppText variant="heBodyStrong" color={danger ? 'error' : 'text'} style={{ flex: 1 }}>
        {label}
      </AppText>
    </Pressable>
  );
}
