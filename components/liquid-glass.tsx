import type { ComponentProps } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'

export const colors = {
  canvas: '#F2F2F7',
  sky: '#EAF3FF',
  white: '#FFFFFF',
  tile: '#F5F5F7',
  ink: '#1D1D1F',
  muted: '#6E6E73',
  hairline: 'rgba(0,0,0,0.05)',
  blue: '#007AFF',
  link: '#005CBF',
  green: '#059669',
  red: '#DC2626',
} as const

export const attributionLabel = 'Data by CoinGecko API'

export const surfaces = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.hairline,
    boxShadow: '0 3px 12px rgba(0,0,0,0.06)',
  },
})

const pillColors = {
  blue: { fill: colors.blue, text: colors.white },
  ink: { fill: colors.ink, text: colors.white },
  green: { fill: '#34C759', text: '#163422' },
  white: { fill: colors.white, text: '#075060' },
  soft: { fill: colors.sky, text: colors.link },
  quiet: { fill: colors.tile, text: colors.ink },
  danger: { fill: '#FEF2F2', text: '#B91C1C' },
} as const

type PillButtonProps = {
  label: string
  onPress: () => void
  icon?: ComponentProps<typeof Ionicons>['name']
  variant?: keyof typeof pillColors
  busy?: boolean
  disabled?: boolean
  selected?: boolean
  accessibilityLabel?: string
  haptic?: Haptics.ImpactFeedbackStyle | false
  style?: StyleProp<ViewStyle>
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
  haptic = Haptics.ImpactFeedbackStyle.Light,
  style,
}: PillButtonProps) {
  const palette = pillColors[variant]

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ busy, disabled: disabled || busy, selected }}
      disabled={disabled || busy}
      onPress={() => {
        if (haptic) Haptics.impactAsync(haptic).catch(() => {})
        onPress()
      }}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: palette.fill },
        style,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={palette.text} />
      ) : (
        icon && <Ionicons name={icon} size={17} color={palette.text} />
      )}
      <Text style={[styles.pillText, { color: palette.text }]}>{label}</Text>
    </Pressable>
  )
}

export function AttributionPill() {
  return (
    <Pressable
      accessibilityRole="link"
      hitSlop={6}
      onPress={() => WebBrowser.openBrowserAsync('https://www.coingecko.com/en/api')}
      style={({ pressed }) => [styles.attribution, pressed && styles.dimmed]}
    >
      <Text style={styles.attributionText}>{attributionLabel}</Text>
      <Ionicons name="open-outline" size={12} color={colors.link} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pill: {
    minHeight: 44,
    borderRadius: 999,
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    backgroundColor: colors.sky,
    borderColor: 'rgba(0,88,180,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  attributionText: { color: colors.link, fontSize: 11, fontWeight: '700', flexShrink: 1 },
})
