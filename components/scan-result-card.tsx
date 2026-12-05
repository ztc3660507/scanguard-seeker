import React, { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
import { formatPoolAge, formatTokenPrice, formatUsdCompact } from '@/lib/qr-parser'
import type { TokenScanResult } from '@/lib/scanguard-api'

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

interface ScanResultCardProps {
  result: TokenScanResult
  onCreateAlert: (result: TokenScanResult) => Promise<void>
}

export function ScanResultCard({ result, onCreateAlert }: ScanResultCardProps) {
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()

  const [stamping, setStamping] = useState(false)
  const [stampSig, setStampSig] = useState<string | null>(null)
  const [stampErr, setStampErr] = useState<string | null>(null)
  const [alertSaved, setAlertSaved] = useState(false)

  const badgeColors =
    result.verdict.level === 'SAFE'
      ? { bg: '#064E3B', border: '#10B981', text: '#6EE7B7' }
      : result.verdict.level === 'CAUTION'
        ? { bg: '#451A03', border: '#F59E0B', text: '#FDE68A' }
        : { bg: '#450A0A', border: '#EF4444', text: '#FCA5A5' }

  const handleStampOnChain = async () => {
    setStamping(true)
    setStampErr(null)
    setStampSig(null)
    try {
      const activeAccount = account ?? (await connect())
      if (!activeAccount?.publicKey) {
        throw new Error('Wallet connection cancelled.')
      }

      const {
        context: { slot: minContextSlot },
        value: latestBlockhash,
      } = await connection.getLatestBlockhashAndContext('confirmed')

      const memoText = `ScanGuard|${result.symbol}|score=${result.verdict.score}|${result.verdict.level}|price=${result.priceUsd.toPrecision(5)}|liq=${Math.round(result.liquidityUsd)}|mintRevoked=${String(result.mintInfo.mintAuthorityRevoked)}|DataByCoinGeckoAPI`

      const message = new TransactionMessage({
        payerKey: activeAccount.publicKey,
        recentBlockhash: latestBlockhash.blockhash,
        instructions: [createMemoInstruction(memoText, [activeAccount.publicKey])],
      }).compileToLegacyMessage()

      const tx = new VersionedTransaction(message)
      const sig = await signAndSendTransactions(tx, minContextSlot)
      const sigStr = Array.isArray(sig) ? sig[0] : sig

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setStampSig(String(sigStr))
    } catch (err) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
      setStampErr(err instanceof Error ? err.message : 'Transaction failed')
    } finally {
      setStamping(false)
    }
  }

  const handleQuickAlert = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
    await onCreateAlert(result)
    setAlertSaved(true)
    setTimeout(() => setAlertSaved(false), 2500)
  }

  const handleOpenJupiter = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    const url = `https://jup.ag/swap/${USDC_MINT}-${result.mint}`
    await WebBrowser.openBrowserAsync(url)
  }

  const explorerCluster = selectedNetwork.id.includes('devnet') ? '?cluster=devnet' : ''

  return (
    <View style={styles.card}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <View style={styles.titleLine}>
            <Text style={styles.symbol}>{result.symbol}</Text>
            <Text style={styles.programPill}>{result.mintInfo.program}</Text>
          </View>
          <Text style={styles.name} numberOfLines={1}>
            {result.name}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={styles.price}>{formatTokenPrice(result.priceUsd)}</Text>
          <Text
            style={[
              styles.change,
              { color: result.priceChange24h >= 0 ? '#34D399' : '#F87171' },
            ]}
          >
            {result.priceChange24h >= 0 ? '+' : ''}
            {result.priceChange24h.toFixed(2)}% (24h)
          </Text>
        </View>
      </View>

      {/* Plain-English Safety Verdict */}
      <View
        style={[
          styles.verdictBox,
          { backgroundColor: badgeColors.bg, borderColor: badgeColors.border },
        ]}
      >
        <View style={styles.verdictHeader}>
          <Text style={[styles.verdictLevel, { color: badgeColors.text }]}>
            {result.verdict.level} · {result.verdict.score}/100
          </Text>
          {result.gtScore !== null ? (
            <Text style={styles.gtText}>GT Score {result.gtScore.toFixed(0)}</Text>
          ) : null}
        </View>
        <Text style={styles.verdictHeadline}>{result.verdict.headline}</Text>
        {result.verdict.reasons.map((r, i) => (
          <Text key={i} style={styles.reasonLine}>
            • {r}
          </Text>
        ))}
      </View>

      {/* 6 Plain-English Key Metrics */}
      <View style={styles.grid}>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Top Pool Depth</Text>
          <Text style={styles.metricVal}>{formatUsdCompact(result.liquidityUsd)}</Text>
          <Text style={styles.metricSub} numberOfLines={1}>
            {result.topPoolName}
          </Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>24h Volume</Text>
          <Text style={styles.metricVal}>{formatUsdCompact(result.vol24hUsd)}</Text>
          <Text style={styles.metricSub}>{formatPoolAge(result.poolAgeHours)}</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Top-10 Whales</Text>
          <Text style={styles.metricVal}>
            {result.top10Pct !== null ? `${result.top10Pct.toFixed(1)}%` : 'N/A'}
          </Text>
          <Text style={styles.metricSub}>Holder share</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Recent Sells</Text>
          <Text style={styles.metricVal}>
            {result.sellPressurePct !== null ? `${result.sellPressurePct.toFixed(0)}%` : 'N/A'}
          </Text>
          <Text style={styles.metricSub}>{result.recentTradesCount} live trades</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Mint Authority</Text>
          <Text
            style={[
              styles.metricVal,
              {
                color:
                  result.mintInfo.mintAuthorityRevoked === true
                    ? '#34D399'
                    : result.mintInfo.mintAuthorityRevoked === false
                      ? '#FBBF24'
                      : '#94A3B8',
              },
            ]}
          >
            {result.mintInfo.mintAuthorityRevoked === true
              ? 'Revoked'
              : result.mintInfo.mintAuthorityRevoked === false
                ? 'Active'
                : 'Unverified'}
          </Text>
          <Text style={styles.metricSub}>On-chain 82B</Text>
        </View>
        <View style={styles.metric}>
          <Text style={styles.metricLabel}>Freeze Auth</Text>
          <Text
            style={[
              styles.metricVal,
              {
                color:
                  result.mintInfo.freezeAuthorityRevoked === true
                    ? '#34D399'
                    : result.mintInfo.freezeAuthorityRevoked === false
                      ? '#F87171'
                      : '#94A3B8',
              },
            ]}
          >
            {result.mintInfo.freezeAuthorityRevoked === true
              ? 'Revoked'
              : result.mintInfo.freezeAuthorityRevoked === false
                ? 'Active'
                : 'Unverified'}
          </Text>
          <Text style={styles.metricSub}>
            {result.mintInfo.slot > 0 ? `Slot #${result.mintInfo.slot.toLocaleString('en-US')}` : 'Solana RPC'}
          </Text>
        </View>
      </View>

      {/* Primary Native Actions */}
      <View style={styles.actions}>
        <Pressable
          onPress={handleStampOnChain}
          disabled={stamping}
          style={[styles.primaryBtn, stamping && { opacity: 0.65 }]}
        >
          {stamping ? (
            <ActivityIndicator color="#FFFFFF" size="small" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {account ? 'Stamp Check On-Chain (MWA 0-SOL Memo)' : 'Connect MWA & Stamp On-Chain'}
            </Text>
          )}
        </Pressable>

        <View style={styles.rowBtns}>
          <Pressable onPress={handleQuickAlert} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>
              {alertSaved ? 'Push Alert Active!' : 'Set -5% Push Alert'}
            </Text>
          </Pressable>
          <Pressable onPress={handleOpenJupiter} style={styles.swapBtn}>
            <Text style={styles.swapBtnText}>Swap on Jupiter</Text>
          </Pressable>
        </View>
      </View>

      {stampSig ? (
        <Pressable
          onPress={() =>
            WebBrowser.openBrowserAsync(`https://explorer.solana.com/tx/${stampSig}${explorerCluster}`)
          }
          style={styles.receiptBox}
        >
          <Text style={styles.receiptTitle}>On-Chain Safety Receipt Confirmed ({selectedNetwork.label})</Text>
          <Text style={styles.receiptSig} numberOfLines={1}>
            Tx: {stampSig}
          </Text>
          <Text style={styles.receiptLink}>Tap to view on Solana Explorer →</Text>
        </Pressable>
      ) : null}

      {stampErr ? <Text style={styles.errText}>{stampErr}</Text> : null}

      <View style={styles.footerRow}>
        <Text style={styles.footerText}>{result.attribution}</Text>
        <Text style={styles.footerText}>{result.latencyMs}ms · Zero-Key Proxy</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#121923',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#1F2A38',
    padding: 16,
    gap: 14,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  symbol: { color: '#F8FAFC', fontSize: 22, fontWeight: '800' },
  programPill: {
    color: '#A5B4FC',
    backgroundColor: '#1E1B4B',
    fontSize: 10,
    fontWeight: '700',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    overflow: 'hidden',
  },
  name: { color: '#94A3B8', fontSize: 13, marginTop: 2 },
  price: { color: '#F8FAFC', fontSize: 20, fontWeight: '700' },
  change: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  verdictBox: { borderRadius: 16, borderWidth: 1, padding: 13, gap: 5 },
  verdictHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  verdictLevel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  gtText: { color: '#CBD5E1', fontSize: 11, fontWeight: '600' },
  verdictHeadline: { color: '#F8FAFC', fontSize: 16, fontWeight: '700', marginBottom: 2 },
  reasonLine: { color: '#E2E8F0', fontSize: 12.5, lineHeight: 18 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: {
    width: '31.2%',
    backgroundColor: '#0C1219',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#1C2634',
    padding: 10,
  },
  metricLabel: { color: '#64748B', fontSize: 10.5, fontWeight: '600' },
  metricVal: { color: '#F8FAFC', fontSize: 14, fontWeight: '700', marginTop: 3 },
  metricSub: { color: '#64748B', fontSize: 10, marginTop: 2 },
  actions: { gap: 9 },
  primaryBtn: {
    backgroundColor: '#7C3AED',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  rowBtns: { flexDirection: 'row', gap: 9 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { color: '#E2E8F0', fontSize: 12.5, fontWeight: '700' },
  swapBtn: {
    flex: 1,
    backgroundColor: '#10B981',
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
  },
  swapBtnText: { color: '#052E16', fontSize: 12.5, fontWeight: '800' },
  receiptBox: {
    backgroundColor: '#052E16',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: 14,
    padding: 11,
    gap: 3,
  },
  receiptTitle: { color: '#6EE7B7', fontSize: 12, fontWeight: '700' },
  receiptSig: { color: '#D1FAE5', fontSize: 11, fontFamily: 'monospace' },
  receiptLink: { color: '#34D399', fontSize: 11.5, fontWeight: '700', marginTop: 2 },
  errText: { color: '#FCA5A5', fontSize: 12, textAlign: 'center' },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#1C2634',
  },
  footerText: { color: '#64748B', fontSize: 11 },
})
