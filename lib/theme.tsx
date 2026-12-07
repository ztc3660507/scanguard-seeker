import AsyncStorage from '@react-native-async-storage/async-storage'
import { requireNativeModule } from 'expo'
import * as Haptics from 'expo-haptics'
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  startTransition,
} from 'react'
import { AccessibilityInfo, Dimensions, Platform, StyleSheet, useColorScheme } from 'react-native'

export const themePreferences = ['system', 'light', 'dark'] as const
export type ThemePreference = (typeof themePreferences)[number]
export type ResolvedTheme = 'light' | 'dark'
export type RevealOrigin = { x: number; y: number } | { nativeID: string }

const themeStorageKey = '@scanguard_theme_v1'

type RevealNativeModule = {
  captureThemeSnapshot?: (originNativeId: string | null) => Promise<boolean>
  playCircularReveal?: (xDp: number, yDp: number, durationMs: number, contract: boolean) => Promise<boolean>
}

function getRevealModule(): RevealNativeModule | null {
  if (Platform.OS !== 'android') return null
  try {
    return requireNativeModule<RevealNativeModule>('ExpoAndroidGlassView')
  } catch {
    return null
  }
}

export interface AppPalette {
  canvas: string
  sky: string
  white: string
  tile: string
  ink: string
  muted: string
  hairline: string
  blue: string
  link: string
  green: string
  red: string
  cardBg: string
  cardTopBorder: string
  cardShadow: string
  insetBg: string
  insetTopBorder: string
  surfaceBg: string
  surfaceTopBorder: string
  sheenGradient: string
  fingerGlowGradient: string
  attributionBg: string
  attributionShadow: string
  segmentSurfaceBg: string
  segmentTrackBg: string
  segmentTrackGradient: string
  brandMarkBg: string
  seekerTagBg: string
  seekerTagText: string
  blueTileBg: string
  mintTileBg: string
  seekerPanelBg: string
  errorCardBg: string
  chevron: string
  ambientGradient: string
  heroBg: string
  heroGradient: readonly [string, string, string]
  heroOverlay: readonly [string, string]
  positive: string
  dialBg: string
  pressureTrackBg: string
  receiptBg: string
  pillShadow: string
  pillColors: {
    blue: { fill: string; text: string }
    ink: { fill: string; text: string }
    green: { fill: string; text: string }
    white: { fill: string; text: string }
    soft: { fill: string; text: string }
    quiet: { fill: string; text: string }
    danger: { fill: string; text: string }
  }
  quickTokenColors: readonly { fill: string; text: string }[]
  verdictThemes: {
    SAFE: { accent: string; fill: string; track: string; text: string }
    CAUTION: { accent: string; fill: string; track: string; text: string }
    DANGER: { accent: string; fill: string; track: string; text: string }
  }
  screenGlass: {
    backdropSource: 'screen'
    theme: ResolvedTheme
    glassEffectStyle: 'clear'
    tintColor: string
    blurRadius: number
    refraction: true
    fallbackColor: string
  }
  segmentedGlass: {
    theme: ResolvedTheme
    glassEffectStyle: 'clear'
    tintColor: string
    blurRadius: number
    refraction: true
    accentColor: string
    fallbackColor: string
  }
}

