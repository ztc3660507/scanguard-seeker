import { type ComponentProps, useCallback, useEffect, useMemo } from 'react'
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type Insets,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native'
import { AndroidGlassTabs } from 'expo-android-glass-view'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { lightPalette, useAppTheme } from '@/lib/theme'

export const colors = lightPalette

export const attributionLabel = 'Data by CoinGecko API'
export const liquidSpring = { damping: 13, stiffness: 320, mass: 0.75 } as const

export const surfaces = StyleSheet.create({
  card: {
    backgroundColor: lightPalette.cardBg,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: lightPalette.hairline,
    borderTopColor: lightPalette.cardTopBorder,
    boxShadow: lightPalette.cardShadow,
  },
  inset: {
    backgroundColor: lightPalette.insetBg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: lightPalette.hairline,
    borderTopColor: lightPalette.insetTopBorder,
  },
})

function impact(style: Haptics.ImpactFeedbackStyle) {
  Haptics.impactAsync(style).catch(() => {})
}

function pressHaptic() {
  impact(Haptics.ImpactFeedbackStyle.Medium)
}

function confirmHaptic() {
  impact(Haptics.ImpactFeedbackStyle.Heavy)
}

type LiquidSurfaceButtonProps = Omit<ViewProps, 'children' | 'style' | 'hitSlop'> & {
  children: React.ReactNode
  onPress: (event: GestureResponderEvent) => void
  style?: StyleProp<ViewStyle>
  radius?: number
  disabled?: boolean
  hitSlop?: number | Insets | null
  haptic?: Haptics.ImpactFeedbackStyle | false
}

