import { type ComponentProps, type ComponentRef, useId, useRef } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { AndroidGlassTabs, GlassBackdropSource } from 'expo-android-glass-view'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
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
  onPress: (event: GestureResponderEvent) => void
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
  const { colors: themeColors } = useAppTheme()
  const reducedMotion = useReducedMotion()
  const buttonRef = useRef<ComponentRef<typeof View>>(null)
  const boxOrigin = useRef<{ x: number; y: number } | null>(null)
  const origin = useRef<{ pageX: number; pageY: number } | null>(null)
  const press = useSharedValue(0)
  const glowReady = useSharedValue(0)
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
    opacity: Math.max(0, Math.min(1, press.get())) * glowReady.get(),
    transform: [{ translateX: glowX.get() - 74 }, { translateY: glowY.get() - 74 }],
  }))

  const syncBoxAndGlow = (pageX: number, pageY: number, resetStale: boolean) => {
    if (resetStale) {
      boxOrigin.current = null
      glowReady.set(0)
    } else if (boxOrigin.current) {
      const tx = leanX.get() * 4.6
      const ty = leanY.get() * 2.8
      glowX.set(pageX - boxOrigin.current.x - tx)
      glowY.set(pageY - boxOrigin.current.y - ty)
      glowReady.set(1)
    }
    buttonRef.current?.measureInWindow((wx, wy) => {
      const tx = leanX.get() * 4.6
      const ty = leanY.get() * 2.8
      const baseX = wx - tx
      const baseY = wy - ty
      boxOrigin.current = { x: baseX, y: baseY }
      glowX.set(pageX - baseX - tx)
      glowY.set(pageY - baseY - ty)
      glowReady.set(1)
    })
  }

  return (
    <AnimatedPressable
      ref={buttonRef}
      accessibilityRole="button"
      {...props}
      cancelable
      disabled={disabled}
      onTouchStart={({ nativeEvent }) => {
        const { pageX, pageY } = nativeEvent
        origin.current = { pageX, pageY }
        syncBoxAndGlow(pageX, pageY, true)
      }}
      onPressIn={({ nativeEvent }) => {
        const { pageX, pageY } = nativeEvent
        origin.current = { pageX, pageY }
        syncBoxAndGlow(pageX, pageY, false)
        press.set(withSpring(1, liquidSpring))
        pressHaptic()
      }}
      onTouchMove={({ nativeEvent }) => {
        const start = origin.current
        if (!start || nativeEvent.touches.length !== 1) return
        const { pageX, pageY } = nativeEvent
        const dx = pageX - start.pageX
        const dy = pageY - start.pageY
        const nextLeanX = Math.tanh(dx / 29)
        const nextLeanY = Math.tanh(dy / 27)
        leanX.set(nextLeanX)
        leanY.set(nextLeanY)
        const box = boxOrigin.current
        if (box) {
          glowX.set(pageX - box.x - nextLeanX * 4.6)
          glowY.set(pageY - box.y - nextLeanY * 2.8)
          glowReady.set(1)
        }
      }}
      onPressOut={() => {
        origin.current = null
        press.set(withSpring(0, liquidSpring))
        leanX.set(withSpring(0, liquidSpring))
        leanY.set(withSpring(0, liquidSpring))
      }}
      onPress={(event) => {
        if (haptic) impact(haptic)
        onPress(event)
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
    </AnimatedPressable>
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

const backdropBleedX = 64
const backdropBleedY = 28

type SegmentedControlProps = {
  segments: readonly { id: string; label: string; accessibilityLabel?: string }[]
  selectedIndex: number
  onSelect: (index: number) => void
  sourceName?: string
}

export function LiquidSegmentedControl({ segments, selectedIndex, onSelect, sourceName }: SegmentedControlProps) {
  const { colors: themeColors } = useAppTheme()
  const id = useId()
  const backdropName = sourceName ?? `segments-${id}`
  const android = Platform.OS === 'android'

  return (
    <View
      style={[
        styles.segmentSurface,
        { backgroundColor: themeColors.segmentSurfaceBg },
        segments.length === 2 && styles.twoSegmentSurface,
      ]}
    >
      <View collapsable={false} style={styles.segmented}>
        {android && (
          <GlassBackdropSource
            name={backdropName}
            pointerEvents="none"
            style={[styles.segmentBackdrop, { backgroundColor: themeColors.segmentSurfaceBg }]}
          >
            <View
              style={[
                styles.trackGlass,
                styles.backdropTrack,
                {
                  backgroundColor: themeColors.segmentTrackBg,
                  experimental_backgroundImage: themeColors.segmentTrackGradient,
                },
              ]}
            />
          </GlassBackdropSource>
        )}
        <AndroidGlassTabs
          backdropSource={backdropName}
          {...themeColors.segmentedGlass}
          selectedIndex={selectedIndex}
          onTabSelected={(index) => {
            if (!android) confirmHaptic()
            if (segments[index] && index !== selectedIndex) onSelect(index)
          }}
          style={[
            styles.segmentTabs,
            !android && {
              ...styles.trackGlass,
              backgroundColor: themeColors.segmentTrackBg,
              experimental_backgroundImage: themeColors.segmentTrackGradient,
            },
          ]}
        >
          {segments.map((segment, index) => (
            <View
              key={segment.id}
              accessible={android}
              accessibilityRole={android ? 'tab' : undefined}
              accessibilityLabel={segment.accessibilityLabel ?? segment.label}
              accessibilityState={android ? { selected: index === selectedIndex } : undefined}
              accessibilityActions={android ? [{ name: 'activate' }] : undefined}
              onAccessibilityAction={android ? () => onSelect(index) : undefined}
              style={styles.segment}
            >
              <Text
                style={[
                  styles.segmentLabel,
                  { color: themeColors.ink },
                  !android && index === selectedIndex && { color: themeColors.link },
                ]}
                maxFontSizeMultiplier={1.3}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {segment.label}
              </Text>
            </View>
          ))}
        </AndroidGlassTabs>
      </View>
    </View>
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
  segmentSurface: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 384,
    paddingHorizontal: 30,
    paddingVertical: 22,
    borderRadius: 22,
    overflow: 'hidden',
  },
  twoSegmentSurface: { maxWidth: 320, paddingHorizontal: 46 },
  segmented: { direction: 'ltr', overflow: 'visible' },
  segmentTabs: { height: 50, borderRadius: 999, overflow: 'visible' },
  segmentBackdrop: {
    position: 'absolute',
    top: -backdropBleedY,
    bottom: -backdropBleedY,
    left: -backdropBleedX,
    right: -backdropBleedX,
  },
  trackGlass: {
    borderRadius: 999,
  },
  backdropTrack: {
    position: 'absolute',
    top: backdropBleedY,
    bottom: backdropBleedY,
    left: backdropBleedX,
    right: backdropBleedX,
  },
  segment: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segmentLabel: { fontSize: 13, fontWeight: '700', textAlign: 'center', includeFontPadding: false },
})
