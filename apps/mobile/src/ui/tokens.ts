// Colour tokens, "quiet page, bright thread" (docs/plans/2026-10-ui-redesign.md §4.1, docs/03 §2.2–2.4).
// Every text pair is checked by `tokens.contrast.test.ts`. Large fills (buttons, the hero card, the current path node)
// use the `*Fill` / `on*Fill` pairs: in dark they are deep colours with light text, never the bright text colours.

// Light mode color tokens (§2.2)
export const light = {
  bg: '#FAF5EC',
  bgSunken: '#F2EADC',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  border: '#E8DDCA',
  outline: '#93826D',
  text: '#221A13',
  textSecondary: '#64554A',
  textTertiary: '#7A6A5A',
  textInverse: '#FFFFFF',
  primary: '#0D6E7A',
  primaryFill: '#0D6E7A',
  onPrimaryFill: '#FFFFFF',
  // Secondary text on a primary fill (the Learn hero's caption and details).
  onPrimaryFillMuted: '#CFE7E9',
  primaryDepth: '#08505A',
  primarySoft: '#DCEEEE',
  onPrimarySoft: '#0A5560',
  secondary: '#B8460F',
  secondaryDepth: '#8A330A',
  success: '#3B7525',
  successFill: '#3B7525',
  onSuccessFill: '#FFFFFF',
  successDepth: '#2A561A',
  successSoft: '#E5EFD9',
  onSuccessSoft: '#2C5A1B',
  // "Clay": a calm red for "not yet" (decision 5).
  error: '#A9473F',
  errorFill: '#A9473F',
  onErrorFill: '#FFFFFF',
  errorDepth: '#7F332D',
  errorSoft: '#F6E4DF',
  onErrorSoft: '#7E2F29',
  // "Amber": the whole "almost" state in one hue (sheet, icon, button).
  warning: '#8A5A08',
  warningDepth: '#664206',
  warningSoft: '#F8ECD2',
  onWarningSoft: '#6A4708',
  onWarning: '#FFFFFF',
  xp: '#E5B53E',
  xpText: '#7A5A0E',
  // A word in the lesson that teaches it, with Arabic 700: lapis, the blue of the old city's tiles. Not gold: gold is XP,
  // the "almost" amber is next to it, and the two read as one (Ben, 2026-10-20).
  newWord: '#2F52C4',
  onXp: '#221A13',
  streak: '#E26A2C',
  streakText: '#B8460F',
  lapis: '#2F52C4',
  disabledFace: '#EDE3D2',
  disabledText: '#8F7F6C',
  scrim: 'rgba(34,26,19,0.55)',
  focusRing: '#0D6E7A',
} as const;

// Dark mode color tokens (§2.3): warm night, elevation by lighter surfaces, no neon fills.
export const dark = {
  bg: '#15110D',
  bgSunken: '#110E0B',
  surface: '#1F1A15',
  surfaceRaised: '#29221C',
  border: '#352D25',
  outline: '#7D6F60',
  text: '#F2E9DA',
  textSecondary: '#BBAD9B',
  textTertiary: '#9D8F7E',
  textInverse: '#15110D',
  primary: '#6EC1C8',
  primaryFill: '#1E6C74',
  onPrimaryFill: '#F2E9DA',
  onPrimaryFillMuted: '#CDE3E5',
  primaryDepth: '#124A50',
  primarySoft: '#173B3E',
  onPrimarySoft: '#A8DDE1',
  secondary: '#F08A4B',
  secondaryDepth: '#B05A24',
  success: '#93C276',
  successFill: '#3D6B2A',
  onSuccessFill: '#F2E9DA',
  successDepth: '#2A4A1D',
  successSoft: '#1E2D18',
  onSuccessSoft: '#C3E0AE',
  error: '#E79A90',
  errorFill: '#8E3D36',
  onErrorFill: '#F2E9DA',
  errorDepth: '#642A25',
  errorSoft: '#35201C',
  onErrorSoft: '#F3C4BD',
  warning: '#E7B964',
  warningDepth: '#A8823C',
  warningSoft: '#33280F',
  onWarningSoft: '#F0D79F',
  onWarning: '#15110D',
  xp: '#E5B53E',
  xpText: '#E5B53E',
  newWord: '#8FA8FF',
  onXp: '#15110D',
  streak: '#F08A4B',
  streakText: '#F08A4B',
  lapis: '#8FA8FF',
  disabledFace: '#29221C',
  disabledText: '#8C7D6C',
  scrim: 'rgba(0,0,0,0.65)',
  focusRing: '#6EC1C8',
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
  lg: 22,
  xl: 28,
  tile: 14,
  pill: 999,
  arch: 'full' as const, // top-only, handled in component context (`ArchFrame`)
} as const;