export function LiquidSurfaceButton({
  children,
  onPress,
  style,
  radius = 999,
  disabled = false,
  hitSlop,
  haptic = Haptics.ImpactFeedbackStyle.Heavy,
  onLayout,
  ...props
}: LiquidSurfaceButtonProps) {
  const { colors: themeColors } = useAppTheme()
  const reducedMotion = useReducedMotion()
  const press = useSharedValue(0)
  const leanX = useSharedValue(0)
  const leanY = useSharedValue(0)
  const glowX = useSharedValue(0)
  const glowY = useSharedValue(0)
  const boxW = useSharedValue(0)
  const boxH = useSharedValue(0)
  const activeMode = useSharedValue(0) // 0=none, 1=holdPan, 2=horizPan

  const triggerPress = useCallback(
    (pageX: number, pageY: number, locationX: number, locationY: number) => {
      if (disabled) return
      if (haptic) impact(haptic)
      const synthetic = {
        nativeEvent: { pageX, pageY, locationX, locationY },
      } as GestureResponderEvent
      onPress(synthetic)
    },
    [disabled, haptic, onPress],
  )

  const normalizedHitSlop = hitSlop ?? undefined

  const gesture = useMemo(() => {
    const applyPanUpdate = (tx: number, ty: number, x: number, y: number) => {
      'worklet'
      const nextLeanX = Math.tanh(tx / 29)
      const nextLeanY = Math.tanh(ty / 27)
      leanX.set(nextLeanX)
      leanY.set(nextLeanY)
      glowX.set(x)
      glowY.set(y)
    }

    const holdPan = Gesture.Pan()
      .enabled(!disabled)
      .activateAfterLongPress(130)
      .shouldCancelWhenOutside(false)
      .onTouchesDown((event) => {
        const touch = event.allTouches[0]
        if (!touch) return
        activeMode.set(0)
        glowX.set(touch.x)
        glowY.set(touch.y)
        press.set(withSpring(1, liquidSpring))
        scheduleOnRN(pressHaptic)
      })
      .onTouchesMove((event) => {
        if (activeMode.get() !== 0) return
        const touch = event.allTouches[0]
        if (!touch) return
        glowX.set(touch.x)
        glowY.set(touch.y)
      })
      .onStart((event) => {
        activeMode.set(1)
        press.set(withSpring(1, liquidSpring))
        glowX.set(event.x)
        glowY.set(event.y)
      })
      .onUpdate((event) => {
        applyPanUpdate(event.translationX, event.translationY, event.x, event.y)
      })
      .onEnd((event) => {
        const inside = event.x >= -14 && event.x <= boxW.get() + 14 && event.y >= -14 && event.y <= boxH.get() + 14
        const moved = Math.hypot(event.translationX, event.translationY)
        if (inside && moved < 44) {
          scheduleOnRN(triggerPress, event.absoluteX, event.absoluteY, event.x, event.y)
        }
      })
      .onFinalize(() => {
        if (activeMode.get() !== 2) {
          activeMode.set(0)
          press.set(withSpring(0, liquidSpring))
          leanX.set(withSpring(0, liquidSpring))
          leanY.set(withSpring(0, liquidSpring))
        }
      })

    const horizPan = Gesture.Pan()
      .enabled(!disabled)
      .activeOffsetX([-10, 10])
      .failOffsetY([-10, 10])
      .shouldCancelWhenOutside(false)
      .onStart((event) => {
        activeMode.set(2)
        press.set(withSpring(1, liquidSpring))
        applyPanUpdate(event.translationX, event.translationY, event.x, event.y)
      })
      .onUpdate((event) => {
        applyPanUpdate(event.translationX, event.translationY, event.x, event.y)
      })
      .onEnd((event) => {
        const inside = event.x >= -14 && event.x <= boxW.get() + 14 && event.y >= -14 && event.y <= boxH.get() + 14
        const moved = Math.hypot(event.translationX, event.translationY)
        if (inside && moved < 36) {
          scheduleOnRN(triggerPress, event.absoluteX, event.absoluteY, event.x, event.y)
        }
      })
      .onFinalize(() => {
        if (activeMode.get() === 2) {
          activeMode.set(0)
          press.set(withSpring(0, liquidSpring))
          leanX.set(withSpring(0, liquidSpring))
          leanY.set(withSpring(0, liquidSpring))
        }
      })

    const tap = Gesture.Tap()
      .enabled(!disabled)
      .maxDistance(12)
      .maxDuration(240)
      .onEnd((event, success) => {
        if (success) {
          scheduleOnRN(triggerPress, event.absoluteX, event.absoluteY, event.x, event.y)
        }
      })

    if (normalizedHitSlop !== undefined) {
      holdPan.hitSlop(normalizedHitSlop)
      horizPan.hitSlop(normalizedHitSlop)
      tap.hitSlop(normalizedHitSlop)
    }

    return Gesture.Race(holdPan, horizPan, tap)
  }, [activeMode, boxH, boxW, disabled, glowX, glowY, leanX, leanY, normalizedHitSlop, press, triggerPress])

  const motion = useAnimatedStyle(() => {
    if (reducedMotion) return { transform: [] }
    const horizontal = leanX.get()
    const vertical = leanY.get()
    const swell = 1 + press.get() * 0.035
    return {
      transform: [
        { translateX: horizontal * 4.6 },
        { translateY: vertical * 2.8 },
        { scaleX: swell + Math.abs(horizontal) * 0.024 },
        { scaleY: swell + Math.abs(vertical) * 0.018 - Math.abs(horizontal) * 0.009 },
      ],
    }
  })
  const glow = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, press.get())),
    transform: [{ translateX: glowX.get() - 74 }, { translateY: glowY.get() - 74 }],
  }))

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => triggerPress(0, 0, 0, 0)}
        {...props}
        onLayout={(event) => {
          boxW.set(event.nativeEvent.layout.width)
          boxH.set(event.nativeEvent.layout.height)
          onLayout?.(event)
        }}
        style={[
          styles.surface,
          {
            borderRadius: radius,
            borderColor: themeColors.hairline,
            borderTopColor: themeColors.surfaceTopBorder,
            backgroundColor: themeColors.surfaceBg,
          },
          style,
          disabled && styles.dimmed,
          motion,
        ]}
      >
        <View
          pointerEvents="none"
          style={[styles.sheen, { borderRadius: radius, experimental_backgroundImage: themeColors.sheenGradient }]}
        >
          <Animated.View
            style={[styles.fingerGlow, { experimental_backgroundImage: themeColors.fingerGlowGradient }, glow]}
          />
        </View>
        {children}
      </Animated.View>
    </GestureDetector>
  )
}

export function LiquidInteractiveCard({ style, ...props }: LiquidSurfaceButtonProps) {
  const { surfaces: themeSurfaces } = useAppTheme()
  return <LiquidSurfaceButton radius={24} {...props} style={[themeSurfaces.card, style]} />
}

export function LiquidRow({ style, ...props }: LiquidSurfaceButtonProps) {
  const { surfaces: themeSurfaces } = useAppTheme()
  return <LiquidSurfaceButton radius={15} {...props} style={[themeSurfaces.inset, styles.row, style]} />
}

type PillVariant = keyof typeof lightPalette.pillColors

type PillButtonProps = Pick<
  LiquidSurfaceButtonProps,
  'onPress' | 'disabled' | 'accessibilityLabel' | 'haptic' | 'style'
> & {
  label: string
  icon?: ComponentProps<typeof Ionicons>['name']
  variant?: PillVariant
  busy?: boolean
  selected?: boolean
}

