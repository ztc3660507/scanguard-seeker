import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Modal, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { AndroidGlassView, GlassBackdropSource } from 'expo-android-glass-view'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { NavigationBar } from 'expo-navigation-bar'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { PillButton } from '@/components/liquid-glass'
import { extractSolanaMint } from '@/lib/qr-parser'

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
const darkGlass = {
  glassEffectStyle: 'clear',
  theme: 'dark',
  tintColor: 'rgba(16,24,38,0.16)',
  fallbackColor: 'rgba(16,24,38,0.82)',
  blurRadius: 2.5,
  refraction: true,
} as const

export function QrScannerModal(props: QrScannerModalProps) {
  return (
    <Modal
      animationType="slide"
      onRequestClose={props.onClose}
      statusBarTranslucent
      navigationBarTranslucent
      hardwareAccelerated
    >
      <GestureHandlerRootView style={styles.modalRoot}>
        <SafeAreaProvider>
          <QrScannerContent {...props} />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </Modal>
  )
}

function QrScannerContent({ onClose, onMintScanned }: QrScannerModalProps) {
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null)
  const { width, height } = viewport ?? window
  const [permission, requestPermission] = useCameraPermissions()
  const [errorText, setErrorText] = useState<string | null>(null)
  const [cameraReady, setCameraReady] = useState(false)
  const [torchOn, setTorchOn] = useState(false)
  const scanLocked = useRef(false)
  const canScan = permission?.granted === true
  const backdropSource = canScan ? 'camera' : 'scanner-ambient'
  const hudGlass = { ...darkGlass, backdropSource }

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
      setErrorText('Try a QR code for a Solana token or Solana Pay.')
      return
    }
    scanLocked.current = true
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    onMintScanned(mint, data)
  }

  const toggleTorch = () => {
    if (cameraReady) setTorchOn((enabled) => !enabled)
  }

  return (
    <View
      style={styles.root}
      onLayout={({ nativeEvent: { layout } }) => setViewport({ width: layout.width, height: layout.height })}
    >
      <StatusBar style="light" />
      <NavigationBar style="light" />

      <GlassBackdropSource name={backdropSource} style={StyleSheet.absoluteFill}>
        {canScan ? (
          <>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torchOn}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcode}
              onCameraReady={() => setCameraReady(true)}
              onMountError={() => {
                setCameraReady(false)
                setTorchOn(false)
                setErrorText('Camera unavailable. Close and reopen the scanner to try again.')
              }}
            />
            <LinearGradient
              colors={[
                'rgba(4,8,16,0.86)',
                'rgba(9,16,29,0.66)',
                'rgba(5,9,16,0.03)',
                'rgba(5,9,16,0.03)',
                'rgba(8,14,25,0.70)',
                'rgba(4,8,16,0.89)',
              ]}
              locations={[0, 0.23, 0.41, 0.6, 0.82, 1]}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />
          </>
        ) : (
          <View pointerEvents="none" style={styles.ambient} />
        )}
      </GlassBackdropSource>

      <AndroidGlassView
        {...hudGlass}
        pointerEvents="none"
        cornerRadius={999}
        style={[styles.header, { top, left: hudLeft, width: hudWidth - closeSize - hudGap }]}
      >
        <Text accessibilityRole="header" style={styles.title} maxFontSizeMultiplier={1.35}>
          Scan QR code
        </Text>
        <Text style={styles.subtitle} maxFontSizeMultiplier={1.3}>
          Solana tokens &amp; Solana Pay
        </Text>
      </AndroidGlassView>

      <AndroidGlassView
        {...hudGlass}
        cornerRadius={999}
        interactive
        accessible
        accessibilityRole="button"
        accessibilityLabel="Close QR scanner"
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={onClose}
        onPress={onClose}
        style={[styles.close, { top, left: hudLeft + hudWidth - closeSize }]}
      >
        <Ionicons name="close" size={26} color="#FFFFFF" />
      </AndroidGlassView>

      {canScan ? (
        <>
          <View
            pointerEvents="none"
            style={[styles.reticle, { left: reticleLeft, top: reticleTop, width: reticleSize, height: reticleSize }]}
          />
          {reticleCorners.map(({ id, right, bottom: lower, stroke }) => (
            <AndroidGlassView
              key={id}
              {...hudGlass}
              pointerEvents="none"
              cornerRadius={12}
              style={[
                styles.cornerGlass,
                {
                  left: reticleLeft + (right ? reticleSize - cornerSize : 0),
                  top: reticleTop + (lower ? reticleSize - cornerSize : 0),
                },
              ]}
            >
              <View style={[styles.corner, stroke]} />
            </AndroidGlassView>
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
            accessibilityLabel="Scanner flashlight"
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
            />
          </AndroidGlassView>

          <AndroidGlassView
            {...hudGlass}
            pointerEvents="none"
            cornerRadius={errorText ? 22 : 999}
            style={[
              styles.instruction,
              { left: hudLeft + torchSize + hudGap, width: hudWidth - torchSize - hudGap, bottom },
            ]}
          >
            <Ionicons
              name={errorText ? 'alert-circle-outline' : 'scan-outline'}
              size={20}
              color={errorText ? amberLight : mintLight}
            />
            <Text
              style={[styles.hint, errorText && styles.error]}
              accessibilityLiveRegion="polite"
              maxFontSizeMultiplier={1.4}
            >
              {errorText ?? (cameraReady ? 'Align the QR code inside the frame' : 'Starting camera…')}
            </Text>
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
              <Text style={styles.info}>Checking camera permission…</Text>
            </>
          ) : (
            <>
              <Ionicons name="camera-outline" size={30} color={mintLight} />
              <Text accessibilityRole="header" style={styles.title}>
                Allow camera access
              </Text>
              <Text style={styles.info}>Scan token QR codes, DexScreener links and Solana Pay QR codes.</Text>
              <PillButton
                label={permission.canAskAgain ? 'Allow camera' : 'Open settings'}
                variant="white"
                onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
              />
            </>
          )}
        </AndroidGlassView>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, backgroundColor: '#080D16' },
  root: { flex: 1, justifyContent: 'center', backgroundColor: '#080D16' },
  ambient: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#0A1524',
    experimental_backgroundImage:
      'radial-gradient(ellipse 68% 52% at 25% 28%, #164459, transparent), radial-gradient(ellipse 65% 39% at 84% 88%, #233457, transparent)',
  },
  header: {
    position: 'absolute',
    minHeight: 54,
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: -0.25 },
  subtitle: { color: '#F0F6FB', fontSize: 12, lineHeight: 16 },
  close: { position: 'absolute', width: closeSize, height: closeSize, alignItems: 'center', justifyContent: 'center' },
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
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  hint: { flexShrink: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  error: { color: amberLight },
})

const reticleCorners = [
  { id: 'top-left', right: false, bottom: false, stroke: styles.topLeft },
  { id: 'top-right', right: true, bottom: false, stroke: styles.topRight },
  { id: 'bottom-left', right: false, bottom: true, stroke: styles.bottomLeft },
  { id: 'bottom-right', right: true, bottom: true, stroke: styles.bottomRight },
]
