import { type ComponentRef, useRef, useState } from 'react'
import { ActivityIndicator, Modal, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { BlurTargetView } from 'expo-blur'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { SymbolView } from 'expo-symbols'
import {
  glassColors,
  GlassReticle,
  LiquidBackground,
  LiquidGlassButton,
  LiquidGlassCard,
} from '@/components/liquid-glass'
import { extractSolanaMint } from '@/lib/qr-parser'

interface QrScannerModalProps {
  visible: boolean
  onClose: () => void
  onMintScanned: (mint: string, raw: string) => void
}

export function QrScannerModal({ visible, onClose, onMintScanned }: QrScannerModalProps) {
  const cameraBackdrop = useRef<ComponentRef<typeof BlurTargetView>>(null)
  const { width, height } = useWindowDimensions()
  const reticleSize = Math.min(294, width - 72, height * 0.4)
  const [permission, requestPermission] = useCameraPermissions()
  const [locked, setLocked] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)

  const handleBarcode = ({ data }: { data: string }) => {
    if (locked) return
    const mint = extractSolanaMint(data)
    if (!mint) {
      setErrorText('QR scanned, but no Solana token mint was found. Try a token or Solana Pay QR.')
      return
    }
    setLocked(true)
    setErrorText(null)
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    onMintScanned(mint, data)
    setTimeout(() => setLocked(false), 1200)
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider>
        <View style={styles.root}>
          <BlurTargetView ref={cameraBackdrop} style={StyleSheet.absoluteFill}>
            {visible && permission?.granted ? (
              <>
                <CameraView
                  style={StyleSheet.absoluteFill}
                  facing="back"
                  barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                  onBarcodeScanned={handleBarcode}
                />
                <LinearGradient
                  colors={['rgba(5,9,16,0.83)', 'rgba(5,9,16,0.04)', 'rgba(5,9,16,0.04)', 'rgba(5,9,16,0.83)']}
                  locations={[0, 0.28, 0.7, 1]}
                  pointerEvents="none"
                  style={StyleSheet.absoluteFill}
                />
              </>
            ) : visible ? (
              <LiquidBackground />
            ) : null}
          </BlurTargetView>

          <SafeAreaView style={styles.overlay} pointerEvents="box-none" edges={['top', 'bottom', 'left', 'right']}>
            <LiquidGlassCard blurTarget={cameraBackdrop} style={styles.header} intensity={49} radius={23}>
              <View style={styles.heading}>
                <Text style={styles.title}>Scan QR code</Text>
                <Text style={styles.subTitle}>Solana tokens and Solana Pay</Text>
              </View>
              <LiquidGlassButton compact label="Close" accessibilityLabel="Close QR scanner" onPress={onClose} />
            </LiquidGlassCard>

            {!permission?.granted ? (
              <View style={styles.permissionStage}>
                <LiquidGlassCard blurTarget={cameraBackdrop} style={styles.permissionCard} radius={24}>
                  {!permission ? (
                    <>
                      <ActivityIndicator color={glassColors.mint} />
                      <Text style={styles.info}>Checking camera permission…</Text>
                    </>
                  ) : (
                    <>
                      <Text style={styles.title}>Camera access needed</Text>
                      <Text style={styles.info}>
                        Allow camera access to scan token QR codes, DexScreener links or Solana Pay QR codes.
                      </Text>
                      <LiquidGlassButton variant="emerald" label="Allow camera" onPress={() => requestPermission()} />
                    </>
                  )}
                </LiquidGlassCard>
              </View>
            ) : (
              <>
                <View style={styles.viewfinder} pointerEvents="none">
                  <GlassReticle size={reticleSize} />
                </View>

                <LiquidGlassCard
                  blurTarget={cameraBackdrop}
                  style={styles.instruction}
                  intensity={49}
                  radius={errorText ? 23 : 999}
                >
                  <SymbolView
                    name={{ android: 'qr_code_scanner', ios: 'qrcode.viewfinder', web: 'qr_code_scanner' }}
                    size={20}
                    tintColor={errorText ? glassColors.amber : glassColors.mint}
                  />
                  <Text style={[styles.hint, errorText && styles.error]} accessibilityLiveRegion="polite">
                    {errorText ?? 'Align the QR code inside the frame'}
                  </Text>
                </LiquidGlassCard>
              </>
            )}
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: glassColors.canvas },
  overlay: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20 },
  header: {
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    padding: 11,
    paddingLeft: 15,
  },
  heading: { flex: 1, gap: 2 },
  title: { color: glassColors.text, fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  subTitle: { color: glassColors.muted, fontSize: 12, lineHeight: 16 },
  permissionStage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  permissionCard: { width: '100%', maxWidth: 365, alignItems: 'center', gap: 12, padding: 18 },
  info: { color: glassColors.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  viewfinder: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  instruction: {
    alignSelf: 'center',
    maxWidth: 380,
    minHeight: 48,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 10,
    gap: 9,
  },
  hint: { flexShrink: 1, color: glassColors.text, fontSize: 13, fontWeight: '600', lineHeight: 18 },
  error: { color: glassColors.amber },
})
