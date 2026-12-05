import { BlurTargetView, BlurView, type BlurViewProps } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { SymbolView, type SymbolViewProps } from 'expo-symbols'
import { type ComponentRef, createContext, type PropsWithChildren, useContext, useEffect, useRef } from 'react'
import {
  ActivityIndicator,
  Platform,
  Pressable,
  type PressableProps,
  StyleSheet,
  type StyleProp,
  Text,
  View,
  type ViewStyle,
} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

export const glassColors = {
  canvas: '#050910',
  text: '#F3F8FC',
  muted: '#A8BCCB',
  emerald: '#10B981',
  mint: '#91F9D3',
  cyan: '#06B6D4',
  violet: '#7C3AED',
  lilac: '#D9CAFF',
  coral: '#FF9A9A',
  amber: '#FDD78D',
}

const GlassBackdrop = createContext<BlurViewProps['blurTarget']>(undefined)

const diagonalStart = { x: 0, y: 0 }
const diagonalEnd = { x: 1, y: 1 }
const horizontalEnd = { x: 1, y: 0 }
const specularRim = ['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.06)', 'rgba(16,185,129,0.16)'] as const
const edgeLight = ['rgba(255,255,255,0)', 'rgba(231,255,249,0.58)', 'rgba(255,255,255,0)'] as const

type AuroraOrbProps = {
  color: string
  size: number
  anchor: ViewStyle
  driftX: number
  driftY: number
  duration: number
}

const auroraOrbs: AuroraOrbProps[] = [
  { color: glassColors.emerald, size: 390, anchor: { top: -128, left: -141 }, driftX: 58, driftY: 83, duration: 14500 },
  { color: glassColors.cyan, size: 360, anchor: { top: 83, right: -163 }, driftX: -60, driftY: 62, duration: 17000 },
  {
    color: glassColors.violet,
    size: 448,
    anchor: { bottom: -182, left: -142 },
    driftX: 106,
    driftY: -105,
    duration: 20000,
  },
]

function AuroraOrb({ color, size, anchor, driftX, driftY, duration }: AuroraOrbProps) {
  const progress = useSharedValue(0)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    if (reduceMotion) return

    progress.set(withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true))
    return () => cancelAnimation(progress)
  }, [duration, progress, reduceMotion])

  const drift = useAnimatedStyle(() => {
    const position = progress.get()
    return {
      transform: [{ translateX: driftX * position }, { translateY: driftY * position }, { scale: 1 + 0.13 * position }],
    }
  })

  return (
    <Animated.View style={[styles.orb, anchor, { width: size, height: size }, drift]}>
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            experimental_backgroundImage: `radial-gradient(circle closest-side, ${color}86 0%, ${color}42 34%, ${color}16 64%, ${color}00 100%)`,
          },
        ]}
      />
    </Animated.View>
  )
}

export function LiquidBackground({ children }: PropsWithChildren) {
  const backdrop = useRef<ComponentRef<typeof BlurTargetView>>(null)

  return (
    <GlassBackdrop.Provider value={backdrop}>
      <View style={styles.canvas}>
        <BlurTargetView
          ref={backdrop}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={[StyleSheet.absoluteFill, styles.aurora]}
        >
          {auroraOrbs.map((orb) => (
            <AuroraOrb key={orb.color} {...orb} />
          ))}
        </BlurTargetView>
        {children}
      </View>
    </GlassBackdrop.Provider>
  )
}

type LiquidGlassCardProps = PropsWithChildren<{
  style?: StyleProp<ViewStyle>
  radius?: number
  intensity?: number
  blurTarget?: BlurViewProps['blurTarget']
}>

