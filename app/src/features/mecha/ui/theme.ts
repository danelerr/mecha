import { createMMKV } from 'react-native-mmkv'
import { Uniwind, useUniwind } from 'uniwind'

// Two palettes for the same glass design. Light: a lavender field with frosted white cards, navy ink and one
// violet for what is chosen or pressed, after the "Stock Trading app – Glassmorphism" community file. Dark: the
// same field at night, a deep indigo with violet and blue light pooling in it and smoked glass cards. Red marks
// liquidation only, in both.
//
// Contrast is measured where the text actually sits, including the chart's notes over the red wash under the
// liquidation line. Light: accent 5.0:1 and liq 5.1:1 there, "Liquidation" 5.4:1; steel 5.3:1 and ink 10.9:1 on
// #E4E4FF; edge 3.3:1 for outlines; white on the violet fill 6.0:1 and on the liq fill 5.8:1. Dark, on #0E0B1F:
// ink 16.6:1, steel 7.6:1, accent 7.2:1, liq 6.9:1, up 11.0:1, and the notes 5.8–6.0:1 over the wash. The
// fills are the same in both themes. Candles only need 3:1 against the field, which is why nothing is drawn
// under them.
//
// `violet` and `liqFill` are fills under white text; `accent` and `liq` are those hues as text and lines.
export type Palette = {
  scheme: 'light' | 'dark'
  bg: string
  text: string
  steel: string
  violet: string
  accent: string
  chart: string
  white: string
  surface: string
  surfaceSoft: string
  glass: string
  glassEdge: string
  rule: string
  edge: string
  liq: string
  liqFill: string
  liqWash: string
  liqFlash: string
  liqTint: string
  violetTint: string
  up: string
  upWash: string
  touchGlow: string
  disabledFill: string
  dotIdle: string
  tabBar: string
  topBarEdge: string
  blurTint: 'light' | 'dark'
  backdrop: { glow: string; violet: string; blue: string; poolOpacity: number }
  paint: { body: [string, string]; glow: string; tint: string; rim: [string, string, string, string]; inner: string }
}

export const LIGHT: Palette = {
  scheme: 'light',
  bg: '#E9E8FF',
  text: '#03314B',
  steel: '#5B5B71',
  violet: '#6C47D6',
  accent: '#5B36C9',
  chart: '#8863E4',
  white: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceSoft: 'rgba(255, 255, 255, 0.75)',
  glass: 'rgba(255, 255, 255, 0.6)',
  glassEdge: 'rgba(255, 255, 255, 0.85)',
  rule: 'rgba(255, 255, 255, 0.9)',
  edge: '#747C99',
  liq: '#A31F1F',
  liqFill: '#C42525',
  liqWash: 'rgba(196, 37, 37, 0.08)',
  liqFlash: 'rgba(196, 37, 37, 0.28)',
  liqTint: 'rgba(196, 37, 37, 0.10)',
  violetTint: 'rgba(108, 71, 214, 0.12)',
  up: '#05663F',
  upWash: 'rgba(15, 194, 131, 0.16)',
  touchGlow: 'rgba(196, 37, 37, 0.7)',
  disabledFill: 'rgba(108, 71, 214, 0.35)',
  dotIdle: 'rgba(108, 71, 214, 0.3)',
  tabBar: 'rgba(255, 255, 255, 0.85)',
  topBarEdge: 'rgba(255, 255, 255, 0.9)',
  blurTint: 'light',
  backdrop: { glow: '#FCFAFF', violet: '#D8CBFF', blue: '#D3E0FF', poolOpacity: 0.9 },
  paint: {
    body: ['rgba(255, 255, 255, 0.80)', 'rgba(255, 255, 255, 0.50)'],
    glow: 'rgba(255, 255, 255, 0.6)',
    tint: 'rgba(136, 99, 228, 0.08)',
    rim: ['rgba(255, 255, 255, 1)', 'rgba(255, 255, 255, 0.35)', 'rgba(255, 255, 255, 0.2)', 'rgba(255, 255, 255, 0.95)'],
    inner: 'rgba(255, 255, 255, 0.7)',
  },
}

export const DARK: Palette = {
  scheme: 'dark',
  bg: '#0E0B1F',
  text: '#EDEAFF',
  steel: '#A6A2C4',
  violet: '#6C47D6',
  accent: '#A88BFF',
  chart: '#9F85F7',
  white: '#FFFFFF',
  surface: '#272148',
  surfaceSoft: 'rgba(255, 255, 255, 0.08)',
  glass: 'rgba(255, 255, 255, 0.07)',
  glassEdge: 'rgba(255, 255, 255, 0.16)',
  rule: 'rgba(255, 255, 255, 0.10)',
  edge: '#6F6A93',
  liq: '#FF6B6B',
  liqFill: '#C42525',
  liqWash: 'rgba(255, 107, 107, 0.10)',
  liqFlash: 'rgba(255, 107, 107, 0.30)',
  liqTint: 'rgba(255, 107, 107, 0.14)',
  violetTint: 'rgba(168, 139, 255, 0.16)',
  up: '#4ADE9B',
  upWash: 'rgba(74, 222, 155, 0.14)',
  touchGlow: 'rgba(255, 107, 107, 0.8)',
  disabledFill: 'rgba(108, 71, 214, 0.35)',
  dotIdle: 'rgba(168, 139, 255, 0.3)',
  tabBar: 'rgba(22, 18, 44, 0.88)',
  topBarEdge: 'rgba(255, 255, 255, 0.08)',
  blurTint: 'dark',
  backdrop: { glow: '#2B2363', violet: '#3D2794', blue: '#16306E', poolOpacity: 0.8 },
  paint: {
    body: ['rgba(255, 255, 255, 0.11)', 'rgba(255, 255, 255, 0.04)'],
    glow: 'rgba(255, 255, 255, 0.07)',
    tint: 'rgba(136, 99, 228, 0.16)',
    rim: ['rgba(255, 255, 255, 0.34)', 'rgba(255, 255, 255, 0.08)', 'rgba(255, 255, 255, 0.05)', 'rgba(255, 255, 255, 0.22)'],
    inner: 'rgba(255, 255, 255, 0.14)',
  },
}

// The palette for the current theme. Components read colors through this hook, not from a module constant, so
// the React Compiler sees the theme as an input and repaints when it changes.
export function usePalette(): Palette {
  const { theme } = useUniwind()
  return theme === 'dark' ? DARK : LIGHT
}

// The choice is kept on the phone. Until someone picks, the app follows the system's light or dark setting.
const prefs = createMMKV({ id: 'mecha-prefs' })

export function initTheme() {
  const saved = prefs.getString('theme')
  Uniwind.setTheme(saved === 'dark' || saved === 'light' ? saved : 'system')
}

export function setScheme(scheme: 'light' | 'dark') {
  prefs.set('theme', scheme)
  Uniwind.setTheme(scheme)
}
