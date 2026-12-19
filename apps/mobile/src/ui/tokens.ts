// Colour tokens: "paper and ink" with one accent per unit (docs/plans/2026-11-redesign.md §2, docs/03 §2.2–2.4).
// The page is white paper and near-black ink; colour comes from the unit being learned (`accents`, applied with
// `withAccent` / `AccentProvider`). Every text pair, for every accent, is checked by `tokens.contrast.test.ts`.
// Large fills (buttons, the hero card, the current path node) use the `*Fill` / `on*Fill` pairs.

// Light mode color tokens (§2.2). The `primary*` values are the default accent (lapis).
export const light = {
  bg: '#FFFFFF',
  bgSunken: '#F3F4F7',
  surface: '#FFFFFF',
  surfaceRaised: '#FFFFFF',
  border: '#E6E8ED',
  outline: '#8A90A0',
  // The path's line ahead of the learner and the hollow nodes on it (ADR 0036's design), quieter than `outline`; a goal
  // ahead's small diamond is a step darker, so it shows on the dashes.
  outlineQuiet: '#CDD1D9',
  outlineSoft: '#AEB3BF',
  text: '#12141A',
  textSecondary: '#555B6B',
  textTertiary: '#666C7B',
  textInverse: '#FFFFFF',
  primary: '#2B47D0',
  primaryFill: '#2B47D0',
  onPrimaryFill: '#FFFFFF',
  // Secondary text on a primary fill (the hero's caption and details).
  onPrimaryFillMuted: '#D9E0FB',
  primaryDepth: '#1E3399',
  primarySoft: '#E8ECFC',
  onPrimarySoft: '#1F3699',
  secondary: '#B8460F',
  secondaryDepth: '#8A330A',
  success: '#13804F',
  successFill: '#13804F',
  onSuccessFill: '#FFFFFF',
  successDepth: '#0D5E39',
  successSoft: '#E2F4EA',
  onSuccessSoft: '#0C5C38',
  // A calm red for "not yet".
  error: '#B83B25',
  errorFill: '#B83B25',
  onErrorFill: '#FFFFFF',
  errorDepth: '#86291A',
  errorSoft: '#FBE8E3',
  onErrorSoft: '#7E2A1A',
  // "Amber": the whole "almost" state in one hue (sheet, icon, button).
  warning: '#8A5A08',
  warningDepth: '#664206',
  warningSoft: '#FBF0D6',
  onWarningSoft: '#6A4708',
  onWarning: '#FFFFFF',
  xp: '#E5B53E',
  xpText: '#7A5A0E',
  // A word in the lesson that teaches it, with Arabic 700.
  newWord: '#2B47D0',
  // The highlighter behind a word met for the first time, and the ink on it.
  mark: '#FFE15A',
  onMark: '#12141A',
  // The highlighter as a band under the lower half of a line in the page's ink (a reached speaking goal, ADR 0036): by
  // night a dimmer yellow, so light ink still reads on it.
  markBand: '#FFE15A',
  // The next speaking goal's card (the path and Today, ADR 0036): a pale wash of the highlighter, and its kicker.
  markSoft: '#FFF6CC',
  onMarkSoft: '#6A4708',
  onXp: '#12141A',
  streak: '#E26A2C',
  streakText: '#B8460F',
  lapis: '#2B47D0',
  disabledFace: '#EEF0F3',
  disabledText: '#7D8392',
  scrim: 'rgba(10,12,18,0.5)',
  focusRing: '#2B47D0',
} as const;