export const lightPalette: AppPalette = {
  canvas: '#F2F2F7',
  sky: '#EAF3FF',
  white: '#FFFFFF',
  tile: '#F5F5F7',
  ink: '#1D1D1F',
  muted: '#373743',
  hairline: 'rgba(27,46,82,0.09)',
  blue: '#007AFF',
  link: '#093B70',
  green: '#087354',
  red: '#912631',
  cardBg: 'rgba(255,255,255,0.78)',
  cardTopBorder: 'rgba(255,255,255,0.97)',
  cardShadow: '0 4px 14px rgba(42,62,108,0.09)',
  insetBg: 'rgba(230,240,252,0.48)',
  insetTopBorder: '#FFFFFF',
  surfaceBg: 'rgba(250,253,255,0.74)',
  surfaceTopBorder: 'rgba(255,255,255,0.9)',
  sheenGradient: 'linear-gradient(165deg, rgba(255,255,255,0.19), rgba(255,255,255,0) 55%)',
  fingerGlowGradient:
    'radial-gradient(circle closest-side, rgba(255,255,255,0.32), rgba(255,255,255,0.09) 56%, transparent)',
  attributionBg: 'rgba(234,245,255,0.72)',
  attributionShadow: '0 2px 7px rgba(39,62,104,0.08)',
  segmentSurfaceBg: '#F8FBFF',
  segmentTrackBg: '#E6ECFA',
  segmentTrackGradient: 'linear-gradient(105deg, #DCEAFB, #E5F5F3 55%, #E6E6FB)',
  brandMarkBg: '#086D61',
  seekerTagBg: '#E1F5EC',
  seekerTagText: '#105143',
  blueTileBg: '#EAF3FF',
  mintTileBg: '#D9F6E7',
  seekerPanelBg: '#ECFDF5',
  errorCardBg: '#FEF2F2',
  chevron: '#8E8E93',
  ambientGradient: [
    'radial-gradient(ellipse 85% 43% at 13% 5%, rgba(160,208,255,0.66), rgba(202,228,255,0.26) 56%, transparent)',
    'radial-gradient(ellipse 66% 35% at 94% 11%, rgba(170,239,224,0.57), transparent)',
    'radial-gradient(ellipse 72% 31% at 18% 98%, rgba(167,227,248,0.68), transparent)',
    'radial-gradient(ellipse 69% 36% at 93% 96%, rgba(194,185,252,0.61), transparent)',
  ].join(', '),
  heroBg: '#104578',
  heroGradient: ['#067A59', '#0371AB', '#1E55C8'],
  heroOverlay: ['rgba(3,44,58,0.26)', 'rgba(3,44,58,0)'],
  positive: '#085E42',
  dialBg: 'rgba(255,255,255,0.74)',
  pressureTrackBg: '#E5E5EA',
  receiptBg: '#EAF3FF',
  pillShadow: '0 3px 9px rgba(35,62,106,0.11)',
  pillColors: {
    blue: { fill: 'rgba(170,214,255,0.88)', text: '#092E5E' },
    ink: { fill: 'rgba(14,27,47,0.96)', text: '#FFFFFF' },
    green: { fill: 'rgba(171,238,200,0.85)', text: '#143B2C' },
    white: { fill: 'rgba(255,255,255,0.88)', text: '#073F49' },
    soft: { fill: 'rgba(225,241,255,0.83)', text: '#093B70' },
    quiet: { fill: 'rgba(237,242,249,0.72)', text: '#1D1D1F' },
    danger: { fill: 'rgba(255,231,233,0.82)', text: '#852333' },
  },
  quickTokenColors: [
    { fill: '#E9F8F1', text: '#0A563C' },
    { fill: '#FFF1E3', text: '#753709' },
    { fill: '#EAF3FF', text: '#19477E' },
    { fill: '#F1EDFF', text: '#4A367F' },
  ],
  verdictThemes: {
    SAFE: { accent: '#059669', fill: '#ECFDF5', track: '#A7E8D0', text: '#065541' },
    CAUTION: { accent: '#D97706', fill: '#FFFBEB', track: '#F7DEAA', text: '#6D4316' },
    DANGER: { accent: '#DC2626', fill: '#FEF2F2', track: '#F5C2C2', text: '#8D232A' },
  },
  screenGlass: {
    backdropSource: 'screen',
    theme: 'light',
    glassEffectStyle: 'clear',
    tintColor: 'rgba(255,255,255,0.06)',
    blurRadius: 2.0,
    refraction: true,
    fallbackColor: 'rgba(255,255,255,0.42)',
  },
  segmentedGlass: {
    theme: 'light',
    glassEffectStyle: 'clear',
    tintColor: 'rgba(255,255,255,0.14)',
    blurRadius: 2.2,
    refraction: true,
    accentColor: '#093B70',
    fallbackColor: 'rgba(244,248,255,0.88)',
  },
}

