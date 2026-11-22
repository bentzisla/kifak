import { BottomTabBarHeightContext } from 'expo-router/tabs';
import React, { useContext, type Ref } from 'react';
import {
  View,
  ViewProps,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from './theme';
import { space } from './tokens';

interface ScreenProps extends Omit<ViewProps, 'style'> {
  children: React.ReactNode;
  scroll?: boolean;
  scrollProps?: ScrollViewProps;
  /** Scroll view, so a screen can jump to a row after it lays out. */
  scrollRef?: Ref<ScrollView>;
  /** The view inside the scroller. `measureLayout` against it matches `scrollTo`. */
  contentRef?: Ref<View>;
  gutter?: boolean;
  style?: ViewProps['style'];
}

const TAB_EDGES: Edge[] = ['top', 'left', 'right'];

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flex: 1 },
  gutter: { paddingHorizontal: space.gutter },
  scrollContent: {
    paddingTop: space.s7,
    paddingBottom: space.s11,
  },
});

/**
 * Screen: safe-area wrapper with theme background.
 * Supports optional scroll view.
 * RTL-safe: uses logical gutter (start/end).
 */
export function Screen({
  children,
  scroll = false,
  scrollProps,
  scrollRef,
  contentRef,
  gutter = true,
  style,
  ...props
}: ScreenProps) {
  const { theme } = useTheme();
  // Inside the tabs the tab bar already keeps clear of the system navigation bar (PillTabBar pads by the bottom inset):
  // padding the screen for it too left an empty band above the tab bar, and Words' floating button sat over the list
  // instead of in that space (Ben's report on 1.10.49, 2026-11-20).
  const inTabs = useContext(BottomTabBarHeightContext) !== undefined;

  const content = (
    <View ref={contentRef} style={[styles.content, gutter ? styles.gutter : null, style]} {...props}>
      {children}
    </View>
  );

  return (
    <SafeAreaView edges={inTabs ? TAB_EDGES : undefined} style={[styles.safeArea, { backgroundColor: theme.colors.bg }]}>
      {scroll ? (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          {...scrollProps}
        >
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}
