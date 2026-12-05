import React, { useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { extractSolanaMint } from '@/lib/qr-parser'

interface QrScannerModalProps {
  visible: boolean
  onClose: () => void
  onMintScanned: (mint: string, raw: string) => void
}

export function QrScannerModal({ visible, onClose, onMintScanned }: QrScannerModalProps) {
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
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.topBar}>
          <Text style={styles.topTitle}>Scan Token or Solana Pay QR</Text>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>

        {!permission ? (
          <View style={styles.centerBox}>
            <Text style={styles.infoText}>Checking camera permission...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={styles.centerBox}>
            <Text style={styles.permTitle}>Camera access needed</Text>
            <Text style={styles.infoText}>
              Point your phone at any Solana token QR code, DexScreener QR, or Solana Pay link for an instant
              buy-check before swapping.
            </Text>
            <Pressable
              onPress={() => requestPermission()}
              style={styles.allowBtn}
            >
              <Text style={styles.allowText}>Allow Camera</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcode}
            />
            <View style={styles.overlay}>
              <View style={styles.reticle} />
              <Text style={styles.hint}>Align QR code inside frame</Text>
              {errorText ? <Text style={styles.errBanner}>{errorText}</Text> : null}
            </View>
          </View>
        )}
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090D12' },
  topBar: {
    paddingTop: 52,
    paddingHorizontal: 20,
    paddingBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  topTitle: { color: '#F8FAFC', fontSize: 17, fontWeight: '700' },
  closeBtn: {
    backgroundColor: '#1E293B',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  closeText: { color: '#E2E8F0', fontSize: 13, fontWeight: '600' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, gap: 14 },
  permTitle: { color: '#F8FAFC', fontSize: 20, fontWeight: '700' },
  infoText: { color: '#94A3B8', fontSize: 14, textAlign: 'center', lineHeight: 20 },
  allowBtn: {
    marginTop: 8,
    backgroundColor: '#10B981',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 14,
  },
  allowText: { color: '#052E16', fontSize: 15, fontWeight: '700' },
  cameraWrap: { flex: 1, position: 'relative' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  reticle: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#10B981',
    backgroundColor: 'rgba(16, 185, 129, 0.06)',
  },
  hint: {
    marginTop: 18,
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
    backgroundColor: 'rgba(9, 13, 18, 0.72)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
  },
  errBanner: {
    marginTop: 12,
    color: '#FDE68A',
    backgroundColor: 'rgba(120, 53, 15, 0.85)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    fontSize: 12,
    textAlign: 'center',
  },
})