export const darkPalette: AppPalette = {
  canvas: '#090B10',
  sky: 'rgba(56,152,255,0.16)',
  white: '#FFFFFF',
  tile: 'rgba(30,36,52,0.76)',
  ink: '#F5F7FA',
  muted: '#A4AEBF',
  hairline: 'rgba(255,255,255,0.10)',
  blue: '#4DA3FF',
  link: '#7CC0FF',
  green: '#34D399',
  red: '#F87171',
  cardBg: 'rgba(22,26,37,0.82)',
  cardTopBorder: 'rgba(255,255,255,0.18)',
  cardShadow: '0 8px 24px rgba(0,0,0,0.42)',
  insetBg: 'rgba(14,18,28,0.76)',
  insetTopBorder: 'rgba(255,255,255,0.12)',
  surfaceBg: 'rgba(28,34,48,0.78)',
  surfaceTopBorder: 'rgba(255,255,255,0.18)',
  sheenGradient: 'linear-gradient(165deg, rgba(255,255,255,0.14), rgba(255,255,255,0) 58%)',
  fingerGlowGradient:
    'radial-gradient(circle closest-side, rgba(185,222,255,0.24), rgba(145,198,255,0.07) 56%, transparent)',
  attributionBg: 'rgba(42,68,108,0.42)',
  attributionShadow: '0 4px 12px rgba(0,0,0,0.34)',
  segmentSurfaceBg: '#131722',
  segmentTrackBg: '#1B2233',
  segmentTrackGradient: 'linear-gradient(105deg, #182740, #162B31 55%, #231F3D)',
  brandMarkBg: '#0E9F84',
  seekerTagBg: 'rgba(16,185,129,0.22)',
  seekerTagText: '#6EE7B7',
  blueTileBg: 'rgba(56,152,255,0.18)',
  mintTileBg: 'rgba(16,185,129,0.20)',
  seekerPanelBg: 'rgba(16,185,129,0.14)',
  errorCardBg: 'rgba(220,38,38,0.18)',
  chevron: '#7C879C',
  ambientGradient: [
    'radial-gradient(ellipse 85% 44% at 15% 5%, rgba(28,102,218,0.42), rgba(20,58,132,0.16) 56%, transparent)',
    'radial-gradient(ellipse 68% 36% at 92% 11%, rgba(16,174,142,0.34), transparent)',
    'radial-gradient(ellipse 74% 33% at 18% 98%, rgba(22,130,196,0.36), transparent)',
    'radial-gradient(ellipse 70% 37% at 92% 96%, rgba(108,76,220,0.34), transparent)',
  ].join(', '),
  heroBg: '#0B2E52',
  heroGradient: ['#066B53', '#045E92', '#2448B5'],
  heroOverlay: ['rgba(3,18,34,0.32)', 'rgba(3,18,34,0)'],
  positive: '#34D399',
  dialBg: 'rgba(14,18,28,0.72)',
  pressureTrackBg: 'rgba(255,255,255,0.14)',
  receiptBg: 'rgba(56,152,255,0.16)',
  pillShadow: '0 4px 14px rgba(0,0,0,0.34)',
  pillColors: {
    blue: { fill: 'rgba(56,152,255,0.28)', text: '#BFE0FF' },
    ink: { fill: 'rgba(235,244,255,0.92)', text: '#0B1324' },
    green: { fill: 'rgba(16,185,129,0.28)', text: '#A7F3D0' },
    white: { fill: 'rgba(255,255,255,0.92)', text: '#063A44' },
    soft: { fill: 'rgba(56,152,255,0.20)', text: '#99CEFF' },
    quiet: { fill: 'rgba(255,255,255,0.10)', text: '#EEF2F8' },
    danger: { fill: 'rgba(239,68,68,0.22)', text: '#FCA5A5' },
  },
  quickTokenColors: [
    { fill: 'rgba(16,185,129,0.20)', text: '#6EE7B7' },
    { fill: 'rgba(245,158,11,0.20)', text: '#FCD34D' },
    { fill: 'rgba(56,152,255,0.22)', text: '#93C5FD' },
    { fill: 'rgba(139,92,246,0.24)', text: '#C4B5FD' },
  ],
  verdictThemes: {
    SAFE: { accent: '#34D399', fill: 'rgba(16,185,129,0.15)', track: 'rgba(52,211,153,0.28)', text: '#6EE7B7' },
    CAUTION: { accent: '#FBBF24', fill: 'rgba(245,158,11,0.16)', track: 'rgba(251,191,36,0.28)', text: '#FDE68A' },
    DANGER: { accent: '#F87171', fill: 'rgba(239,68,68,0.18)', track: 'rgba(248,113,113,0.30)', text: '#FCA5A5' },
  },
  screenGlass: {
    backdropSource: 'screen',
    theme: 'dark',
    glassEffectStyle: 'clear',
    tintColor: 'rgba(14,20,34,0.22)',
    blurRadius: 2.2,
    refraction: true,
    fallbackColor: 'rgba(18,24,36,0.68)',
  },
  segmentedGlass: {
    theme: 'dark',
    glassEffectStyle: 'clear',
    tintColor: 'rgba(255,255,255,0.08)',
    blurRadius: 2.2,
    refraction: true,
    accentColor: '#7CC0FF',
    fallbackColor: 'rgba(24,30,44,0.88)',
  },
}

type ThemeContextValue = {
  preference: ThemePreference
  resolvedTheme: ResolvedTheme
  isDark: boolean
  colors: AppPalette
  surfaces: {
    card: {
      backgroundColor: string
      borderRadius: number
      borderWidth: number
      borderColor: string
      borderTopColor: string
      boxShadow: string
    }
    inset: {
      backgroundColor: string
      borderWidth: number
      borderColor: string
      borderTopColor: string
    }
  }
  setPreference: (next: ThemePreference, origin?: RevealOrigin) => void
  toggleQuickTheme: (origin?: RevealOrigin) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)
const BackgroundThemeContext = createContext<ThemeContextValue | null>(null)