export function PillButton({
  label,
  onPress,
  icon,
  variant = 'blue',
  busy = false,
  disabled = false,
  selected,
  accessibilityLabel,
  haptic,
  style,
}: PillButtonProps) {
  const { colors: themeColors } = useAppTheme()
  const palette = themeColors.pillColors[variant]

  return (
    <LiquidSurfaceButton
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy, disabled: disabled || busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      haptic={haptic}
      style={[styles.pill, { backgroundColor: palette.fill, boxShadow: themeColors.pillShadow }, style]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        icon && <Ionicons name={icon} size={17} color={palette.text} />
      )}
      <Text style={[styles.pillText, { color: palette.text }]}>{label}</Text>
    </LiquidSurfaceButton>
  )
}

export function AttributionPill() {
  const { colors: themeColors } = useAppTheme()
  return (
    <LiquidSurfaceButton
      accessibilityRole="link"
      hitSlop={6}
      onPress={() => WebBrowser.openBrowserAsync('https://www.coingecko.com/en/api')}
      style={[
        styles.attribution,
        { backgroundColor: themeColors.attributionBg, boxShadow: themeColors.attributionShadow },
      ]}
    >
      <Text style={[styles.attributionText, { color: themeColors.link }]}>{attributionLabel}</Text>
      <Ionicons name="open-outline" size={12} color={themeColors.link} />
    </LiquidSurfaceButton>
  )
}

type SegmentedControlProps = {
  segments: readonly { id: string; label: string; accessibilityLabel?: string; nativeID?: string }[]
  selectedIndex: number
  onSelect: (index: number) => void
  nativeLens?: boolean
  frameless?: boolean
}

export function LiquidSegmentedControl(props: SegmentedControlProps) {
  return props.nativeLens && Platform.OS === 'android' ? (
    <NativeSegmentedControl {...props} />
  ) : (
    <AnimatedSegmentedControl {...props} />
  )
}

function NativeSegmentedControl({ segments, selectedIndex, onSelect }: SegmentedControlProps) {
  const { colors: themeColors, isDark } = useAppTheme()
  return (
    <AndroidGlassTabs
      frameless
      theme={isDark ? 'dark' : 'light'}
      accentColor={themeColors.link}
      selectedIndex={selectedIndex}
      onTabSelected={onSelect}
      style={[styles.nativeTrack, segments.length === 2 && styles.twoSegmentTrack]}
    >
      {segments.map((segment, index) => (
        <View
          key={segment.id}
          nativeID={segment.nativeID}
          collapsable={false}
          accessible
          accessibilityRole="tab"
          accessibilityLabel={segment.accessibilityLabel ?? segment.label}
          accessibilityState={{ selected: index === selectedIndex }}
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={() => onSelect(index)}
          style={styles.nativeSegment}
        >
          <Text
            style={[styles.segmentLabel, { color: themeColors.ink }]}
            maxFontSizeMultiplier={1.25}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {segment.label}
          </Text>
        </View>
      ))}
    </AndroidGlassTabs>
  )
}

