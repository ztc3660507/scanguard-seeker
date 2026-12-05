import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import * as WebBrowser from 'expo-web-browser'
import { TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
import { glassColors, LiquidGlassButton, LiquidGlassCard } from '@/components/liquid-glass'
import { formatPoolAge, formatTokenPrice, formatUsdCompact } from '@/lib/qr-parser'
import type { TokenScanResult } from '@/lib/scanguard-api'

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const verdictThemes = {
  SAFE: { accent: glassColors.mint, rim: 'rgba(126,245,201,0.33)', wash: 'rgba(24,144,108,0.24)' },
  CAUTION: { accent: glassColors.amber, rim: 'rgba(255,210,126,0.37)', wash: 'rgba(152,101,32,0.27)' },
  DANGER: { accent: glassColors.coral, rim: 'rgba(255,144,155,0.38)', wash: 'rgba(154,50,76,0.27)' },
}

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
  const attribution = result.attribution?.includes('Data by CoinGecko API')
    ? result.attribution
    : 'Data by CoinGecko API'

  return (
    <LiquidGlassCard style={styles.card} radius={28} intensity={46}>
      <View style={styles.header}>
        <View style={styles.tokenInfo}>
          <Text style={styles.symbol} numberOfLines={1}>
            {result.symbol}
          </Text>
          <Text style={styles.name} numberOfLines={1}>
            {result.name}
          </Text>
          <Text style={styles.program}>{result.mintInfo.program}</Text>
        </View>
        <View style={styles.priceInfo}>
          <Text style={styles.price}>{formatTokenPrice(result.priceUsd)}</Text>
          <Text style={[styles.change, { color: result.priceChange24h >= 0 ? glassColors.mint : glassColors.coral }]}>
            {result.priceChange24h >= 0 ? '+' : ''}
            {result.priceChange24h.toFixed(2)}% (24h)
          </Text>
        </View>
      </View>

      <View style={[styles.verdict, { borderColor: theme.rim }]}>
        <LinearGradient
          colors={[theme.wash, 'rgba(6,14,23,0.38)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.verdictSummary}>
          <ScoreRing score={result.verdict.score} theme={theme} />
          <View style={styles.verdictCopy}>
            <Text style={[styles.verdictLevel, { color: theme.accent }]}>{result.verdict.level}</Text>
            <Text style={styles.verdictHeadline}>{result.verdict.headline}</Text>
            {result.gtScore !== null ? <Text style={styles.metaText}>GT Score {result.gtScore.toFixed(0)}</Text> : null}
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
        <View style={styles.marketMetrics}>
          <MetricTile
            label="Top pool depth"
            value={formatUsdCompact(result.liquidityUsd)}
            detail={result.topPoolName}
          />
          <MetricTile
            label="24h volume"
            value={formatUsdCompact(result.vol24hUsd)}
            detail={formatPoolAge(result.poolAgeHours)}
          />
        </View>
        <View style={styles.authorityMetrics}>
          <MetricTile
            label="Top-10 holders"
            value={result.top10Pct !== null ? `${result.top10Pct.toFixed(1)}%` : 'N/A'}
            detail="Holder share"
          />
          <MetricTile
            label="Mint authority"
            detail="On-chain 82B"
            {...authorityMetric(result.mintInfo.mintAuthorityRevoked, glassColors.amber)}
          />
          <MetricTile
            label="Freeze authority"
            detail={result.mintInfo.slot > 0 ? `Slot #${result.mintInfo.slot.toLocaleString('en-US')}` : 'Solana RPC'}
            {...authorityMetric(result.mintInfo.freezeAuthorityRevoked, glassColors.coral)}
          />
        </View>

        <View style={styles.pressureTile}>
          <View style={styles.pressureRow}>
            <Text style={styles.pressureTitle}>Sell pressure</Text>
            <Text style={styles.metaText}>{result.recentTradesCount} recent trades</Text>
          </View>
          <View style={styles.pressureTrack}>
            {buySellSplit !== null ? (
              <>
                <LinearGradient
                  colors={[glassColors.mint, glassColors.emerald]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ width: `${100 - buySellSplit}%` }}
                />
                <LinearGradient
                  colors={['#DD627C', glassColors.coral]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ width: `${buySellSplit}%` }}
                />
              </>
            ) : null}
          </View>
          {sellPercent === null ? (
            <Text style={styles.metaText}>Trade split unavailable</Text>
          ) : (
            <View style={styles.pressureRow}>
              <Text style={[styles.pressureLegend, { color: glassColors.mint }]}>Buys {100 - sellPercent}%</Text>
              <Text style={[styles.pressureLegend, { color: glassColors.coral }]}>Sells {sellPercent}%</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <LiquidGlassButton
          variant="violet"
          busy={stamping}
          label={
            stamping ? 'Stamping check…' : account ? 'Stamp on-chain · 0-SOL memo' : 'Connect MWA and stamp on-chain'
          }
          onPress={handleStampOnChain}
        />
        <View style={styles.actionRow}>
          <LiquidGlassButton
            label={alertSaved ? 'Push alert active' : 'Set -5% Push Alert'}
            haptic={false}
            style={styles.action}
            onPress={handleQuickAlert}
          />
          <LiquidGlassButton
            variant="emerald"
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
          <Text style={styles.receiptLink}>View on Solana Explorer ↗</Text>
        </Pressable>
      ) : null}
      {stampErr ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {stampErr}
        </Text>
      ) : null}

      <View style={styles.footer}>
        <Text style={styles.attribution}>{attribution}</Text>
        <Text style={styles.metaText}>{result.latencyMs}ms · Zero-Key Proxy</Text>
      </View>
    </LiquidGlassCard>
  )
}