export function ThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme()
  const [preference, setPreferenceState] = useState<ThemePreference>('system')
  const userSelected = useRef(false)
  const reducedMotionRef = useRef(false)
  const currentTheme = useRef<ThemeContextValue | null>(null)
  const capturing = useRef(false)
  const [reveal, setReveal] = useState<{
    previous: ThemeContextValue
    play: () => Promise<boolean>
  } | null>(null)

  useLayoutEffect(() => {
    if (!reveal) return
    const frame = requestAnimationFrame(() => {
      void reveal
        .play()
        .catch(() => false)
        .finally(() => {
          capturing.current = false
          startTransition(() => setReveal((active) => (active === reveal ? null : active)))
        })
    })
    return () => cancelAnimationFrame(frame)
  }, [reveal])

  useEffect(() => {
    let active = true
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) reducedMotionRef.current = enabled
      })
      .catch(() => {})
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reducedMotionRef.current = enabled
    })
    return () => {
      active = false
      sub.remove()
    }
  }, [])

  useEffect(() => {
    let active = true
    AsyncStorage.getItem(themeStorageKey)
      .then((stored) => {
        if (!active || userSelected.current) return
        if (stored === 'system' || stored === 'light' || stored === 'dark') {
          setPreferenceState(stored)
        }
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  const resolvedTheme: ResolvedTheme =
    preference === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : preference
  const isDark = resolvedTheme === 'dark'
  const palette = isDark ? darkPalette : lightPalette

  const applyWithTelegramReveal = useCallback(
    async (nextPref: ThemePreference, origin?: RevealOrigin) => {
      const nextResolved: ResolvedTheme =
        nextPref === 'system' ? (systemScheme === 'dark' ? 'dark' : 'light') : nextPref

      if (capturing.current) return
      userSelected.current = true
      AsyncStorage.setItem(themeStorageKey, nextPref).catch(() => {})

      if (nextResolved === resolvedTheme) {
        setPreferenceState(nextPref)
        return
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})

      const nativeReveal = getRevealModule()
      const reduced = reducedMotionRef.current
      const previous = currentTheme.current

      if (
        Platform.OS === 'android' &&
        !reduced &&
        previous &&
        nativeReveal?.captureThemeSnapshot &&
        nativeReveal?.playCircularReveal
      ) {
        capturing.current = true
        try {
          const originNativeId = origin && 'nativeID' in origin ? origin.nativeID : null
          const captured = await nativeReveal.captureThemeSnapshot(originNativeId)
          if (captured) {
            const win = Dimensions.get('window')
            const point = origin && 'x' in origin ? origin : undefined
            const x = point?.x ?? win.width / 2
            const y = point?.y ?? win.height * 0.25
            const play = nativeReveal.playCircularReveal
            setReveal({
              previous,
              play: () => play(x, y, 600, false),
            })
            setPreferenceState(nextPref)
            return
          }
        } catch {
          // Fall back to direct state update.
        }
        capturing.current = false
      }

      setPreferenceState(nextPref)
    },
    [resolvedTheme, systemScheme],
  )

  const setPreference = useCallback(
    (next: ThemePreference, origin?: RevealOrigin) => {
      void applyWithTelegramReveal(next, origin)
    },
    [applyWithTelegramReveal],
  )

  const toggleQuickTheme = useCallback(
    (origin?: RevealOrigin) => {
      const next: ThemePreference = isDark ? 'light' : 'dark'
      void applyWithTelegramReveal(next, origin)
    },
    [applyWithTelegramReveal, isDark],
  )

  const surfaces = useMemo(
    () => ({
      card: {
        backgroundColor: palette.cardBg,
        borderRadius: 24,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.hairline,
        borderTopColor: palette.cardTopBorder,
        boxShadow: palette.cardShadow,
      },
      inset: {
        backgroundColor: palette.insetBg,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: palette.hairline,
        borderTopColor: palette.insetTopBorder,
      },
    }),
    [palette],
  )

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme,
      isDark,
      colors: palette,
      surfaces,
      setPreference,
      toggleQuickTheme,
    }),
    [isDark, palette, preference, resolvedTheme, setPreference, surfaces, toggleQuickTheme],
  )

  useLayoutEffect(() => {
    currentTheme.current = value
  }, [value])

  return (
    <ThemeContext.Provider value={value}>
      <BackgroundThemeContext.Provider value={reveal?.previous ?? value}>{children}</BackgroundThemeContext.Provider>
    </ThemeContext.Provider>
  )
}

export function useBackgroundTheme() {
  const theme = useContext(BackgroundThemeContext)
  if (!theme) throw new Error('useBackgroundTheme must be used inside ThemeProvider')
  return theme
}

export function TabThemeProvider({ value, children }: PropsWithChildren<{ value: ThemeContextValue }>) {
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useAppTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useAppTheme must be used inside ThemeProvider')
  return ctx
}
