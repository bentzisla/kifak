import React, { createContext, useContext, ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { light, dark, space, radius, elevation, type, fonts, motion, touch } from './tokens';
import type { Theme } from './tokens';

// Re-export Theme type for convenience
export type { Theme };

type ColorScheme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  colorScheme: ColorScheme;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

interface ThemeProviderProps {
  children: ReactNode;
  scheme?: ColorScheme;
}

/**
 * ThemeProvider: wraps the app and provides theme tokens via useTheme().
 * Respects system color scheme from useColorScheme(), with optional override via `scheme` prop.
 */
export function ThemeProvider({ children, scheme: overrideScheme }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const colorScheme = (overrideScheme || systemScheme || 'light') as ColorScheme;

  const colors = colorScheme === 'dark' ? dark : light;

  const theme: Theme = {
    colors,
    space,
    radius,
    elevation,
    type,
    fonts,
    motion,
    touch,
  };

  return (
    <ThemeContext.Provider value={{ theme, colorScheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

/**
 * useTheme: hook to access the current theme and color scheme.
 * Must be called within a ThemeProvider.
 */
export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be called within a ThemeProvider');
  }
  return context;
}
