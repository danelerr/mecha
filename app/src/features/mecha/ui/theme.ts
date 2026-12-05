import { Appearance, useColorScheme } from 'react-native'

import { storage } from '@/features/mecha/data-access/storage'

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

export function usePalette(): Palette {
  return useColorScheme() === 'dark' ? DARK : LIGHT
}

// Until someone picks a theme, the app follows the system's.
export function initTheme() {
  const saved = storage.getString('theme')
  if (saved === 'dark' || saved === 'light') Appearance.setColorScheme(saved)
}

export function setScheme(scheme: 'light' | 'dark') {
  storage.set('theme', scheme)
  Appearance.setColorScheme(scheme)
}
