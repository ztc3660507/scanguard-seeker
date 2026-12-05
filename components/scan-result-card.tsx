import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
import { attributionLabel, colors, LiquidRow, PillButton, surfaces } from '@/components/liquid-glass'
import { type MessageKey, networkLabel, type Translate, useI18n } from '@/lib/i18n'
import { formatPoolAge, formatTokenPrice, formatUsdCompact } from '@/lib/qr-parser'
import type { TokenScanResult } from '@/lib/scanguard-api'

const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const verdictThemes = {
  SAFE: { label: 'result.safe', accent: '#059669', fill: '#ECFDF5', track: '#A7E8D0', text: '#0A563C' },
  CAUTION: { label: 'result.caution', accent: '#D97706', fill: '#FFFBEB', track: '#F7DEAA', text: '#753709' },
  DANGER: { label: 'result.danger', accent: '#DC2626', fill: '#FEF2F2', track: '#F5C2C2', text: colors.red },
} as const
const dialTicks = Array.from({ length: 30 }, (_, index) => index * 12)

interface ScanResultCardProps {
  result: TokenScanResult
  onCreateAlert: (result: TokenScanResult) => Promise<void>
}

export function ScanResultCard({ result, onCreateAlert }: ScanResultCardProps) {
  const { account, connect, connection, signAndSendTransactions } = useMobileWallet()
  const { selectedNetwork } = useNetwork()
  const { locale, t } = useI18n()

  const [stamping, setStamping] = useState(false)
  const [stampSig, setStampSig] = useState<string | null>(null)
  const [stampErr, setStampErr] = useState<MessageKey | null>(null)
  const [alertSaved, setAlertSaved] = useState(false)

  const handleStampOnChain = async () => {
    setStamping(true)
    setStampErr(null)
    setStampSig(null)
    let failure: MessageKey = 'wallet.connectFailed'
    try {
      const activeAccount = account ?? (await connect())
      if (!activeAccount?.publicKey) {
        throw new Error('Mobile Wallet Adapter did not return an account')
      }
      failure = 'wallet.transactionFailed'

      const {
        context: { slot: minContextSlot },
        value: latestBlockhash,
      } = await connection.getLatestBlockhashAndContext('confirmed')

      const memoText = `ScanGuard|${result.symbol}|score=${result.verdict.score}|${result.verdict.level}|price=${result.priceUsd.toPrecision(5)}|liq=${Math.round(result.liquidityUsd)}|mintRevoked=${String(result.mintInfo.mintAuthorityRevoked)}|${attributionLabel}`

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
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
      setStampErr(failure)
    } finally {
      setStamping(false)
    }
  }

  const handleQuickAlert = async () => {
    await onCreateAlert(result)
    setAlertSaved(true)
    setTimeout(() => setAlertSaved(false), 2500)
  }

  const handleOpenJupiter = async () => {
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
  const change = `${result.priceChange24h >= 0 ? '+' : ''}${result.priceChange24h.toFixed(2)}%`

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
          <Text style={[styles.change, { color: result.priceChange24h >= 0 ? '#0A563C' : colors.red }]}>
            {t('result.dayChange', { change })}
          </Text>
        </View>
      </View>

      <View style={[styles.verdict, { backgroundColor: theme.fill }]}>
        <View style={styles.verdictSummary}>
          <ScoreRing score={result.verdict.score} theme={theme} />
          <View style={styles.verdictCopy}>
            <Text style={[styles.verdictLevel, { color: theme.text }]}>{t(theme.label)}</Text>
            <Text style={styles.verdictHeadline}>{result.verdict.headline}</Text>
            {result.gtScore !== null ? (
              <Text style={styles.meta}>{t('result.gtScore', { score: result.gtScore.toFixed(0) })}</Text>
            ) : null}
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
            label={t('result.poolDepth')}
            value={formatUsdCompact(result.liquidityUsd)}
            detail={result.topPoolName}
          />
          <MetricTile label={t('result.volume24h')} value={formatUsdCompact(result.vol24hUsd)} />
        </View>
        <View style={styles.metricRow}>
          <MetricTile
            label={t('result.topHolders')}
            value={result.top10Pct !== null ? `${result.top10Pct.toFixed(1)}%` : t('result.unavailable')}
            detail={t('result.holderShare')}
          />
          <MetricTile label={t('result.poolAge')} value={formatPoolAge(result.poolAgeHours, t)} />
        </View>
        <View style={styles.metricRow}>
          <MetricTile
            label={t('result.mintAuthority')}
            detail={t('result.onChainBytes')}
            {...authorityMetric(result.mintInfo.mintAuthorityRevoked, '#753709', t)}
          />
          <MetricTile
            label={t('result.freezeAuthority')}
            detail={
              result.mintInfo.slot > 0
                ? t('result.slot', { slot: result.mintInfo.slot.toLocaleString(locale) })
                : 'Solana RPC'
            }
            {...authorityMetric(result.mintInfo.freezeAuthorityRevoked, colors.red, t)}
          />
        </View>

        <View style={[surfaces.inset, styles.pressureTile]}>
          <View style={styles.pressureRow}>
            <Text style={styles.pressureTitle}>{t('result.buyVsSell')}</Text>
            <Text style={styles.meta}>
              {t(result.recentTradesCount === 1 ? 'result.recentTrade' : 'result.recentTrades', {
                count: result.recentTradesCount,
              })}
            </Text>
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
            <Text style={styles.meta}>{t('result.noTradeSplit')}</Text>
          ) : (
            <View style={styles.pressureRow}>
              <Text style={[styles.pressureLegend, styles.buyText]}>
                {t('result.buys', { percent: 100 - sellPercent })}
              </Text>
              <Text style={[styles.pressureLegend, styles.sellText]}>
                {t('result.sells', { percent: sellPercent })}
              </Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <PillButton
          variant="ink"
          icon="checkmark-circle-outline"
          busy={stamping}
          label={t(stamping ? 'result.stamping' : account ? 'result.stamp' : 'result.connectAndStamp')}
          onPress={handleStampOnChain}
        />
        <View style={styles.actionRow}>
          <PillButton
            label={t(alertSaved ? 'result.alertSaved' : 'result.setAlert')}
            style={styles.action}
            onPress={handleQuickAlert}
          />
          <PillButton variant="green" label={t('result.swap')} style={styles.action} onPress={handleOpenJupiter} />
        </View>
      </View>

      {stampSig ? (
        <LiquidRow
          accessibilityRole="link"
          onPress={() => WebBrowser.openBrowserAsync(`https://explorer.solana.com/tx/${stampSig}${explorerCluster}`)}
          style={styles.receipt}
        >
          <Text style={styles.receiptTitle}>
            {t('result.receipt')} · {networkLabel(selectedNetwork, t)}
          </Text>
          <Text style={styles.receiptSig} numberOfLines={1}>
            {t('result.transaction', { signature: stampSig })}
          </Text>
          <View style={styles.receiptLink}>
            <Text style={styles.receiptTitle}>{t('result.explorer')}</Text>
            <Ionicons name="open-outline" size={13} color={colors.link} />
          </View>
        </LiquidRow>
      ) : null}
      {stampErr ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {t(stampErr)}
        </Text>
      ) : null}

      <View style={styles.footer}>
        <Text style={styles.attribution}>{attributionLabel}</Text>
        <Text style={styles.meta}>{t('result.proxy', { latency: result.latencyMs })}</Text>
      </View>
    </View>
  )
}

