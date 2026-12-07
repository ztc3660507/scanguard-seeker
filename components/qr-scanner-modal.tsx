import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, BackHandler, Linking, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { AndroidGlassView, GlassBackdropSource } from 'expo-android-glass-view'
import { CameraView, type BarcodeSettings, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { NavigationBar } from 'expo-navigation-bar'
import { StatusBar } from 'expo-status-bar'
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'
import { PillButton } from '@/components/liquid-glass'
import { useI18n } from '@/lib/i18n'
import { extractSolanaMint } from '@/lib/qr-parser'
import { useAppTheme } from '@/lib/theme'

interface QrScannerModalProps {
  onClose: () => void
  onMintScanned: (mint: string, raw: string) => void
}

const mintLight = '#70FFD0'
const amberLight = '#FFD384'
const closeSize = 48
const torchSize = 52
const hudGap = 12
const cornerSize = 32
const qrSettings: BarcodeSettings = { barcodeTypes: ['qr'] }
const hudGlass = {
  backdropSource: 'camera',
  glassEffectStyle: 'clear',
  theme: 'dark',
  tintColor: 'rgba(255,255,255,0.08)',
  fallbackColor: 'rgba(18,28,44,0.28)',
  blurRadius: 3.4,
  refraction: true,
} as const

export function QrScannerModal({ onClose, onMintScanned }: QrScannerModalProps) {
  const { t } = useI18n()
  const { isDark } = useAppTheme()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null)
  const { width, height } = viewport ?? window
  const [permission, requestPermission] = useCameraPermissions()
  const [errorKey, setErrorKey] = useState<'camera.invalidQr' | 'camera.unavailable' | null>(null)
  const [cameraReady, setCameraReady] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const scanLocked = useRef(false)
  const canScan = permission?.granted === true

  const side = Math.max(18, insets.left + 12, insets.right + 12)
  const hudWidth = Math.min(480, width - side * 2)
  const hudLeft = (width - hudWidth) / 2
  const top = insets.top + 12
  const bottom = Math.max(14, insets.bottom + 12)
  const stageTop = top + 67
  const stageHeight = Math.max(60, height - stageTop - bottom - 64)
  const reticleSize = Math.min(284, hudWidth - 24, stageHeight - 12)
  const reticleLeft = (width - reticleSize) / 2
  const reticleTop = stageTop + (stageHeight - reticleSize) / 2

  const transition = useSharedValue(0)
  const overlay = useAnimatedStyle(() => ({
    opacity: transition.get(),
    transform: [{ translateY: (1 - transition.get()) * 18 }],
  }))

  const dismiss = useCallback(
    (mint?: string, raw?: string) => {
      if (scanLocked.current) return
      scanLocked.current = true
      transition.set(
        withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, (finished) => {
          if (!finished) return
          if (mint && raw) scheduleOnRN(onMintScanned, mint, raw)
          else scheduleOnRN(onClose)
        }),
      )
    },
    [onClose, onMintScanned, transition],
  )

  useEffect(() => {
    transition.set(withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) }))
    return () => {
      cancelAnimation(transition)
      NavigationBar.setStyle(isDark ? 'light' : 'dark')
    }
  }, [isDark, transition])

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      dismiss()
      return true
    })
    return () => subscription.remove()
  }, [dismiss])

  const sweep = useSharedValue(0)
  const laser = useAnimatedStyle(() => ({
    opacity: 0.58 + 0.4 * Math.sin(Math.PI * sweep.get()),
    transform: [{ translateY: sweep.get() * (reticleSize - 32) }],
  }))

  useEffect(() => {
    if (!canScan || !cameraReady) return
    sweep.set(0)
    sweep.set(
      withRepeat(
        withTiming(1, { duration: 1840, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
        undefined,
        ReduceMotion.System,
      ),
    )
    return () => cancelAnimation(sweep)
  }, [cameraReady, canScan, sweep])

  const handleBarcode = ({ data }: { data: string }) => {
    if (scanLocked.current) return
    const mint = extractSolanaMint(data)
    if (!mint) {
      setErrorKey('camera.invalidQr')
      return
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    dismiss(mint, data)
  }

  const toggleTorch = () => {
    if (cameraReady && !scanLocked.current) setTorchOn((enabled) => !enabled)
  }

  return (
    <Animated.View
      accessibilityViewIsModal
      collapsable={false}
      style={[styles.root, overlay]}
      onLayout={({ nativeEvent: { layout } }) => {
        if (Math.abs(layout.width - width) > 1 || Math.abs(layout.height - height) > 1) {
          setViewport({ width: layout.width, height: layout.height })
        }
      }}
    >
      <StatusBar style="light" />
      <NavigationBar style="light" />

      <View pointerEvents="none" style={styles.ambient} />
      <GlassBackdropSource name="camera" style={StyleSheet.absoluteFill}>
        {canScan && (
          <CameraView
            testID="scanner-glass-camera"
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torchOn}
            barcodeScannerSettings={qrSettings}
            onBarcodeScanned={handleBarcode}
            onCameraReady={() => setCameraReady(true)}
            onMountError={() => {
              setCameraReady(false)
              setTorchOn(false)
              setErrorKey('camera.unavailable')
            }}
          />
        )}
      </GlassBackdropSource>

      <AndroidGlassView
        {...hudGlass}
        pointerEvents="none"
        cornerRadius={999}
        style={[styles.header, { top, left: hudLeft, width: hudWidth - closeSize - hudGap }]}
      >
        <View style={styles.headerCopy}>
          <Text
            accessibilityRole="header"
            style={styles.title}
            numberOfLines={1}
            ellipsizeMode="tail"
            maxFontSizeMultiplier={1.25}
          >
            {t('camera.title')}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1} ellipsizeMode="tail" maxFontSizeMultiplier={1.2}>
            {t('camera.subtitle')}
          </Text>
        </View>
      </AndroidGlassView>

      <AndroidGlassView
        {...hudGlass}
        cornerRadius={999}
        interactive
        accessible
        accessibilityRole="button"
        accessibilityLabel={t('camera.close')}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => dismiss()}
        onPress={() => dismiss()}
        style={[styles.close, { top, left: hudLeft + hudWidth - closeSize }]}
      >
        <Ionicons name="close" size={26} color="#FFFFFF" style={styles.iconShadow} />
      </AndroidGlassView>

      {canScan ? (
        <>
          <View
            pointerEvents="none"
            style={[styles.reticle, { left: reticleLeft, top: reticleTop, width: reticleSize, height: reticleSize }]}
          />
          {reticleCorners.map(({ id, right, bottom: lower, stroke }) => (
            <View
              key={id}
              pointerEvents="none"
              style={[
                styles.cornerGlass,
                {
                  left: reticleLeft + (right ? reticleSize - cornerSize : 0),
                  top: reticleTop + (lower ? reticleSize - cornerSize : 0),
                },
              ]}
            >
              <View style={[styles.corner, stroke]} />
            </View>
          ))}
          {cameraReady ? (
            <Animated.View
              pointerEvents="none"
              style={[styles.laser, { left: reticleLeft + 15, top: reticleTop + 15, width: reticleSize - 30 }, laser]}
            />
          ) : null}

          <AndroidGlassView
            {...hudGlass}
            cornerRadius={999}
            interactive={cameraReady}
            accessible
            accessibilityRole="switch"
            accessibilityLabel={t('camera.flashlight')}
            accessibilityState={{ checked: torchOn, disabled: !cameraReady }}
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={toggleTorch}
            onPress={toggleTorch}
            style={[styles.torch, { left: hudLeft, bottom }]}
          >
            {torchOn ? <View pointerEvents="none" style={styles.torchGlow} /> : null}
            <Ionicons
              name={torchOn ? 'flashlight' : 'flashlight-outline'}
              size={23}
              color={torchOn ? amberLight : '#FFFFFF'}
              style={styles.iconShadow}
            />
          </AndroidGlassView>

          <AndroidGlassView
            {...hudGlass}
            pointerEvents="none"
            cornerRadius={errorKey ? 22 : 999}
            style={[
              styles.instruction,
              { left: hudLeft + torchSize + hudGap, width: hudWidth - torchSize - hudGap, bottom },
            ]}
          >
            <View style={styles.instructionInner}>
              <Ionicons
                name={errorKey ? 'alert-circle-outline' : 'scan-outline'}
                size={20}
                color={errorKey ? amberLight : mintLight}
                style={styles.iconShadow}
              />
              <Text
                style={[styles.hint, errorKey && styles.error]}
                numberOfLines={errorKey ? 2 : 1}
                adjustsFontSizeToFit={!errorKey}
                minimumFontScale={0.82}
                ellipsizeMode="tail"
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={1.3}
              >
                {t(errorKey ?? (cameraReady ? 'camera.align' : 'camera.starting'))}
              </Text>
            </View>
          </AndroidGlassView>
        </>
      ) : (
        <AndroidGlassView
          {...hudGlass}
          cornerRadius={26}
          style={[styles.permissionCard, { width: Math.min(350, hudWidth) }]}
        >
          {!permission ? (
            <>
              <ActivityIndicator color={mintLight} />
              <Text style={styles.info}>{t('camera.permissionChecking')}</Text>
            </>
          ) : (
            <>
              <Ionicons name="camera-outline" size={30} color={mintLight} />
              <Text accessibilityRole="header" style={styles.title}>
                {t('camera.permissionTitle')}
              </Text>
              <Text style={styles.info}>{t('camera.permissionDescription')}</Text>
              <PillButton
                label={t(permission.canAskAgain ? 'camera.allow' : 'camera.settings')}
                variant="white"
                onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
              />
            </>
          )}
        </AndroidGlassView>
      )}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, zIndex: 10, elevation: 10, justifyContent: 'center', backgroundColor: '#0A1524' },
  ambient: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0A1524',
    experimental_backgroundImage:
      'radial-gradient(ellipse 68% 52% at 25% 28%, #164459, transparent), radial-gradient(ellipse 65% 39% at 84% 88%, #233457, transparent)',
  },
  header: {
    position: 'absolute',
    height: 56,
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  headerCopy: {
    width: '100%',
    justifyContent: 'center',
    gap: 2,
  },
  title: {
    width: '100%',
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.25,
    includeFontPadding: false,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  subtitle: {
    width: '100%',
    color: '#F0F6FB',
    fontSize: 12,
    lineHeight: 15,
    includeFontPadding: false,
    textShadowColor: 'rgba(0,0,0,0.42)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  close: { position: 'absolute', width: closeSize, height: closeSize, alignItems: 'center', justifyContent: 'center' },
  iconShadow: {
    textShadowColor: 'rgba(0,0,0,0.55)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  permissionCard: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 12,
    padding: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(235,255,253,0.25)',
  },
  info: { color: '#ECF5FA', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  reticle: {
    position: 'absolute',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(112,255,208,0.33)',
  },
  cornerGlass: {
    position: 'absolute',
    width: cornerSize,
    height: cornerSize,
    borderRadius: 12,
    boxShadow: '0 0 15px rgba(56,255,190,0.42)',
  },
  corner: { ...StyleSheet.absoluteFill, borderColor: mintLight },
  topLeft: { borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 12 },
  topRight: { borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 12 },
  bottomLeft: { borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 12 },
  bottomRight: { borderBottomWidth: 2, borderRightWidth: 2, borderBottomRightRadius: 12 },
  laser: {
    position: 'absolute',
    height: 2,
    borderRadius: 2,
    experimental_backgroundImage:
      'linear-gradient(90deg, transparent, #78FFD2 22%, #F0FFF8 50%, #78FFD2 78%, transparent)',
    boxShadow: '0 0 12px rgba(97,255,198,0.76)',
  },
  torch: { position: 'absolute', width: torchSize, height: torchSize, alignItems: 'center', justifyContent: 'center' },
  torchGlow: {
    ...StyleSheet.absoluteFill,
    borderRadius: 999,
    experimental_backgroundImage:
      'radial-gradient(circle closest-side, rgba(255,177,61,0.43), rgba(255,177,61,0.12), transparent)',
  },
  instruction: {
    position: 'absolute',
    minHeight: torchSize,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  instructionInner: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  hint: {
    flexShrink: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  error: { color: amberLight },
})

const reticleCorners = [
  { id: 'top-left', right: false, bottom: false, stroke: styles.topLeft },
  { id: 'top-right', right: true, bottom: false, stroke: styles.topRight },
  { id: 'bottom-left', right: false, bottom: true, stroke: styles.bottomLeft },
  { id: 'bottom-right', right: true, bottom: true, stroke: styles.bottomRight },
]
