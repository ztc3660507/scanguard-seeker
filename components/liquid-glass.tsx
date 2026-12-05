import { type ComponentProps, useId, useRef } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import { AndroidGlassTabs, GlassBackdropSource } from 'expo-android-glass-view'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'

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

const backdropBleedX = 64
const backdropBleedY = 28
const segmentSurfaceColor = '#F8FBFF'

type SegmentedControlProps = {
  segments: readonly { id: string; label: string; accessibilityLabel?: string }[]
  selectedIndex: number
  onSelect: (index: number) => void
  sourceName?: string
}

export function LiquidSegmentedControl({ segments, selectedIndex, onSelect, sourceName }: SegmentedControlProps) {
  const id = useId()
  const backdropName = sourceName ?? `segments-${id}`
  const android = Platform.OS === 'android'

  return (
    <View style={[styles.segmentSurface, segments.length === 2 && styles.twoSegmentSurface]}>
      <View collapsable={false} style={styles.segmented}>
        {android && (
          <GlassBackdropSource name={backdropName} pointerEvents="none" style={styles.segmentBackdrop}>
            <View style={[styles.trackGlass, styles.backdropTrack]} />
          </GlassBackdropSource>
        )}
        <AndroidGlassTabs
          backdropSource={backdropName}
          glassEffectStyle="clear"
          theme="light"
          tintColor="rgba(255,255,255,0.14)"
          blurRadius={2.2}
          refraction
          accentColor={colors.link}
          fallbackColor="rgba(244,248,255,0.88)"
          selectedIndex={selectedIndex}
          onTabSelected={(index) => {
            if (!android) confirmHaptic()
            if (segments[index] && index !== selectedIndex) onSelect(index)
          }}
          style={[styles.segmentTabs, !android && styles.trackGlass]}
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
                style={[styles.segmentLabel, !android && index === selectedIndex && styles.activeSegment]}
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
  // The outer surface has room for the expanded droplet. The source can record past its edges.
  segmentSurface: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 384,
    paddingHorizontal: 30,
    paddingVertical: 22,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: segmentSurfaceColor,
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
    backgroundColor: segmentSurfaceColor,
  },
  trackGlass: {
    borderRadius: 999,
    backgroundColor: '#E6ECFA',
    experimental_backgroundImage: 'linear-gradient(105deg, #DCEAFB, #E5F5F3 55%, #E6E6FB)',
  },
  backdropTrack: {
    position: 'absolute',
    top: backdropBleedY,
    bottom: backdropBleedY,
    left: backdropBleedX,
    right: backdropBleedX,
  },
  segment: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  segmentLabel: { width: '100%', textAlign: 'center', color: colors.muted, fontSize: 14, fontWeight: '800' },
  activeSegment: { color: colors.link },
})