function authorityMetric(revoked: boolean | null, activeColor: string, t: Translate) {
  if (revoked === true) return { value: t('result.revoked'), color: '#0A563C' }
  if (revoked === false) return { value: t('result.active'), color: activeColor }
  return { value: t('result.unverified'), color: colors.muted }
}

function ScoreRing({ score, theme }: { score: number; theme: (typeof verdictThemes)[keyof typeof verdictThemes] }) {
  const { t } = useI18n()
  const filled = Math.round((Math.min(100, Math.max(0, score)) / 100) * dialTicks.length)

  return (
    <View accessible accessibilityRole="text" accessibilityLabel={t('result.score', { score })} style={styles.dial}>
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
    <View style={[surfaces.inset, styles.metric]}>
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
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 3,
  },
  metricLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  metricValue: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pressureTile: { borderRadius: 15, padding: 11, gap: 7 },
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
  buyText: { color: '#0A563C' },
  sellText: { color: colors.red },
  actions: { gap: 8 },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  receipt: { backgroundColor: 'rgba(233,246,255,0.74)', padding: 11, gap: 4 },
  receiptTitle: { color: colors.link, fontWeight: '700', fontSize: 12 },
  receiptSig: { color: colors.ink, fontSize: 11, fontFamily: 'monospace' },
  receiptLink: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  error: { color: colors.red, fontSize: 13, lineHeight: 18 },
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