// Dark mode color tokens (§2.3): ink-black night, elevation by lighter surfaces, no neon fills.
export const dark = {
  bg: '#0D0F14',
  bgSunken: '#08090C',
  surface: '#181B22',
  surfaceRaised: '#20242C',
  border: '#2A2F39',
  outline: '#7C8394',
  outlineQuiet: '#3F4552',
  outlineSoft: '#5A6170',
  text: '#F1F2F5',
  textSecondary: '#A9AFBC',
  textTertiary: '#9399A6',
  textInverse: '#0D0F14',
  primary: '#9AACFF',
  primaryFill: '#3D58DA',
  onPrimaryFill: '#F1F2F5',
  onPrimaryFillMuted: '#F1F3FF',
  primaryDepth: '#1F318A',
  primarySoft: '#1B2347',
  onPrimarySoft: '#C4CFFF',
  secondary: '#F08A4B',
  secondaryDepth: '#B05A24',
  success: '#4CC88C',
  successFill: '#17734A',
  onSuccessFill: '#F1F2F5',
  successDepth: '#0F4F33',
  successSoft: '#13291F',
  onSuccessSoft: '#9EE3BF',
  error: '#FF8A73',
  errorFill: '#9B3524',
  onErrorFill: '#F1F2F5',
  errorDepth: '#6C2418',
  errorSoft: '#33191A',
  onErrorSoft: '#FFC2B5',
  warning: '#E7B964',
  warningDepth: '#A8823C',
  warningSoft: '#33280F',
  onWarningSoft: '#F0D79F',
  onWarning: '#0D0F14',
  xp: '#E5B53E',
  xpText: '#E5B53E',
  newWord: '#9AACFF',
  mark: '#C9A92A',
  onMark: '#0D0F14',
  markBand: '#6B5A1C',
  markSoft: '#2F2911',
  onMarkSoft: '#F0D79F',
  onXp: '#0D0F14',
  streak: '#F08A4B',
  streakText: '#F08A4B',
  lapis: '#9AACFF',
  disabledFace: '#20242C',
  disabledText: '#8A90A0',
  scrim: 'rgba(0,0,0,0.65)',
  focusRing: '#9AACFF',
} as const;

/** The accent tokens a unit colour replaces (Ben, 2026-11-05: one colour per unit). */
export type AccentColors = Record<
  'primary' | 'primaryFill' | 'onPrimaryFill' | 'onPrimaryFillMuted' | 'primaryDepth' | 'primarySoft' | 'onPrimarySoft' | 'focusRing',
  string
>;
export type AccentName = 'lapis' | 'sea' | 'plum' | 'olive' | 'ink';

function accent(primary: string, primaryFill: string, primaryDepth: string, primarySoft: string, onPrimarySoft: string,
  onPrimaryFillMuted: string, onPrimaryFill: string): AccentColors {
  return { primary, primaryFill, onPrimaryFill, onPrimaryFillMuted, primaryDepth, primarySoft, onPrimarySoft, focusRing: primary };
}

/** Unit accents, light and dark. `ink` belongs to the reading course (ADR 0025); the others rotate through the units. */
export const accents: Record<AccentName, { light: AccentColors; dark: AccentColors }> = {
  lapis: {
    light: accent('#2B47D0', '#2B47D0', '#1E3399', '#E8ECFC', '#1F3699', '#D9E0FB', '#FFFFFF'),
    dark: accent('#9AACFF', '#3D58DA', '#1F318A', '#1B2347', '#C4CFFF', '#F1F3FF', '#F1F2F5'),
  },
  sea: {
    light: accent('#0B6A7A', '#0B6A7A', '#074C58', '#DDF0F2', '#08515D', '#CFE9EC', '#FFFFFF'),
    dark: accent('#6FC6D2', '#13707F', '#0C4E59', '#12303A', '#A9E2EA', '#D2EEF2', '#F1F2F5'),
  },
  plum: {
    light: accent('#8A2C5C', '#8A2C5C', '#661F43', '#F6E6EE', '#6C2148', '#F2D9E5', '#FFFFFF'),
    dark: accent('#E393BC', '#A23A70', '#5F1F41', '#341A27', '#F4C2DA', '#F5D8E6', '#F1F2F5'),
  },
  olive: {
    light: accent('#53701F', '#53701F', '#3B5113', '#EAF1DC', '#3E5517', '#E0EBCB', '#FFFFFF'),
    dark: accent('#B2D27A', '#4D6A1D', '#344A12', '#212B12', '#D3E8AE', '#E2EFC9', '#F1F2F5'),
  },
  ink: {
    light: accent('#1F3A5F', '#1F3A5F', '#132640', '#E3E9F2', '#1A3150', '#D3DDEA', '#FFFFFF'),
    dark: accent('#9DB8DD', '#3A6098', '#1D3352', '#172131', '#C9DAF0', '#D6E1F0', '#F1F2F5'),
  },
};

const UNIT_ROTATION: readonly AccentName[] = ['lapis', 'sea', 'plum', 'olive'];

/**
 * The accent of a unit (or of a lesson id that carries one): reading units (`r01`…) are `ink`; course units rotate lapis, sea, plum, olive by their number
 * (`u00` lapis, `u01` sea, …), so neighbours never share a colour. Anything else gets the default, lapis.
 */