// Elevation/depth tokens (§4.3). Two languages: press depth for primary buttons and tiles, a soft surface shadow for
// cards and sheets. Shadows are drawn in light mode only; dark mode separates surfaces by colour (`surface`,
// `surfaceRaised`) and a 1 dp `border` hairline (see `Card`, `surfaceShadow`).
export const elevation = {
  depth: {
    button: 3,
    tile: 3,
    card: 2,
  },
  shadowSm: {
    ios: {
      shadowColor: '#221A13',
      shadowOpacity: 0.08,
      shadowOffset: { width: 0, height: 1 },
      shadowRadius: 3,
    },
    android: 1,
  },
  // Cards (`Card` flat/raised).
  shadowMd: {
    ios: {
      shadowColor: '#221A13',
      shadowOpacity: 0.08,
      shadowOffset: { width: 0, height: 4 },
      shadowRadius: 14,
    },
    android: 2,
  },
  // Bottom sheets (feedback, explanation).
  shadowLg: {
    ios: {
      shadowColor: '#221A13',
      shadowOpacity: 0.14,
      shadowOffset: { width: 0, height: -8 },
      shadowRadius: 28,
    },
    android: 12,
  },
} as const;

type Shadow = (typeof elevation)['shadowSm' | 'shadowMd' | 'shadowLg'];

/** The style for a shadow token in the given scheme: the iOS/web shadow plus Android elevation in light, nothing in dark. */
export function surfaceShadow(shadow: Shadow, scheme: 'light' | 'dark') {
  if (scheme === 'dark') return {};
  return { ...shadow.ios, elevation: shadow.android };
}

// Typography type scale (§3.2)
type TypeStyle = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  fontWeight?: '400' | '500' | '600' | '700' | '800';
};

// One Hebrew family (Rubik, 400/500/600/700): hierarchy from size and weight, no ExtraBold (plan §4.2).
// Arabic is Noto Naskh Arabic only (Ben, 2026-10-20: Scheherazade New was tried and dropped).
export const type = {
  // Hebrew UI styles
  heDisplay: {
    fontFamily: 'Rubik_700Bold',
    fontSize: 34,
    lineHeight: 42,
  },
  heH1: {
    fontFamily: 'Rubik_700Bold',
    fontSize: 26,
    lineHeight: 32,
  },
  heH2: {
    fontFamily: 'Rubik_600SemiBold',
    fontSize: 20,
    lineHeight: 26,
  },
  heH3: {
    fontFamily: 'Rubik_600SemiBold',
    fontSize: 17,
    lineHeight: 24,
  },
  heBody: {
    fontFamily: 'Rubik_400Regular',
    fontSize: 16,
    lineHeight: 26,
  },
  heBodyStrong: {
    fontFamily: 'Rubik_600SemiBold',
    fontSize: 16,
    lineHeight: 26,
  },
  heButton: {
    fontFamily: 'Rubik_700Bold',
    fontSize: 18,
    lineHeight: 22,
  },
  heSmall: {
    fontFamily: 'Rubik_500Medium',
    fontSize: 14,
    lineHeight: 22,
  },
  heCaption: {
    fontFamily: 'Rubik_500Medium',
    fontSize: 12,
    lineHeight: 16,
  },
  // Stat numbers (Lesson Complete, Profile); add `fontVariant: ['tabular-nums']` where digits must align.
  heNumber: {
    fontFamily: 'Rubik_600SemiBold',
    fontSize: 32,
    lineHeight: 38,
  },
  // The Hebrew prompt of an exercise.
  hePrompt: {
    fontFamily: 'Rubik_600SemiBold',
    fontSize: 21,
    lineHeight: 30,
  },

  // Arabic content styles (§3.2), one step larger than before; line height stays ≥ 1.8× for vowelled text.
  arS: {
    fontFamily: 'NotoNaskhArabic_500Medium',
    fontSize: 22,
    lineHeight: 40,
  },
  arM: {
    fontFamily: 'NotoNaskhArabic_500Medium',
    fontSize: 27,
    lineHeight: 50,
  },
  arL: {
    fontFamily: 'NotoNaskhArabic_500Medium',
    fontSize: 36,
    lineHeight: 66,
  },
  arXL: {
    fontFamily: 'NotoNaskhArabic_500Medium',
    fontSize: 48,
    lineHeight: 88,
  },
  arHero: {
    fontFamily: 'NotoNaskhArabic_500Medium',
    fontSize: 68,
    lineHeight: 120,
  },

  // Transliteration styles (stacked below Arabic)
  trS: {
    fontFamily: 'Rubik_500Medium',
    fontSize: 13,
    lineHeight: 22,
  },
  trM: {
    fontFamily: 'Rubik_500Medium',
    fontSize: 15,
    lineHeight: 24,
  },
  trL: {
    fontFamily: 'Rubik_500Medium',
    fontSize: 18,
    lineHeight: 28,
  },
} as const satisfies Record<string, TypeStyle>;

// Font families (§3.1). Names match the expo-google-fonts exports.
export const fonts = {
  fontUi: {
    400: 'Rubik_400Regular',
    500: 'Rubik_500Medium',
    600: 'Rubik_600SemiBold',
    700: 'Rubik_700Bold',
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
export type ThemeColors = typeof light | typeof dark;
export type ColorToken = keyof typeof light;

// Both schemes define every colour token (a token added to one scheme only fails to compile here).
const _darkHasAll: Record<keyof typeof light, string> = dark;
const _lightHasAll: Record<keyof typeof dark, string> = light;
void _darkHasAll;
void _lightHasAll;

export type Theme = {
  colors: ThemeColors;
  space: typeof space;
  radius: typeof radius;
  elevation: typeof elevation;
  type: typeof type;
  fonts: typeof fonts;
  motion: typeof motion;
  touch: typeof touch;
};
