import { type ComponentProps, useEffect, useRef } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { AndroidGlassView, GlassBackdropSource } from 'expo-android-glass-view'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

export const colors = {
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
} as const

export const attributionLabel = 'Data by CoinGecko API'
export const liquidSpring = { damping: 13, stiffness: 320, mass: 0.75 } as const

export const surfaces = StyleSheet.create({
  card: {
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderTopColor: 'rgba(255,255,255,0.97)',
    boxShadow: '0 4px 14px rgba(42,62,108,0.09)',
  },
  inset: {
    backgroundColor: 'rgba(230,240,252,0.48)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderTopColor: colors.white,
  },
})

const pillColors = {
  blue: { fill: 'rgba(170,214,255,0.88)', text: '#092E5E' },
  ink: { fill: 'rgba(14,27,47,0.96)', text: colors.white },
  green: { fill: 'rgba(171,238,200,0.85)', text: '#143B2C' },
  white: { fill: 'rgba(255,255,255,0.88)', text: '#073F49' },
  soft: { fill: 'rgba(225,241,255,0.83)', text: colors.link },
  quiet: { fill: 'rgba(237,242,249,0.72)', text: colors.ink },
  danger: { fill: 'rgba(255,231,233,0.82)', text: '#852333' },
} as const

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

function impact(style: Haptics.ImpactFeedbackStyle) {
  Haptics.impactAsync(style).catch(() => {})
}

function pressHaptic() {
  impact(Haptics.ImpactFeedbackStyle.Medium)
}

function confirmHaptic() {
  impact(Haptics.ImpactFeedbackStyle.Heavy)
}

type LiquidSurfaceButtonProps = Omit<PressableProps, 'children' | 'style' | 'onPress'> & {
  children: React.ReactNode
  onPress: () => void
  style?: StyleProp<ViewStyle>
  radius?: number
  haptic?: Haptics.ImpactFeedbackStyle | false
}

export function LiquidSurfaceButton({
  children,
  onPress,
  style,
  radius = 999,
  disabled,
  haptic = Haptics.ImpactFeedbackStyle.Heavy,
  ...props
}: LiquidSurfaceButtonProps) {
  const reducedMotion = useReducedMotion()
  const origin = useRef<{ pageX: number; pageY: number; localX: number; localY: number } | null>(null)
  const press = useSharedValue(0)
  const leanX = useSharedValue(0)
  const leanY = useSharedValue(0)
  const glowX = useSharedValue(0)
  const glowY = useSharedValue(0)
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
    transform: [{ translateX: glowX.get() - 52 }, { translateY: glowY.get() - 52 }],
  }))

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      cancelable
      disabled={disabled}
      onPressIn={({ nativeEvent }) => {
        const { locationX, locationY, pageX, pageY } = nativeEvent
        origin.current = { localX: locationX, localY: locationY, pageX, pageY }
        glowX.set(locationX)
        glowY.set(locationY)
        press.set(withSpring(1, liquidSpring))
        pressHaptic()
      }}
      onTouchMove={({ nativeEvent }) => {
        const start = origin.current
        if (!start || nativeEvent.touches.length !== 1) return
        const dx = nativeEvent.pageX - start.pageX
        const dy = nativeEvent.pageY - start.pageY
        leanX.set(Math.tanh(dx / 29))
        leanY.set(Math.tanh(dy / 27))
        glowX.set(start.localX + dx)
        glowY.set(start.localY + dy)
      }}
      onPressOut={() => {
        origin.current = null
        press.set(withSpring(0, liquidSpring))
        leanX.set(withSpring(0, liquidSpring))
        leanY.set(withSpring(0, liquidSpring))
      }}
      onPress={() => {
        if (haptic) impact(haptic)
        onPress()
      }}
      style={[styles.surface, { borderRadius: radius }, style, disabled && styles.dimmed, motion]}
    >
      <View pointerEvents="none" style={[styles.sheen, { borderRadius: radius }]}>
        <Animated.View style={[styles.fingerGlow, glow]} />
      </View>
      {children}
    </AnimatedPressable>
  )
}