export function accentForUnit(unitId: string | null | undefined): AccentName {
  if (!unitId) return 'lapis';
  // A unit id, or any id that carries one after a prefix (a lesson "u03.l2", a checkpoint or unit-test lesson id).
  const m = /(?:^|[^a-z])([ur])(\d+)/.exec(unitId);
  if (!m) return 'lapis';
  if (m[1] === 'r') return 'ink';
  return UNIT_ROTATION[Number(m[2]) % UNIT_ROTATION.length] ?? 'lapis';
}

/** The scheme's colours with a unit accent laid over them. */
export function withAccent<C extends ThemeColors>(colors: C, name: AccentName, scheme: 'light' | 'dark'): C {
  return { ...colors, ...accents[name][scheme] } as C;
}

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
  fontWeight?: '400' | '500' | '600' | '700' | '800' | '900';
};

// One Hebrew family (Heebo, 400–900; Ben chose it over Rubik on 2026-11-05): hierarchy from size and weight.
// Arabic is Noto Sans Arabic only (Ben, 2026-12-19; before it Noto Naskh Arabic, and Scheherazade New was tried and dropped).
export const type = {
  // Hebrew UI styles
  heDisplay: {
    fontFamily: 'Heebo_800ExtraBold',
    fontSize: 32,
    lineHeight: 40,
  },
  heH1: {
    fontFamily: 'Heebo_800ExtraBold',
    fontSize: 28,
    lineHeight: 36,
  },
  heH2: {
    fontFamily: 'Heebo_700Bold',
    fontSize: 20,
    lineHeight: 28,
  },
  heH3: {
    fontFamily: 'Heebo_700Bold',
    fontSize: 18,
    lineHeight: 24,
  },
  heBody: {
    fontFamily: 'Heebo_400Regular',
    fontSize: 16,
    lineHeight: 24,
  },
  heBodyStrong: {
    fontFamily: 'Heebo_700Bold',
    fontSize: 16,
    lineHeight: 24,
  },
  heButton: {
    fontFamily: 'Heebo_700Bold',
    fontSize: 18,
    lineHeight: 22,
  },
  heSmall: {
    fontFamily: 'Heebo_500Medium',
    fontSize: 14,
    lineHeight: 20,
  },
  heCaption: {
    fontFamily: 'Heebo_500Medium',
    fontSize: 12,
    lineHeight: 16,
  },
  // Stat numbers (Lesson Complete, Profile); add `fontVariant: ['tabular-nums']` where digits must align.
  heNumber: {
    fontFamily: 'Heebo_700Bold',
    fontSize: 32,
    lineHeight: 40,
  },
  // The Hebrew prompt of an exercise.
  hePrompt: {
    fontFamily: 'Heebo_700Bold',
    fontSize: 20,
    lineHeight: 28,
  },

  // Arabic content styles (§3.2); line height stays ≥ 1.8× for vowelled text. Noto Sans Arabic sets about 10% wider than
  // Noto Naskh at one size (measured on course sentences, 2026-12-19), so each size is 0.9 of the Naskh one: a line holds
  // as many words as before.
  arS: {
    fontFamily: 'NotoSansArabic_500Medium',
    fontSize: 20,
    lineHeight: 36,
  },
  arM: {
    fontFamily: 'NotoSansArabic_500Medium',
    fontSize: 24,
    lineHeight: 44,
  },
  arL: {
    fontFamily: 'NotoSansArabic_500Medium',
    fontSize: 32,
    lineHeight: 58,
  },
  arXL: {
    fontFamily: 'NotoSansArabic_500Medium',
    fontSize: 42,
    lineHeight: 76,
  },
  arHero: {
    fontFamily: 'NotoSansArabic_500Medium',
    fontSize: 60,
    lineHeight: 108,
  },

  // Transliteration styles (stacked below Arabic)
  trS: {
    fontFamily: 'Heebo_500Medium',
    fontSize: 13,
    lineHeight: 22,
  },
  trM: {
    fontFamily: 'Heebo_500Medium',
    fontSize: 15,
    lineHeight: 24,
  },
  trL: {
    fontFamily: 'Heebo_500Medium',
    fontSize: 18,
    lineHeight: 28,
  },
} as const satisfies Record<string, TypeStyle>;

// Font families (§3.1). Names match the expo-google-fonts exports.
export const fonts = {
  fontUi: {
    400: 'Heebo_400Regular',
    500: 'Heebo_500Medium',
    600: 'Heebo_700Bold',
    700: 'Heebo_700Bold',
    800: 'Heebo_800ExtraBold',
    900: 'Heebo_800ExtraBold',
  } as const,
  fontAr: {
    500: 'NotoSansArabic_500Medium',
    700: 'NotoSansArabic_700Bold',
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