function AnimatedSegmentedControl({ segments, selectedIndex, onSelect, frameless }: SegmentedControlProps) {
  const { colors: themeColors, isDark } = useAppTheme()
  const count = Math.max(1, segments.length)
  const barWidth = useSharedValue(0)
  const activePos = useSharedValue(selectedIndex)
  const pressing = useSharedValue(0)
  const barLeanX = useSharedValue(0)
  const barLeanY = useSharedValue(0)
  const lastHovered = useSharedValue(selectedIndex)

  useEffect(() => {
    activePos.set(withSpring(selectedIndex, { damping: 17, stiffness: 320, mass: 0.72 }))
  }, [activePos, selectedIndex])

  const commitIndex = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(count - 1, index))
      confirmHaptic()
      if (segments[clamped] && clamped !== selectedIndex) onSelect(clamped)
    },
    [count, onSelect, segments, selectedIndex],
  )

  const gesture = useMemo(() => {
    const padding = 4
    const indexFromX = (x: number) => {
      'worklet'
      const inner = Math.max(1, barWidth.get() - padding * 2)
      const slot = ((x - padding) / inner) * count - 0.5
      return Math.max(0, Math.min(count - 1, slot))
    }

    const scrub = Gesture.Pan()
      .activeOffsetX([-6, 6])
      .failOffsetY([-12, 12])
      .shouldCancelWhenOutside(false)
      .onTouchesDown((e) => {
        const touch = e.allTouches[0]
        if (!touch) return
        pressing.set(withSpring(1, liquidSpring))
        lastHovered.set(Math.round(indexFromX(touch.x)))
        scheduleOnRN(pressHaptic)
      })
      .onUpdate((e) => {
        const pos = indexFromX(e.x)
        activePos.set(pos)
        barLeanX.set(Math.tanh(e.translationX / 78))
        barLeanY.set(Math.tanh(e.translationY / 44))
        const hovered = Math.round(pos)
        if (hovered !== lastHovered.get()) {
          lastHovered.set(hovered)
          scheduleOnRN(pressHaptic)
        }
      })
      .onEnd((e) => {
        const target = Math.round(indexFromX(e.x))
        activePos.set(withSpring(target, { damping: 17, stiffness: 320, mass: 0.72 }))
        scheduleOnRN(commitIndex, target)
      })
      .onFinalize(() => {
        pressing.set(withSpring(0, liquidSpring))
        barLeanX.set(withSpring(0, liquidSpring))
        barLeanY.set(withSpring(0, liquidSpring))
      })

    const tap = Gesture.Tap()
      .maxDistance(12)
      .onEnd((e, success) => {
        if (!success) return
        const target = Math.round(indexFromX(e.x))
        activePos.set(withSpring(target, { damping: 17, stiffness: 320, mass: 0.72 }))
        scheduleOnRN(commitIndex, target)
      })

    return Gesture.Race(scrub, tap)
  }, [activePos, barLeanX, barLeanY, barWidth, commitIndex, count, lastHovered, pressing])

  const trackMotion = useAnimatedStyle(() => {
    const lx = barLeanX.get()
    const ly = barLeanY.get()
    const swell = 1 + pressing.get() * 0.014
    return {
      transform: [
        { translateX: lx * 3.5 },
        { translateY: ly * 2.5 },
        { scaleX: swell + Math.abs(lx) * 0.016 },
        { scaleY: swell + Math.abs(ly) * 0.022 - Math.abs(lx) * 0.008 },
      ],
    }
  })

  const pillStyle = useAnimatedStyle(() => {
    const padding = 4
    const inner = Math.max(0, barWidth.get() - padding * 2)
    const slotW = inner / count
    const swellX = 1 + pressing.get() * 0.06
    const swellY = 1 + pressing.get() * 0.1
    return {
      width: slotW,
      transform: [{ translateX: activePos.get() * slotW }, { scaleX: swellX }, { scaleY: swellY }],
    }
  })

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        onLayout={({ nativeEvent: { layout } }) => barWidth.set(layout.width)}
        style={[
          styles.framelessTrack,
          count === 2 && styles.twoSegmentTrack,
          frameless
            ? { borderWidth: 0 }
            : {
                backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(218,232,248,0.42)',
                borderColor: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.82)',
              },
          trackMotion,
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.framelessIndicator,
            {
              backgroundColor: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.88)',
              borderColor: isDark ? 'rgba(255,255,255,0.28)' : '#FFFFFF',
              boxShadow: isDark ? '0 3px 10px rgba(0,0,0,0.34)' : '0 3px 10px rgba(30,58,108,0.12)',
            },
            pillStyle,
          ]}
        />
        {segments.map((segment, index) => (
          <View
            key={segment.id}
            nativeID={segment.nativeID}
            accessible
            accessibilityRole="tab"
            accessibilityLabel={segment.accessibilityLabel ?? segment.label}
            accessibilityState={{ selected: index === selectedIndex }}
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={() => onSelect(index)}
            style={styles.framelessSegment}
          >
            <Text
              style={[styles.segmentLabel, { color: index === selectedIndex ? themeColors.link : themeColors.ink }]}
              maxFontSizeMultiplier={1.25}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {segment.label}
            </Text>
          </View>
        ))}
      </Animated.View>
    </GestureDetector>
  )
}

const styles = StyleSheet.create({
  surface: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  sheen: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
  },
  fingerGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 148,
    height: 148,
  },
  row: { paddingHorizontal: 10 },
  pill: {
    minHeight: 44,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  pillText: { flexShrink: 1, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  dimmed: { opacity: 0.65 },
  attribution: {
    alignSelf: 'flex-start',
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  attributionText: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  framelessTrack: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 384,
    height: 48,
    padding: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'visible',
  },
  twoSegmentTrack: {
    maxWidth: 264,
  },
  nativeTrack: { alignSelf: 'center', width: '100%', maxWidth: 384, height: 48, overflow: 'visible' },
  nativeSegment: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  framelessIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  framelessSegment: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segmentLabel: { fontSize: 13, fontWeight: '700', textAlign: 'center', includeFontPadding: false },
})
