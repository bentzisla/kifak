import { TextStyle } from 'react-native';

// Light mode color tokens (§2.2)
export const light = {
  bg: '#FFF9F0',
  bgSunken: '#F6EEDF',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  border: '#E6DAC5',
  outline: '#968469',
  text: '#2B2118',
  textSecondary: '#6B5B4B',
  textTertiary: '#7D6B59',
  textInverse: '#FFFFFF',
  primary: '#0B7A8A',
  primaryDepth: '#075866',
  primarySoft: '#D9F0F2',
  onPrimarySoft: '#075866',
  secondary: '#C2410C',
  secondaryDepth: '#8F2E07',
  success: '#4E7F1A',
  successDepth: '#3A6212',
  successSoft: '#E4F2D0',
  onSuccessSoft: '#2F5A0E',
  error: '#C62F3B',
  errorDepth: '#9B2230',
  errorSoft: '#FCE0E2',
  onErrorSoft: '#8E1A25',
  warning: '#F2A900',
  warningSoft: '#FFF0C7',
  onWarningSoft: '#6B4000',
  onWarning: '#2B2118',
  xp: '#FFC21A',
  onXp: '#2B2118',
  streak: '#E8590C',
  streakText: '#B84A00',
  lapis: '#2F52C4',
  disabledFace: '#EDE3D2',
  disabledText: '#9A8A76',
  scrim: 'rgba(33,24,16,0.55)',
  focusRing: '#0B7A8A',
} as const;

// Dark mode color tokens (§2.3)
export const dark = {
  bg: '#14110E',
  bgSunken: '#0E0C0A',
  surface: '#211C17',
  surfaceRaised: '#2B251F',
  border: '#3A322A',
  outline: '#7F7060',
  text: '#F6EEDF',
  textSecondary: '#BDAE9B',
  textTertiary: '#9C8D7A',
  textInverse: '#14110E',
  primary: '#4FC3D1',
  primaryDepth: '#2D8996',
  primarySoft: '#0E3A40',
  onPrimarySoft: '#BFEFF5',
  secondary: '#FF8A3D',
  secondaryDepth: '#C25A14',
  success: '#8CC63F',
  successDepth: '#5E8F22',
  successSoft: '#24361A',
  onSuccessSoft: '#CDEBA3',
  error: '#FF7A85',
  errorDepth: '#C24A55',
  errorSoft: '#411A1F',
  onErrorSoft: '#FFC2C7',
  warning: '#FFC94D',
  warningSoft: '#3D2E0A',
  onWarningSoft: '#FFE3A0',
  onWarning: '#14110E',
  xp: '#FFD54A',
  onXp: '#14110E',
  streak: '#FF8A3D',
  streakText: '#FF8A3D',
  lapis: '#8FA8FF',
  disabledFace: '#2B251F',
  disabledText: '#7F7060',
  scrim: 'rgba(0,0,0,0.65)',
  focusRing: '#4FC3D1',
} as const;

// Spacing tokens (§4.1, base 4dp)
export const space = {
  s0: 0,
  s1: 2,
  s2: 4,
  s3: 8,
  s4: 12,
  s5: 16,
  s6: 20,
  s7: 24,
  s8: 32,
  s9: 40,
  s10: 48,
  s11: 64,
  // Named values for common patterns
  gutter: 20,
  tileGapH: 8,
  tileGapV: 10,
} as const;

// Radius tokens (§4.2)
export const radius = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 20,
  xl: 28,
  pill: 999,
  arch: 'full' as const, // top-only, handled in component context
} as const;

// Elevation/depth tokens (§4.3)
export const elevation = {
  depth: {
    button: 4,
    tile: 3,
    card: 2,
  },
  shadowSm: {
    ios: {
      shadowColor: '#2B2118',
      shadowOpacity: 0.1,
      shadowOffset: { width: 0, height: 1 },
      shadowRadius: 3,
    },
    android: 2,
  },
  shadowMd: {
    ios: {
      shadowColor: '#2B2118',
      shadowOpacity: 0.14,
      shadowOffset: { width: 0, height: 4 },
      shadowRadius: 12,
    },
    android: 6,
  },
  shadowLg: {
    ios: {
      shadowColor: '#2B2118',
      shadowOpacity: 0.18,
      shadowOffset: { width: 0, height: -6 },
      shadowRadius: 24,
    },
    android: 12,
  },
} as const;

