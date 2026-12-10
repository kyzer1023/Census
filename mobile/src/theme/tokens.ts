// Census design tokens: dark (Midnight) and light (Paper).
// Rule: up = bought/rising (green), down = sold/falling (red), always with a +/− sign.
// accent is ONLY for buttons, selected tabs and links, never for up/down.
export const dark = {
  bg: '#0A0F1A', surface: '#121A2B', surface2: '#1A2438', border: '#26324A',
  text: '#EEF2F8', muted: '#9AA6BC',
  accent: '#4C8DFF', accentText: '#9CC2FF', link: '#8FB8FF', onAccent: '#0A0F1A', accentTint: 'rgba(76,141,255,0.16)',
  up: '#4ADE80', upFill: '#4ADE80', upTint: 'rgba(74,222,128,0.12)',
  down: '#FF6B6B', downFill: '#FF6B6B', downTint: 'rgba(255,107,107,0.14)',
  neutral: '#4A5670', series: ['#4C8DFF', '#8FB8FF', '#C9DCFF', '#3A4864'],
};
export const light: typeof dark = {
  bg: '#F5F5F7', surface: '#FFFFFF', surface2: '#EBEBF0', border: '#DCDCE3',
  text: '#1D1D1F', muted: '#5F5F66',
  accent: '#0A66C2', accentText: '#0A5DB0', link: '#0A5DB0', onAccent: '#FFFFFF', accentTint: 'rgba(10,102,194,0.10)',
  up: '#06602F', upFill: '#1E8E4E', upTint: 'rgba(30,142,78,0.10)',
  down: '#C62828', downFill: '#D93636', downTint: 'rgba(217,54,54,0.10)',
  neutral: '#B8BBC4', series: ['#0A66C2', '#4C8DFF', '#A8C8F0', '#C7CCD6'],
};
export type Colors = typeof dark;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 };
export const radius = { chip: 999, tile: 12, card: 16, hero: 20 };
export const fonts = {
  display: 'SpaceGrotesk_600SemiBold',
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
};
export const type = {
  largeTitle: { fontFamily: fonts.display, fontSize: 34, lineHeight: 40, letterSpacing: -0.5 },
  heading: { fontFamily: fonts.display, fontSize: 20, lineHeight: 26 },
  figure: { fontFamily: fonts.display, fontSize: 38, lineHeight: 44, letterSpacing: -1 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
};
export const touch = { minHeight: 44 };