export function LiquidInteractiveCard({ style, ...props }: LiquidSurfaceButtonProps) {
  return <LiquidSurfaceButton radius={24} {...props} style={[surfaces.card, style]} />
}

export function LiquidRow({ style, ...props }: LiquidSurfaceButtonProps) {
  return <LiquidSurfaceButton radius={15} {...props} style={[surfaces.inset, styles.row, style]} />
}

type PillButtonProps = Pick<
  LiquidSurfaceButtonProps,
  'onPress' | 'disabled' | 'accessibilityLabel' | 'haptic' | 'style'
> & {
  label: string
  icon?: ComponentProps<typeof Ionicons>['name']
  variant?: keyof typeof pillColors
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
  const palette = pillColors[variant]

  return (
    <LiquidSurfaceButton
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy, disabled: disabled || busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      haptic={haptic}
      style={[styles.pill, { backgroundColor: palette.fill }, style]}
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
  return (
    <LiquidSurfaceButton
      accessibilityRole="link"
      hitSlop={6}
      onPress={() => WebBrowser.openBrowserAsync('https://www.coingecko.com/en/api')}
      style={styles.attribution}
    >
      <Text style={styles.attributionText}>{attributionLabel}</Text>
      <Ionicons name="open-outline" size={12} color={colors.link} />
    </LiquidSurfaceButton>
  )
}

const segmentInset = 4
const segmentSource = 'wallet-networks'

type SegmentedControlProps = {
  segments: readonly { id: string; label: string; accessibilityLabel?: string }[]
  selectedIndex: number
  onSelect: (index: number) => void
}

export function LiquidSegmentedControl({ segments, selectedIndex, onSelect }: SegmentedControlProps) {
  const reducedMotion = useReducedMotion()
  const lastIndex = segments.length - 1
  const segmentWidth = useSharedValue(0)
  const active = useSharedValue(selectedIndex)
  const position = useSharedValue(selectedIndex)
  const anchor = useSharedValue(selectedIndex)
  const hover = useSharedValue(selectedIndex)
  const swell = useSharedValue(0)
  const stretch = useSharedValue(0)

  useEffect(() => {
    active.set(selectedIndex)
    position.set(withSpring(selectedIndex, liquidSpring))
  }, [active, position, selectedIndex])

  const commit = (index: number) => {
    confirmHaptic()
    if (index !== selectedIndex) onSelect(index)
  }

  const pan = Gesture.Pan()
    .maxPointers(1)
    .activeOffsetX([-8, 8])
    .failOffsetY([-7, 7])
    .onBegin((event) => {
      const width = segmentWidth.get()
      if (width <= 0) return
      const touched = Math.max(0, Math.min(lastIndex, Math.floor((event.x - segmentInset) / width)))
      hover.set(touched)
      anchor.set(touched === active.get() ? active.get() : (event.x - segmentInset) / width - 0.5)
      swell.set(withSpring(1, liquidSpring))
      scheduleOnRN(pressHaptic)
    })
    .onUpdate((event) => {
      const width = segmentWidth.get()
      if (width <= 0) return
      const requested = anchor.get() + event.translationX / width
      const bounded = Math.max(0, Math.min(lastIndex, requested))
      position.set(bounded + 0.085 * Math.tanh((requested - bounded) * 3))
      stretch.set(0.105 * Math.tanh(Math.abs(event.translationX) / 48))
      const next = Math.round(bounded)
      if (next !== hover.get()) {
        hover.set(next)
        scheduleOnRN(confirmHaptic)
      }
    })
    .onEnd((_event, success) => {
      if (!success || segmentWidth.get() <= 0) return
      active.set(hover.get())
      scheduleOnRN(commit, hover.get())
    })
    .onFinalize(() => {
      position.set(withSpring(active.get(), liquidSpring))
      swell.set(withSpring(0, liquidSpring))
      stretch.set(withSpring(0, liquidSpring))
    })

  const tap = Gesture.Tap()
    .maxDistance(8)
    .maxDuration(850)
    .onEnd((event, success) => {
      const width = segmentWidth.get()
      if (!success || width <= 0) return
      const next = Math.max(0, Math.min(lastIndex, Math.floor((event.x - segmentInset) / width)))
      active.set(next)
      position.set(withSpring(next, liquidSpring))
      scheduleOnRN(commit, next)
    })

  const thumb = useAnimatedStyle(() => ({
    width: segmentWidth.get(),
    transform: [
      { translateX: segmentWidth.get() * (reducedMotion ? active.get() : position.get()) },
      { scaleX: reducedMotion ? 1 : 1 + 0.032 * swell.get() + stretch.get() },
      { scaleY: reducedMotion ? 1 : 1 + 0.07 * swell.get() - 0.3 * stretch.get() },
    ],
  }))

  return (
    <GestureDetector gesture={Gesture.Race(pan, tap)} touchAction="pan-y">
      <View
        accessibilityRole="tablist"
        style={styles.segmented}
        onLayout={({ nativeEvent }) =>
          segmentWidth.set(Math.max(0, (nativeEvent.layout.width - 2 * segmentInset - hairlinePair) / segments.length))
        }
      >
        <GlassBackdropSource name={segmentSource} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <View style={styles.trackGlass} />
        </GlassBackdropSource>
        <Animated.View pointerEvents="none" style={[styles.segmentThumb, thumb]}>
          <AndroidGlassView
            backdropSource={segmentSource}
            glassEffectStyle="clear"
            theme="light"
            blurRadius={3}
            refraction
            tintColor="rgba(255,255,255,0.50)"
            fallbackColor="rgba(247,252,255,0.94)"
            cornerRadius={999}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.thumbRim} />
        </Animated.View>
        {segments.map((segment, index) => (
          <View
            key={segment.id}
            accessible
            accessibilityRole="tab"
            accessibilityLabel={segment.accessibilityLabel ?? segment.label}
            accessibilityState={{ selected: index === selectedIndex }}
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={() => commit(index)}
            style={styles.segment}
          >
            <Text style={[styles.segmentLabel, index === selectedIndex && styles.activeSegment]}>{segment.label}</Text>
          </View>
        ))}
      </View>
    </GestureDetector>
  )
}