export function LiquidGlassCard({ children, style, radius = 26, intensity = 42, blurTarget }: LiquidGlassCardProps) {
  const backdrop = useContext(GlassBackdrop)
  const innerRadius = Math.max(0, radius - 1)
  const edgeInset = Math.min(radius, 34) * 0.83

  return (
    <View style={[{ borderRadius: radius }, style]}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clipped, { borderRadius: radius }]}>
        <LinearGradient colors={specularRim} start={diagonalStart} end={diagonalEnd} style={StyleSheet.absoluteFill} />
        <View style={[styles.surfaceInset, styles.clipped, { borderRadius: innerRadius }]}>
          <BlurView
            blurTarget={blurTarget ?? backdrop}
            experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
            intensity={intensity}
            tint="dark"
            style={[StyleSheet.absoluteFill, { borderRadius: innerRadius }]}
          />
          <View style={[StyleSheet.absoluteFill, styles.surfaceTint]} />
          <LinearGradient
            colors={['rgba(189,245,241,0.10)', 'rgba(191,216,255,0.025)', 'rgba(191,216,255,0)']}
            locations={[0, 0.38, 0.78]}
            start={diagonalStart}
            end={diagonalEnd}
            style={StyleSheet.absoluteFill}
          />
        </View>
        <LinearGradient
          colors={edgeLight}
          start={diagonalStart}
          end={horizontalEnd}
          style={[styles.edgeLight, { left: edgeInset, right: edgeInset }]}
        />
      </View>
      {children}
    </View>
  )
}

const buttonLooks = {
  emerald: {
    colors: ['#88F6D4', '#45DFB3', '#1BB38E'],
    rim: 'rgba(212,255,239,0.60)',
    text: '#04271F',
  },
  violet: {
    colors: ['#7849CA', '#6437BD', '#4B2A94'],
    rim: 'rgba(225,205,255,0.48)',
    text: '#FBF7FF',
  },
  glass: {
    colors: ['rgba(185,223,244,0.16)', 'rgba(146,181,205,0.07)', 'rgba(71,116,146,0.13)'],
    rim: 'rgba(208,236,250,0.20)',
    text: glassColors.text,
  },
} as const

type LiquidGlassButtonProps = Pick<
  PressableProps,
  'onPress' | 'disabled' | 'accessibilityLabel' | 'accessibilityState'
> & {
  label: string
  icon?: SymbolViewProps['name']
  variant?: keyof typeof buttonLooks
  compact?: boolean
  busy?: boolean
  haptic?: Haptics.ImpactFeedbackStyle | false
  textColor?: string
  style?: StyleProp<ViewStyle>
}

export function LiquidGlassButton({
  label,
  icon,
  variant = 'glass',
  compact = false,
  busy = false,
  haptic = Haptics.ImpactFeedbackStyle.Light,
  textColor,
  style,
  onPress,
  disabled,
  accessibilityLabel,
  accessibilityState,
}: LiquidGlassButtonProps) {
  const scale = useSharedValue(1)
  const unavailable = disabled || busy
  const look = buttonLooks[variant]
  const ink = textColor ?? look.text
  const springStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }))

  return (
    <Animated.View style={[style, springStyle, unavailable && styles.disabled]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ ...accessibilityState, disabled: unavailable, busy }}
        disabled={unavailable}
        onPressIn={() => {
          scale.set(withSpring(0.97, { damping: 19, stiffness: 410, mass: 0.6 }))
        }}
        onPressOut={() => {
          scale.set(withSpring(1, { damping: 15, stiffness: 340, mass: 0.65 }))
        }}
        onPress={(event) => {
          if (haptic !== false) Haptics.impactAsync(haptic).catch(() => {})
          onPress?.(event)
        }}
        style={[styles.button, compact && styles.compactButton, { borderColor: look.rim }]}
      >
        <LinearGradient
          colors={look.colors}
          start={diagonalStart}
          end={diagonalEnd}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={['rgba(255,255,255,0.23)', 'rgba(255,255,255,0)']}
          start={diagonalStart}
          end={{ x: 0.32, y: 0.56 }}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        {busy ? (
          <ActivityIndicator size="small" color={ink} />
        ) : icon ? (
          <SymbolView name={icon} size={compact ? 16 : 19} tintColor={ink} />
        ) : null}
        <Text style={[styles.buttonLabel, compact && styles.compactLabel, { color: ink }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  )
}

type FloatingGlassTabBarProps<T extends string> = {
  tabs: readonly { id: T; label: string; icon: SymbolViewProps['name'] }[]
  activeTab: T
  onSelect: (id: T) => void
  blurTarget: BlurViewProps['blurTarget']
}

