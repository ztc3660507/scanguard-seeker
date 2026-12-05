import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
import { attributionLabel, colors, PillButton, surfaces } from '@/components/liquid-glass'
import { formatPoolAge, formatTokenPrice, formatUsdCompact } from '@/lib/qr-parser'
import type { TokenScanResult } from '@/lib/scanguard-api'

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const verdictThemes = {
  SAFE: { accent: '#059669', fill: '#ECFDF5', track: '#A7E8D0', text: '#047857' },
  CAUTION: { accent: '#D97706', fill: '#FFFBEB', track: '#F7DEAA', text: '#9A580C' },
  DANGER: { accent: '#DC2626', fill: '#FEF2F2', track: '#F5C2C2', text: '#B91C1C' },
}
const dialTicks = Array.from({ length: 30 }, (_, index) => index * 12)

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

  const theme = verdictThemes[result.verdict.level]
  const buySellSplit =
    result.sellPressurePct !== null && Number.isFinite(result.sellPressurePct)
      ? Math.max(0, Math.min(100, result.sellPressurePct))
      : null
  const sellPercent = buySellSplit === null ? null : Math.round(buySellSplit)
  const attribution = result.attribution?.includes(attributionLabel) ? result.attribution : attributionLabel

  return (
    <View style={[surfaces.card, styles.card]}>
      <View style={styles.header}>
        <View style={styles.tokenInfo}>
          <Text accessibilityRole="header" style={styles.symbol} numberOfLines={1}>
            {result.symbol}
          </Text>
          <Text style={styles.name} numberOfLines={1}>
            {result.name}
          </Text>
          <Text style={styles.program}>{result.mintInfo.program}</Text>
        </View>
        <View style={styles.priceInfo}>
          <Text style={styles.price} numberOfLines={1} adjustsFontSizeToFit>
            {formatTokenPrice(result.priceUsd)}
          </Text>
          <Text style={[styles.change, { color: result.priceChange24h >= 0 ? '#137051' : colors.red }]}>
            {result.priceChange24h >= 0 ? '+' : ''}
            {result.priceChange24h.toFixed(2)}% (24h)
          </Text>
        </View>
      </View>

      <View style={[styles.verdict, { backgroundColor: theme.fill }]}>
        <View style={styles.verdictSummary}>
          <ScoreRing score={result.verdict.score} theme={theme} />
          <View style={styles.verdictCopy}>
            <Text style={[styles.verdictLevel, { color: theme.text }]}>{result.verdict.level}</Text>
            <Text style={styles.verdictHeadline}>{result.verdict.headline}</Text>
            {result.gtScore !== null ? <Text style={styles.meta}>GT Score {result.gtScore.toFixed(0)}</Text> : null}
          </View>
        </View>
        {result.verdict.reasons.map((reason, index) => (
          <View key={index} style={styles.reasonRow}>
            <View style={[styles.reasonDot, { backgroundColor: theme.accent }]} />
            <Text style={styles.reason}>{reason}</Text>
          </View>
        ))}
      </View>

      <View style={styles.metrics}>
        <View style={styles.metricRow}>
          <MetricTile
            label="Top pool depth"
            value={formatUsdCompact(result.liquidityUsd)}
            detail={result.topPoolName}
          />
          <MetricTile label="24h volume" value={formatUsdCompact(result.vol24hUsd)} />
        </View>
        <View style={styles.metricRow}>
          <MetricTile
            label="Top 10 holders"
            value={result.top10Pct !== null ? `${result.top10Pct.toFixed(1)}%` : 'N/A'}
            detail="Holder share"
          />
          <MetricTile label="Top pool age" value={formatPoolAge(result.poolAgeHours)} />
        </View>
        <View style={styles.metricRow}>
          <MetricTile
            label="Mint authority"
            detail="On-chain 82B"
            {...authorityMetric(result.mintInfo.mintAuthorityRevoked, '#9A580C')}
          />
          <MetricTile
            label="Freeze authority"
            detail={result.mintInfo.slot > 0 ? `Slot #${result.mintInfo.slot.toLocaleString('en-US')}` : 'Solana RPC'}
            {...authorityMetric(result.mintInfo.freezeAuthorityRevoked, '#B91C1C')}
          />
        </View>

        <View style={styles.pressureTile}>
          <View style={styles.pressureRow}>
            <Text style={styles.pressureTitle}>Buy vs Sell</Text>
            <Text style={styles.meta}>{result.recentTradesCount} recent trades</Text>
          </View>
          <View style={styles.pressureTrack}>
            {buySellSplit !== null ? (
              <>
                <View style={[styles.buyFill, { width: `${100 - buySellSplit}%` }]} />
                <View style={[styles.sellFill, { width: `${buySellSplit}%` }]} />
              </>
            ) : null}
          </View>
          {sellPercent === null ? (
            <Text style={styles.meta}>Trade split unavailable</Text>
          ) : (
            <View style={styles.pressureRow}>
              <Text style={[styles.pressureLegend, styles.buyText]}>Buys {100 - sellPercent}%</Text>
              <Text style={[styles.pressureLegend, styles.sellText]}>Sells {sellPercent}%</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <PillButton
          variant="ink"
          icon="checkmark-circle-outline"
          busy={stamping}
          label={stamping ? 'Stamping check…' : account ? 'Stamp on-chain · 0-SOL memo' : 'Connect and stamp on-chain'}
          onPress={handleStampOnChain}
        />
        <View style={styles.actionRow}>
          <PillButton
            label={alertSaved ? 'Alert saved' : 'Set −5% alert'}
            accessibilityLabel="Set minus five percent push alert"
            haptic={false}
            style={styles.action}
            onPress={handleQuickAlert}
          />
          <PillButton
            variant="green"
            label="Swap on Jupiter"
            haptic={false}
            style={styles.action}
            onPress={handleOpenJupiter}
          />
        </View>
      </View>

      {stampSig ? (
        <Pressable
          accessibilityRole="link"
          onPress={() => WebBrowser.openBrowserAsync(`https://explorer.solana.com/tx/${stampSig}${explorerCluster}`)}
          style={({ pressed }) => [styles.receipt, pressed && styles.pressed]}
        >
          <Text style={styles.receiptTitle}>On-chain safety receipt · {selectedNetwork.label}</Text>
          <Text style={styles.receiptSig} numberOfLines={1}>
            Tx {stampSig}
          </Text>
          <View style={styles.receiptLink}>
            <Text style={styles.receiptTitle}>View on Solana Explorer</Text>
            <Ionicons name="open-outline" size={13} color={colors.link} />
          </View>
        </Pressable>
      ) : null}
      {stampErr ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {stampErr}
        </Text>
      ) : null}

      <View style={styles.footer}>
        <Text style={styles.attribution}>{attribution}</Text>
        <Text style={styles.meta}>{result.latencyMs}ms · Zero-Key Proxy</Text>
      </View>
    </View>
  )
}