const hairlinePair = 2 * StyleSheet.hairlineWidth

const styles = StyleSheet.create({
  surface: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    borderTopColor: 'rgba(255,255,255,0.9)',
    backgroundColor: 'rgba(250,253,255,0.74)',
  },
  sheen: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    experimental_backgroundImage: 'linear-gradient(165deg, rgba(255,255,255,0.19), rgba(255,255,255,0) 55%)',
  },
  fingerGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 104,
    height: 104,
    experimental_backgroundImage: 'radial-gradient(circle closest-side, rgba(255,255,255,0.28), transparent)',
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
    boxShadow: '0 3px 9px rgba(35,62,106,0.11)',
  },
  pillText: { flexShrink: 1, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  dimmed: { opacity: 0.65 },
  attribution: {
    alignSelf: 'flex-start',
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(234,245,255,0.72)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    boxShadow: '0 2px 7px rgba(39,62,104,0.08)',
  },
  attributionText: { color: colors.link, fontSize: 11, fontWeight: '700', flexShrink: 1 },
  segmented: {
    direction: 'ltr',
    flexDirection: 'row',
    padding: segmentInset,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(23,60,102,0.13)',
    borderTopColor: colors.white,
  },
  trackGlass: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
    backgroundColor: '#E6ECFA',
    experimental_backgroundImage: 'linear-gradient(105deg, #DCEAFB, #E5F5F3 55%, #E6E6FB)',
  },
  segmentThumb: {
    position: 'absolute',
    left: segmentInset,
    top: segmentInset,
    bottom: segmentInset,
    borderRadius: 999,
    boxShadow: '0 2px 7px rgba(36,65,110,0.18)',
  },
  thumbRim: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.82)',
  },
  segment: { flex: 1, minHeight: 40, paddingVertical: 9, alignItems: 'center', justifyContent: 'center' },
  segmentLabel: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  activeSegment: { color: colors.link },
})
