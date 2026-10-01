import React from 'react';
import {
  View,
  ViewProps,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from './theme';
import { space } from './tokens';

interface ScreenProps extends Omit<ViewProps, 'style'> {
  children: React.ReactNode;
  scroll?: boolean;
  scrollProps?: ScrollViewProps;
  gutter?: boolean;
  style?: ViewProps['style'];
}

/**
 * Screen: safe-area wrapper with theme background.
 * Supports optional scroll view.
 * RTL-safe: uses logical gutter (start/end).
 */
export function Screen({
  children,
  scroll = false,
  scrollProps,
  gutter = true,
  style,
  ...props
}: ScreenProps) {
  const { theme } = useTheme();

  const styles = StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.bg,
    },
    content: {
      flex: 1,
      paddingHorizontal: gutter ? space.gutter : 0,
    },
    scrollContent: {
      paddingTop: space.s7,
      paddingBottom: space.s11,
    },
  });

  const content = (
    <View style={[styles.content, style]} {...props}>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea}>
      {scroll ? (
        <ScrollView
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
