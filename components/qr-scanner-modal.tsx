import { useRef, useState } from 'react'
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { NavigationBar } from 'expo-navigation-bar'
import { StatusBar } from 'expo-status-bar'
import { PillButton } from '@/components/liquid-glass'
import { extractSolanaMint } from '@/lib/qr-parser'

interface QrScannerModalProps {
  onClose: () => void
  onMintScanned: (mint: string, raw: string) => void
}

const mintLight = '#70FFD0'
const amberLight = '#FFD384'

export function QrScannerModal({ onClose, onMintScanned }: QrScannerModalProps) {
  const scanLocked = useRef(false)
  const { width, height } = useWindowDimensions()
  const reticleSize = Math.min(284, width - 64, height * 0.4)
  const [permission, requestPermission] = useCameraPermissions()
  const [errorText, setErrorText] = useState<string | null>(null)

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

  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider>
        <View style={styles.root}>
          <StatusBar style="light" />
          <NavigationBar style="light" />
          {permission?.granted ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleBarcode}
              />
              <LinearGradient
                colors={['rgba(5,9,16,0.76)', 'rgba(5,9,16,0.02)', 'rgba(5,9,16,0.02)', 'rgba(5,9,16,0.8)']}
                locations={[0, 0.28, 0.7, 1]}
                pointerEvents="none"
                style={StyleSheet.absoluteFill}
              />
            </>
          ) : null}

          <SafeAreaView style={styles.overlay} pointerEvents="box-none">
            <View style={[styles.hud, styles.header]}>
              <View style={styles.heading}>
                <Text accessibilityRole="header" style={styles.title}>
                  Scan QR code
                </Text>
                <Text style={styles.subtitle}>Solana tokens and Solana Pay</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close QR scanner"
                onPress={onClose}
                style={({ pressed }) => [styles.close, pressed && styles.pressed]}
              >
                <Ionicons name="close" size={25} color="#FFFFFF" />
              </Pressable>
            </View>

            {permission?.granted ? (
              <>
                <View style={styles.stage} pointerEvents="none">
                  <View style={[styles.reticle, { width: reticleSize, height: reticleSize }]}>
                    <View style={[styles.corner, styles.topLeft]} />
                    <View style={[styles.corner, styles.topRight]} />
                    <View style={[styles.corner, styles.bottomLeft]} />
                    <View style={[styles.corner, styles.bottomRight]} />
                  </View>
                </View>
                <View style={[styles.hud, styles.instruction, errorText && styles.instructionError]}>
                  <Ionicons
                    name={errorText ? 'alert-circle-outline' : 'scan-outline'}
                    size={21}
                    color={errorText ? amberLight : mintLight}
                  />
                  <Text style={[styles.hint, errorText && styles.error]} accessibilityLiveRegion="polite">
                    {errorText ?? 'Align the QR code inside the frame'}
                  </Text>
                </View>
              </>
            ) : (
              <View style={styles.stage}>
                <View style={[styles.hud, styles.permissionCard]}>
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
                </View>
              </View>
            )}
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#080D16' },
  overlay: { flex: 1, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 20 },
  hud: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(238,250,255,0.34)',
    backgroundColor: 'rgba(17,25,38,0.82)',
  },
  header: {
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    borderRadius: 999,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    paddingRight: 7,
    paddingLeft: 16,
    gap: 10,
  },
  heading: { flex: 1, gap: 2 },
  title: { color: '#FFFFFF', fontSize: 18, fontWeight: '800', letterSpacing: -0.25 },
  subtitle: { color: '#D2DAE2', fontSize: 12, lineHeight: 16 },
  close: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  pressed: { opacity: 0.62 },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  permissionCard: { width: '100%', maxWidth: 360, alignItems: 'center', gap: 12, padding: 20, borderRadius: 24 },
  info: { color: '#E2EBF3', fontSize: 14, lineHeight: 20, textAlign: 'center' },
  reticle: {
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(112,255,208,0.28)',
    boxShadow: '0 0 18px rgba(56,255,190,0.18)',
  },
  corner: { position: 'absolute', width: 34, height: 34, borderColor: mintLight },
  topLeft: { top: -1, left: -1, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 24 },
  topRight: { top: -1, right: -1, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 24 },
  bottomLeft: { bottom: -1, left: -1, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 24 },
  bottomRight: { bottom: -1, right: -1, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 24 },
  instruction: {
    alignSelf: 'center',
    maxWidth: 380,
    minHeight: 48,
    borderRadius: 999,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 15,
    paddingVertical: 9,
  },
  instructionError: { borderRadius: 23 },
  hint: { flexShrink: 1, color: '#FFFFFF', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  error: { color: amberLight },
})
