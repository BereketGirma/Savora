/**
 * Color tokens. Components reference semantic tokens (`colors.text`, `colors.accent`),
 * never raw palette values, so a dark theme can be added later by swapping this map.
 * Text/background pairs below meet WCAG AA (4.5:1) contrast on `surface` and `background`.
 */
export const palette = {
  purple50: '#F5F3FF',
  purple100: '#EDE9FE',
  purple200: '#DDD6FE',
  purple500: '#8B5CF6',
  purple600: '#7C3AED',
  purple700: '#6D28D9',
  purple800: '#5B21B6',
  neutral0: '#FFFFFF',
  neutral50: '#F8F8FB',
  neutral100: '#F1F1F5',
  neutral200: '#E4E4EB',
  neutral500: '#6B6B7B',
  neutral600: '#52525E',
  neutral900: '#17171F',
  green50: '#ECFDF5',
  green700: '#047857',
  red50: '#FEF2F2',
  red700: '#B91C1C',
  amber50: '#FFFBEB',
  amber200: '#FDE68A',
  amber800: '#92400E',
} as const;

export const colors = {
  background: palette.neutral50,
  surface: palette.neutral0,
  surfaceMuted: palette.neutral100,
  border: palette.neutral200,

  text: palette.neutral900,
  textSecondary: palette.neutral600,
  textMuted: palette.neutral500,
  textOnAccent: palette.neutral0,

  accent: palette.purple700,
  accentPressed: palette.purple800,
  accentSoft: palette.purple100,
  accentSubtle: palette.purple50,
  accentTrack: palette.purple200,

  positive: palette.green700,
  positiveSoft: palette.green50,
  negative: palette.red700,
  negativeSoft: palette.red50,

  /** Used exclusively to flag demo / sample data so it is never mistaken for real data. */
  demo: palette.amber800,
  demoSoft: palette.amber50,
  demoBorder: palette.amber200,
} as const;

export type ColorToken = keyof typeof colors;