function authorityMetric(revoked: boolean | null, activeColor: string) {
  if (revoked === true) return { value: 'Revoked', color: '#047857' }
  if (revoked === false) return { value: 'Active', color: activeColor }
  return { value: 'Unverified', color: colors.muted }
}

function ScoreRing({ score, theme }: { score: number; theme: (typeof verdictThemes)[keyof typeof verdictThemes] }) {
  const filled = Math.round((Math.min(100, Math.max(0, score)) / 100) * dialTicks.length)

  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`Score ${score} out of 100`} style={styles.dial}>
      {dialTicks.map((angle, index) => (
        <View
          key={angle}
          style={[StyleSheet.absoluteFill, styles.tickAnchor, { transform: [{ rotate: `${angle}deg` }] }]}
        >
          <View style={[styles.tick, { backgroundColor: index < filled ? theme.accent : theme.track }]} />
        </View>
      ))}
      <Text style={styles.score} maxFontSizeMultiplier={1.25}>
        {score}
      </Text>
      <Text style={styles.scoreScale} maxFontSizeMultiplier={1.25}>
        / 100
      </Text>
    </View>
  )
}

function MetricTile({
  label,
  value,
  detail,
  color,
}: {
  label: string
  value: string
  detail?: string
  color?: string
}) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color: color ?? colors.ink }]}>{value}</Text>
      {detail ? <Text style={styles.meta}>{detail}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { padding: 15, gap: 14, borderRadius: 26 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  tokenInfo: { flex: 1, alignItems: 'flex-start', gap: 2 },
  symbol: { color: colors.ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.55 },
  name: { color: colors.muted, fontSize: 13 },
  program: {
    color: colors.link,
    backgroundColor: colors.sky,
    borderRadius: 8,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: '700',
  },
  priceInfo: { alignItems: 'flex-end', maxWidth: '50%', gap: 3 },
  price: { color: colors.ink, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  verdict: { gap: 8, borderRadius: 19, padding: 12 },
  verdictSummary: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 3 },
  verdictCopy: { flex: 1, gap: 3 },
  verdictLevel: { fontWeight: '800', fontSize: 12, letterSpacing: 0.6 },
  verdictHeadline: { color: colors.ink, fontWeight: '800', fontSize: 17, lineHeight: 22 },
  dial: {
    width: 78,
    height: 78,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 39,
    backgroundColor: 'rgba(255,255,255,0.74)',
  },
  tickAnchor: { alignItems: 'center', paddingTop: 4 },
  tick: { width: 2, height: 5, borderRadius: 2 },
  score: {
    color: colors.ink,
    fontSize: 26,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  scoreScale: { color: colors.muted, fontSize: 10, fontWeight: '700', includeFontPadding: false },
  meta: { color: colors.muted, fontSize: 11.5, lineHeight: 16 },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  reasonDot: { width: 5, height: 5, borderRadius: 3, marginTop: 7 },
  reason: { flex: 1, color: colors.ink, fontSize: 13, lineHeight: 19 },
  metrics: { gap: 8 },
  metricRow: { flexDirection: 'row', gap: 8 },
  metric: {
    flex: 1,
    minWidth: 0,
    borderRadius: 15,
    backgroundColor: colors.tile,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 3,
  },
  metricLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  metricValue: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pressureTile: { borderRadius: 15, backgroundColor: colors.tile, padding: 11, gap: 7 },
  pressureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 5,
  },
  pressureTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  pressureTrack: { flexDirection: 'row', height: 8, borderRadius: 999, backgroundColor: '#E5E5EA', overflow: 'hidden' },
  buyFill: { backgroundColor: '#34C759' },
  sellFill: { backgroundColor: '#FF3B30' },
  pressureLegend: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  buyText: { color: '#137051' },
  sellText: { color: '#B91C1C' },
  actions: { gap: 8 },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  receipt: { borderRadius: 15, backgroundColor: colors.sky, padding: 11, gap: 4 },
  receiptTitle: { color: colors.link, fontWeight: '700', fontSize: 12 },
  receiptSig: { color: colors.ink, fontSize: 11, fontFamily: 'monospace' },
  receiptLink: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  pressed: { opacity: 0.65 },
  error: { color: '#B91C1C', fontSize: 13, lineHeight: 18 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  attribution: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
})