// Typography type scale (§3.2)
type TypeStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  fontWeight?: '400' | '500' | '600' | '700' | '800';
};

export const type = {
  // Hebrew UI styles
  heDisplay: {
    fontFamily: 'Rubik',
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '800' as const,
  },
  heH1: {
    fontFamily: 'Rubik',
    fontSize: 26,
    lineHeight: 34,
    fontWeight: '800' as const,
  },
  heH2: {
    fontFamily: 'Rubik',
    fontSize: 21,
    lineHeight: 28,
    fontWeight: '700' as const,
  },
  heH3: {
    fontFamily: 'Rubik',
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '700' as const,
  },
  heBody: {
    fontFamily: 'Rubik',
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '400' as const,
  },
  heBodyStrong: {
    fontFamily: 'Rubik',
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '700' as const,
  },
  heButton: {
    fontFamily: 'Rubik',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '800' as const,
  },
  heSmall: {
    fontFamily: 'Rubik',
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '500' as const,
  },
  heCaption: {
    fontFamily: 'Rubik',
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500' as const,
  },

  // Arabic content styles (§3.2)
  arS: {
    fontFamily: 'NotoNaskhArabic',
    fontSize: 20,
    lineHeight: 38,
    fontWeight: '500' as const,
  },
  arM: {
    fontFamily: 'NotoNaskhArabic',
    fontSize: 25,
    lineHeight: 48,
    fontWeight: '500' as const,
  },
  arL: {
    fontFamily: 'NotoNaskhArabic',
    fontSize: 32,
    lineHeight: 60,
    fontWeight: '500' as const,
  },
  arXL: {
    fontFamily: 'NotoNaskhArabic',
    fontSize: 44,
    lineHeight: 80,
    fontWeight: '500' as const,
  },
  arHero: {
    fontFamily: 'NotoNaskhArabic',
    fontSize: 56,
    lineHeight: 96,
    fontWeight: '500' as const,
  },

  // Transliteration styles (stacked below Arabic)
  trS: {
    fontFamily: 'Rubik',
    fontSize: 13,
    lineHeight: 22,
    fontWeight: '500' as const,
  },
  trM: {
    fontFamily: 'Rubik',
    fontSize: 15,
    lineHeight: 24,
    fontWeight: '500' as const,
  },
  trL: {
    fontFamily: 'Rubik',
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '500' as const,
  },
} as const;

// Font families (§3.1)
// Names match expo-google-fonts export format: Rubik_500Medium, NotoNaskhArabic_700Bold
export const fonts = {
  fontUi: {
    400: 'Rubik_400Regular',
    500: 'Rubik_500Medium',
    700: 'Rubik_700Bold',
    800: 'Rubik_800ExtraBold',
  } as const,
  fontAr: {
    500: 'NotoNaskhArabic_500Medium',
    700: 'NotoNaskhArabic_700Bold',
  } as const,
} as const;

// Motion tokens (§6.2-6.4)
export const motion = {
  duration: {
    instant: 80,
    fast: 150,
    base: 240,
    slow: 400,
    sheet: 320,
    celebrate: 900,
  } as const,
  easing: {
    standard: {
      x1: 0.2,
      y1: 0,
      x2: 0,
      y2: 1,
    },
    enter: {
      x1: 0,
      y1: 0,
      x2: 0,
      y2: 1,
    },
    exit: {
      x1: 0.3,
      y1: 0,
      x2: 1,
      y2: 1,
    },
    linear: {
      x1: 0,
      y1: 0,
      x2: 1,
      y2: 1,
    },
  } as const,
  spring: {
    press: {
      damping: 18,
      stiffness: 420,
      mass: 1,
    } as const,
    pop: {
      damping: 11,
      stiffness: 260,
      mass: 1,
    } as const,
    sheet: {
      damping: 22,
      stiffness: 190,
      mass: 1,
    } as const,
    settle: {
      damping: 16,
      stiffness: 140,
      mass: 1.1,
    } as const,
  } as const,
} as const;

// Touch target sizes (§4.4)
export const touch = {
  minHit: 48,
  buttonLg: 56,
  buttonSm: 48,
  tileMin: 56,
} as const;

// Theme union type (allows both light and dark colors)
export type Theme = {
  colors: typeof light | typeof dark;
  space: typeof space;
  radius: typeof radius;
  elevation: typeof elevation;
  type: typeof type;
  fonts: typeof fonts;
  motion: typeof motion;
  touch: typeof touch;
};