export function FloatingGlassTabBar<T extends string>({
  tabs,
  activeTab,
  onSelect,
  blurTarget,
}: FloatingGlassTabBarProps<T>) {
  const insets = useSafeAreaInsets()

  return (
    <View
      pointerEvents="box-none"
      style={[styles.tabDock, { bottom: insets.bottom + 12, left: insets.left + 16, right: insets.right + 16 }]}
    >
      <LiquidGlassCard style={styles.tabBar} radius={999} intensity={56} blurTarget={blurTarget}>
        {tabs.map((tab) => {
          const selected = tab.id === activeTab
          const color = selected ? glassColors.mint : glassColors.muted

          return (
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              key={tab.id}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {})
                onSelect(tab.id)
              }}
              style={({ pressed }) => [styles.tab, selected && styles.activeTab, pressed && styles.pressedTab]}
            >
              {selected ? (
                <LinearGradient
                  colors={['rgba(144,255,213,0.28)', 'rgba(53,165,142,0.11)', 'rgba(31,86,121,0.22)']}
                  start={diagonalStart}
                  end={diagonalEnd}
                  pointerEvents="none"
                  style={StyleSheet.absoluteFill}
                />
              ) : null}
              <SymbolView name={tab.icon} size={21} tintColor={color} />
              <Text numberOfLines={1} style={[styles.tabLabel, { color }]}>
                {tab.label}
              </Text>
            </Pressable>
          )
        })}
      </LiquidGlassCard>
    </View>
  )
}

export function GlassReticle({ size }: { size: number }) {
  const length = Math.max(12, Math.round(size * 0.17))
  const cornerRadius = Math.min(14, Math.round(length * 0.5))

  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      {(['topLeft', 'topRight', 'bottomRight', 'bottomLeft'] as const).map((corner) => (
        <View key={corner} style={[styles.corner, styles[corner], { width: length, height: length }]}>
          <View style={[StyleSheet.absoluteFill, styles.cornerHalo, { borderTopLeftRadius: cornerRadius }]} />
          <View style={[StyleSheet.absoluteFill, styles.cornerLight, { borderTopLeftRadius: cornerRadius }]} />
        </View>
      ))}
      <LinearGradient
        colors={['rgba(144,255,213,0)', 'rgba(144,255,213,0.67)', 'rgba(144,255,213,0)']}
        start={diagonalStart}
        end={horizontalEnd}
        style={styles.scanLine}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { flex: 1, backgroundColor: glassColors.canvas },
  aurora: { overflow: 'hidden', backgroundColor: glassColors.canvas },
  orb: { position: 'absolute' },
  clipped: { overflow: 'hidden' },
  surfaceInset: { position: 'absolute', top: 1, right: 1, bottom: 1, left: 1 },
  surfaceTint: { backgroundColor: 'rgba(18, 28, 42, 0.46)' },
  edgeLight: { position: 'absolute', top: 1, height: StyleSheet.hairlineWidth },
  disabled: { opacity: 0.58 },
  button: {
    flexGrow: 1,
    minHeight: 50,
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 17,
    borderWidth: 1,
    overflow: 'hidden',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  compactButton: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 13, gap: 6 },
  buttonLabel: { flexShrink: 1, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  compactLabel: { fontSize: 12 },
  tabDock: { position: 'absolute', zIndex: 2 },
  tabBar: { flexDirection: 'row', gap: 4, padding: 6, maxWidth: 480, width: '100%', alignSelf: 'center' },
  tab: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 52,
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  activeTab: { borderColor: 'rgba(172,255,225,0.30)' },
  pressedTab: { opacity: 0.72 },
  tabLabel: { fontSize: 11, fontWeight: '700', textAlign: 'center' },
  corner: { position: 'absolute' },
  topLeft: { top: 0, left: 0 },
  topRight: { top: 0, right: 0, transform: [{ rotate: '90deg' }] },
  bottomRight: { bottom: 0, right: 0, transform: [{ rotate: '180deg' }] },
  bottomLeft: { bottom: 0, left: 0, transform: [{ rotate: '270deg' }] },
  cornerHalo: { borderTopWidth: 6, borderLeftWidth: 6, borderColor: 'rgba(49,246,184,0.24)' },
  cornerLight: { borderTopWidth: 2, borderLeftWidth: 2, borderColor: glassColors.mint },
  scanLine: { position: 'absolute', top: '53%', left: 2, right: 2, height: StyleSheet.hairlineWidth },
})