function authorityMetric(revoked: boolean | null, activeColor: string) {
  if (revoked === true) return { value: 'Revoked', color: glassColors.mint }
  if (revoked === false) return { value: 'Active', color: activeColor }
  return { value: 'Unverified', color: glassColors.muted }
}

const dialTicks = Array.from({ length: 30 }, (_, index) => index * 12)

function ScoreRing({ score, theme }: { score: number; theme: (typeof verdictThemes)[keyof typeof verdictThemes] }) {
  const filled = Math.round((Math.min(100, Math.max(0, score)) / 100) * dialTicks.length)

  return (
    <View accessible accessibilityRole="text" accessibilityLabel={`Score ${score} out of 100`} style={styles.dial}>
      <LinearGradient
        colors={[theme.wash, 'rgba(6,15,23,0.64)']}
        style={[StyleSheet.absoluteFill, styles.dialSurface, { borderColor: theme.rim }]}
      />
      {dialTicks.map((angle, index) => (
        <View
          key={angle}
          style={[StyleSheet.absoluteFill, styles.tickAnchor, { transform: [{ rotate: `${angle}deg` }] }]}
        >
          <View style={[styles.tick, { backgroundColor: index < filled ? theme.accent : 'rgba(204,223,239,0.18)' }]} />
        </View>
      ))}
      <Text style={styles.score} maxFontSizeMultiplier={1.3}>
        {score}
      </Text>
      <Text style={styles.scoreScale} maxFontSizeMultiplier={1.3}>
        / 100
      </Text>
    </View>
  )
}

function MetricTile({ label, value, detail, color }: { label: string; value: string; detail: string; color?: string }) {
  return (
    <View style={styles.metric}>
      <LinearGradient
        colors={['rgba(189,220,238,0.09)', 'rgba(12,28,42,0.22)']}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      />
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color: color ?? glassColors.text }]}>{value}</Text>
      <Text style={styles.metricDetail}>{detail}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { padding: 15, gap: 15 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  tokenInfo: { flex: 1, alignItems: 'flex-start', gap: 3 },
  symbol: { color: glassColors.text, fontSize: 25, fontWeight: '800', letterSpacing: -0.55 },
  name: { color: glassColors.muted, fontSize: 13 },
  program: {
    color: glassColors.lilac,
    backgroundColor: 'rgba(142,106,245,0.18)',
    borderRadius: 8,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontSize: 10.5,
    fontWeight: '700',
  },
  priceInfo: { alignItems: 'flex-end', maxWidth: '49%', gap: 3 },
  price: { color: glassColors.text, fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  verdict: { gap: 8, borderWidth: 1, borderRadius: 20, padding: 12, overflow: 'hidden' },
  verdictSummary: { flexDirection: 'row', alignItems: 'center', gap: 13, marginBottom: 2 },
  verdictCopy: { flex: 1, gap: 4 },
  verdictLevel: { fontWeight: '800', fontSize: 12, letterSpacing: 0.8 },
  verdictHeadline: { color: glassColors.text, fontWeight: '700', fontSize: 17, lineHeight: 22 },
  dial: { width: 94, height: 94, justifyContent: 'center', alignItems: 'center', borderRadius: 47, overflow: 'hidden' },
  dialSurface: { borderRadius: 47, borderWidth: 1 },
  tickAnchor: { alignItems: 'center', paddingTop: 5 },
  tick: { width: 2, height: 5, borderRadius: 2 },
  score: {
    color: glassColors.text,
    fontSize: 30,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  scoreScale: { color: glassColors.muted, fontSize: 11, fontWeight: '700', includeFontPadding: false },
  metaText: { color: glassColors.muted, fontSize: 11.5, lineHeight: 16 },
  reasonRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  reasonDot: { width: 4, height: 4, borderRadius: 2, marginTop: 7 },
  reason: { flex: 1, color: '#D5E4ED', fontSize: 12.5, lineHeight: 18 },
  metrics: { gap: 8 },
  marketMetrics: { flexDirection: 'row', gap: 8 },
  authorityMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: {
    flex: 1,
    minWidth: 86,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(186,220,236,0.18)',
    backgroundColor: 'rgba(14,29,43,0.45)',
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 9,
    gap: 3,
  },
  metricLabel: { color: glassColors.muted, fontSize: 11, fontWeight: '600' },
  metricValue: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  metricDetail: { color: glassColors.muted, fontSize: 10.5, lineHeight: 14 },
  pressureTile: {
    borderRadius: 15,
    borderWidth: 1,
    borderColor: 'rgba(186,220,236,0.18)',
    backgroundColor: 'rgba(12,27,40,0.47)',
    padding: 10,
    gap: 7,
  },
  pressureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 5,
  },
  pressureTitle: { color: glassColors.text, fontSize: 13, fontWeight: '700' },
  pressureTrack: {
    flexDirection: 'row',
    height: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(161,196,216,0.16)',
    overflow: 'hidden',
  },
  pressureLegend: { fontSize: 11.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  actions: { gap: 8 },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  receipt: {
    borderWidth: 1,
    borderColor: 'rgba(117,236,195,0.32)',
    backgroundColor: 'rgba(16,128,97,0.18)',
    borderRadius: 15,
    padding: 11,
    gap: 4,
  },
  receiptTitle: { color: glassColors.mint, fontWeight: '700', fontSize: 12.5 },
  receiptSig: { color: glassColors.text, fontSize: 11, fontFamily: 'monospace' },
  receiptLink: { color: glassColors.mint, fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  error: { color: glassColors.coral, fontSize: 13, lineHeight: 18 },
  footer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    paddingTop: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(186,220,236,0.22)',
  },
  attribution: { color: glassColors.muted, fontSize: 11.5, fontWeight: '700' },
})
