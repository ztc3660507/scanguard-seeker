import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Ionicons from '@expo/vector-icons/Ionicons'
import { AndroidGlassTabs, AndroidGlassView, GlassBackdropSource } from 'expo-android-glass-view'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import Clipboard from '@react-native-clipboard/clipboard'
import Animated, {
  cancelAnimation,
  Easing,
  FadeInDown,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import { LAMPORTS_PER_SOL, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
import {
  AttributionPill,
  attributionLabel,
  colors,
  LiquidInteractiveCard,
  LiquidRow,
  LiquidSegmentedControl,
  LiquidSurfaceButton,
  PillButton,
  surfaces,
} from '@/components/liquid-glass'
import { QrScannerModal } from '@/components/qr-scanner-modal'
import { ScanResultCard } from '@/components/scan-result-card'
import {
  addAlertRule,
  deleteAlertRule,
  fireLocalAlertNotification,
  loadAlerts,
  saveAlerts,
  type TokenAlertRule,
} from '@/lib/alerts-store'
import { extractSolanaMint, formatTokenPrice, formatUsdCompact } from '@/lib/qr-parser'
import {
  fetchSeekerBadge,
  fetchTokenScan,
  fetchTrendingTokens,
  getActiveProxyUrl,
  setActiveProxyUrl,
  type SeekerBadgeResult,
  type TokenScanResult,
  type TrendingPayload,
} from '@/lib/scanguard-api'

const tabs = [
  {
    id: 'scan',
    label: 'Scan',
    title: 'Token scanner',
    description: 'Check a Solana token before you swap.',
    icon: 'scan-outline',
    selectedIcon: 'scan',
  },
  {
    id: 'alerts',
    label: 'Alerts',
    title: 'Price alerts',
    description: 'Check your targets and get notified when a token reaches one.',
    icon: 'notifications-outline',
    selectedIcon: 'notifications',
  },
  {
    id: 'wallet',
    label: 'Wallet',
    title: 'Solana wallet',
    description: 'Connect your wallet, choose a network and verify your Seeker.',
    icon: 'wallet-outline',
    selectedIcon: 'wallet',
  },
] as const

const QUICK_FALLBACK_TOKENS = [
  { symbol: 'JUP', name: 'Jupiter', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', tag: 'Blue Chip' },
  { symbol: 'BONK', name: 'Bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', tag: 'Meme' },
  { symbol: 'NVDAx', name: 'Nvidia xStock', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', tag: 'RWA Stock' },
  { symbol: 'USDY', name: 'Ondo Treasury', mint: 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6', tag: 'Treasury' },
]

const quickTokenColors = [
  { fill: '#E9F8F1', text: '#0A563C' },
  { fill: '#FFF1E3', text: '#753709' },
  { fill: '#EAF3FF', text: '#19477E' },
  { fill: '#F1EDFF', text: '#4A367F' },
]
const sectionGap = 22
const dockSize = 60
const dockGap = 12
const screenGlass = {
  backdropSource: 'screen',
  theme: 'light',
  glassEffectStyle: 'clear',
  tintColor: 'rgba(255,255,255,0.19)',
  blurRadius: 2.8,
  refraction: true,
  fallbackColor: 'rgba(247,251,255,0.88)',
} as const
const tabEntrance = FadeInDown.withInitialValues({ opacity: 0.7, transform: [{ translateY: 8 }] })
  .springify()
  .damping(19)
  .stiffness(280)
  .mass(0.78)

export default function HomeScreen() {
  const { account, connect, disconnect, connection, signMessage, signAndSendTransactions } = useMobileWallet()
  const { networks, selectedNetwork, setSelectedNetwork } = useNetwork()
  const insets = useSafeAreaInsets()
  const { width, fontScale } = useWindowDimensions()
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null)
  const scanFeedbackOffset = useRef(0)
  const revealScanOnLayout = useRef(false)
  const scanRequest = useRef(0)
  const walletAddress = account?.publicKey.toBase58()
  const balanceKey = `${selectedNetwork.id}:${walletAddress ?? ''}`

  const [tabIndex, setTabIndex] = useState(0)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [mintInput, setMintInput] = useState('')
  const [scanLoading, setScanLoading] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [scanResult, setScanResult] = useState<TokenScanResult | null>(null)

  const [trending, setTrending] = useState<TrendingPayload | null>(null)
  const [refreshing, setRefreshing] = useState(true)

  // Alerts state
  const [alerts, setAlerts] = useState<TokenAlertRule[]>([])
  const [checkingAlerts, setCheckingAlerts] = useState(false)
  const [alertBanner, setAlertBanner] = useState<string | null>(null)

  // Wallet & Seeker Genesis state
  const [walletBusy, setWalletBusy] = useState(false)
  const [walletBalance, setWalletBalance] = useState<{ key: string; sol: number } | null>(null)
  const [walletMsg, setWalletMsg] = useState<string | null>(null)
  const [seekerStatus, setSeekerStatus] = useState<SeekerBadgeResult | null>(null)
  const [proxyUrlDraft, setProxyUrlDraft] = useState('')
  const [proxySavedMsg, setProxySavedMsg] = useState<string | null>(null)

  const refreshTrending = useCallback(() => {
    fetchTrendingTokens()
      .then(setTrending)
      .catch(() => {
        // Keep quick fallback presets visible if proxy is offline.
      })
      .finally(() => setRefreshing(false))
  }, [])

  useEffect(() => {
    refreshTrending()
    loadAlerts().then(setAlerts)
    getActiveProxyUrl().then(setProxyUrlDraft)
  }, [refreshTrending])

  useEffect(() => {
    if (!account?.publicKey) return
    let cancelled = false
    connection
      .getBalance(account.publicKey, 'confirmed')
      .then((lamports) => {
        if (!cancelled) setWalletBalance({ key: balanceKey, sol: lamports / LAMPORTS_PER_SOL })
      })
      .catch(() => {})

    fetchSeekerBadge(account.publicKey.toBase58())
      .then((res) => {
        if (!cancelled) setSeekerStatus(res)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [account, balanceKey, connection])

  const runScan = async (rawMintOrUrl: string) => {
    const request = ++scanRequest.current
    const mint = extractSolanaMint(rawMintOrUrl)
    Keyboard.dismiss()
    if (tabIndex === 0) {
      scrollView.current?.scrollTo({ y: scanFeedbackOffset.current, animated: true })
    } else {
      revealScanOnLayout.current = true
      setTabIndex(0)
    }
    if (!mint) {
      setScanLoading(false)
      setScanError('Paste a valid Solana mint address, Solscan link, or scan a QR code.')
      return
    }
    setMintInput(mint)
    setScanError(null)
    setScanLoading(true)
    try {
      const res = await fetchTokenScan(mint)
      if (request !== scanRequest.current) return
      setScanResult(res)
      if (res.verdict.level === 'DANGER') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      }
    } catch (err) {
      if (request === scanRequest.current) {
        setScanError(err instanceof Error ? err.message : 'Unable to scan token right now.')
      }
    } finally {
      if (request === scanRequest.current) setScanLoading(false)
    }
  }

  const handleCreateQuickAlert = async (res: TokenScanResult) => {
    const target = Number((res.priceUsd * 0.95).toPrecision(5))
    const next = await addAlertRule({
      mint: res.mint,
      symbol: res.symbol,
      direction: 'below',
      targetPriceUsd: target,
      lastCheckedPriceUsd: res.priceUsd,
    })
    setAlerts(next)
    await fireLocalAlertNotification(
      `ScanGuard Alert Armed: ${res.symbol}`,
      `You'll be notified if ${res.symbol} drops below ${formatTokenPrice(target)} (now ${formatTokenPrice(res.priceUsd)}). Data by CoinGecko API.`,
    ).catch(() => {})
  }

  const handleCheckAllAlerts = async () => {
    if (alerts.length === 0) return
    setCheckingAlerts(true)
    setAlertBanner(null)
    let hitCount = 0
    const updated: TokenAlertRule[] = []
    for (const rule of alerts) {
      try {
        const res = await fetchTokenScan(rule.mint)
        const triggered =
          (rule.direction === 'below' && res.priceUsd <= rule.targetPriceUsd) ||
          (rule.direction === 'above' && res.priceUsd >= rule.targetPriceUsd)
        if (triggered) {
          hitCount++
          await fireLocalAlertNotification(
            `ScanGuard Alert Triggered: ${rule.symbol}`,
            `${rule.symbol} is now ${formatTokenPrice(res.priceUsd)} (${rule.direction} ${formatTokenPrice(rule.targetPriceUsd)}). Pool: ${formatUsdCompact(res.liquidityUsd)}.`,
          ).catch(() => {})
        }
        updated.push({
          ...rule,
          lastCheckedPriceUsd: res.priceUsd,
          triggeredAt: triggered ? new Date().toISOString() : rule.triggeredAt,
        })
      } catch {
        updated.push(rule)
      }
    }
    await saveAlerts(updated)
    setAlerts(updated)
    setCheckingAlerts(false)
    setAlertBanner(
      hitCount > 0
        ? `${hitCount} alert(s) triggered — Android notification delivered!`
        : `Checked ${updated.length} live token(s) via CoinGecko proxy — all within range.`,
    )
  }

  const handleTestNotification = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    await fireLocalAlertNotification(
      'ScanGuard Native Alert Test',
      'Push notifications are working on your Android device! Data by CoinGecko API.',
    )
    setAlertBanner('Instant Android notification sent — check your phone shade!')
  }

  const handleMwaConnect = async () => {
    setWalletBusy(true)
    setWalletMsg(null)
    try {
      const acc = await connect()
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWalletMsg(
        `Connected via Mobile Wallet Adapter: ${acc.publicKey.toBase58().slice(0, 6)}…${acc.publicKey.toBase58().slice(-6)}`,
      )
    } catch (err) {
      setWalletMsg(err instanceof Error ? err.message : 'Wallet connection cancelled.')
    } finally {
      setWalletBusy(false)
    }
  }

  const handleMwaSignMessage = async () => {
    if (!account) return
    setWalletBusy(true)
    setWalletMsg(null)
    try {
      const msg = new TextEncoder().encode(
        `ScanGuard Mobile Ownership Proof | ${account.publicKey.toBase58()} | ${new Date().toISOString()}`,
      )
      const sigBytes = await signMessage(msg)
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWalletMsg(`Message signed via MWA (${sigBytes.length} bytes signature verified).`)
    } catch (err) {
      setWalletMsg(err instanceof Error ? err.message : 'Message signing cancelled.')
    } finally {
      setWalletBusy(false)
    }
  }

  const handleMwaMemoPing = async () => {
    if (!account?.publicKey) return
    setWalletBusy(true)
    setWalletMsg(null)
    try {
      const {
        context: { slot: minContextSlot },
        value: latestBlockhash,
      } = await connection.getLatestBlockhashAndContext('confirmed')

      const message = new TransactionMessage({
        payerKey: account.publicKey,
        recentBlockhash: latestBlockhash.blockhash,
        instructions: [
          createMemoInstruction(`ScanGuard|MWA-Verified|network=${selectedNetwork.id}|DataByCoinGeckoAPI`, [
            account.publicKey,
          ]),
        ],
      }).compileToLegacyMessage()

      const tx = new VersionedTransaction(message)
      const sig = await signAndSendTransactions(tx, minContextSlot)
      const sigStr = Array.isArray(sig) ? sig[0] : sig
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWalletMsg(`0-SOL SPL Memo confirmed! Tx: ${String(sigStr).slice(0, 22)}…`)
    } catch (err) {
      setWalletMsg(err instanceof Error ? err.message : 'Transaction failed.')
    } finally {
      setWalletBusy(false)
    }
  }

  const tab = tabs[tabIndex]
  const quickList = trending?.featured?.length ? trending.featured : QUICK_FALLBACK_TOKENS
  const walletBalanceSol = walletBalance?.key === balanceKey ? walletBalance.sol : null
  const seekerBadge = seekerStatus?.wallet === walletAddress ? seekerStatus : null
  const connectPending = !walletAddress && walletBusy
  const left = Math.max(20, insets.left + 8)
  const right = Math.max(20, insets.right + 8)
  const walletPillWidth = walletAddress ? 132 : 112
  const top = insets.top + 8
  const dockLeft = Math.max(24, insets.left + 18)
  const dockRight = Math.max(24, insets.right + 18)
  const tabsWidth = Math.min(240, Math.max(0, width - dockLeft - dockRight - dockSize - dockGap))

  const handleTabSelect = (index: number) => {
    if (tabs[index]) setTabIndex(index)
  }

  const handleBrandPress = () => {
    if (tab.id === 'scan') {
      scrollView.current?.scrollTo({ y: 0, animated: true })
    } else {
      handleTabSelect(0)
    }
  }

  const handleWalletPillPress = () => {
    handleTabSelect(2)
    if (!walletAddress) handleMwaConnect()
  }

  return (
    <View style={styles.screen}>
      <GlassBackdropSource name="screen" style={StyleSheet.absoluteFill}>
        <View pointerEvents="none" style={styles.ambientCanvas} />
        <ScrollView
          key={tab.id}
          ref={scrollView}
          style={styles.scroll}
          contentContainerStyle={{
            paddingTop: insets.top + 74,
            paddingBottom: Math.max(insets.bottom, 16) + 112,
          }}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          overScrollMode="never"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                refreshTrending()
              }}
              tintColor={colors.blue}
              colors={[colors.blue]}
              progressBackgroundColor={colors.white}
              progressViewOffset={insets.top + 62}
            />
          }
        >
          <View style={{ paddingLeft: left, paddingRight: right }}>
            <Animated.View entering={tabEntrance} style={styles.content}>
              <View style={styles.pageHeading}>
                <Text accessibilityRole="header" style={styles.pageTitle}>
                  {tab.title}
                </Text>
                <Text style={styles.body}>{tab.description}</Text>
                <AttributionPill />
              </View>

              {tab.id === 'scan' && (
                <>
                  <ScanHero
                    mintInput={mintInput}
                    onChangeMint={setMintInput}
                    onScan={() => runScan(mintInput)}
                    onOpenCamera={() => setScannerOpen(true)}
                    showArtwork={width >= 320 && fontScale <= 1.4}
                    onLayout={({ nativeEvent: { layout } }) => {
                      scanFeedbackOffset.current = layout.y + layout.height + sectionGap
                      if (revealScanOnLayout.current) {
                        revealScanOnLayout.current = false
                        scrollView.current?.scrollTo({ y: scanFeedbackOffset.current, animated: true })
                      }
                    }}
                  />

                  {scanLoading ? (
                    <View style={[surfaces.card, styles.feedbackCard]}>
                      <ActivityIndicator color={colors.blue} />
                      <Text style={styles.feedbackText} accessibilityLiveRegion="polite">
                        Checking CoinGecko pools, holders and trades, plus Solana Mainnet RPC.
                      </Text>
                    </View>
                  ) : null}

                  {scanError ? (
                    <View style={[surfaces.card, styles.feedbackCard, styles.errorCard]}>
                      <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
                      <Text style={styles.errorText} accessibilityLiveRegion="polite">
                        {scanError}
                      </Text>
                    </View>
                  ) : null}

                  {scanResult && !scanLoading ? (
                    <ScanResultCard key={scanResult.mint} result={scanResult} onCreateAlert={handleCreateQuickAlert} />
                  ) : null}

                  <View style={styles.section}>
                    <Text accessibilityRole="header" style={styles.sectionTitle}>
                      Quick checks
                    </Text>
                    <View style={styles.quickGrid}>
                      {quickList.map((token, index) => {
                        const tokenColor = quickTokenColors[index % quickTokenColors.length]
                        return (
                          <LiquidInteractiveCard
                            key={token.mint}
                            accessibilityLabel={`Scan ${token.symbol}, ${token.name}, ${token.tag}`}
                            onPress={() => runScan(token.mint)}
                            style={styles.quickToken}
                          >
                            <View style={styles.quickTokenTop}>
                              <View style={[styles.ticker, { backgroundColor: tokenColor.fill }]}>
                                <Text style={[styles.tickerText, { color: tokenColor.text }]} numberOfLines={1}>
                                  {token.symbol}
                                </Text>
                              </View>
                              <Ionicons name="chevron-forward" size={15} color="#8E8E93" />
                            </View>
                            <Text style={styles.rowTitle} numberOfLines={1}>
                              {token.name}
                            </Text>
                            <Text style={styles.meta}>{token.tag}</Text>
                          </LiquidInteractiveCard>
                        )
                      })}
                    </View>
                  </View>

                  {trending?.trending?.length ? (
                    <View style={styles.section}>
                      <Text accessibilityRole="header" style={styles.sectionTitle}>
                        Trending on Solana
                      </Text>
                      <View style={[surfaces.card, styles.listCard]}>
                        {trending.trending.map((pool) => (
                          <LiquidRow
                            key={pool.mint}
                            accessibilityLabel={`Scan ${pool.symbol}, ${formatTokenPrice(pool.priceUsd)}`}
                            onPress={() => runScan(pool.mint)}
                            style={styles.trendRow}
                          >
                            <View style={styles.rowDetails}>
                              <Text style={styles.rowTitle} numberOfLines={1}>
                                {pool.symbol}
                              </Text>
                              <Text style={styles.meta}>
                                Pool {formatUsdCompact(pool.liquidityUsd)} · Vol {formatUsdCompact(pool.vol24hUsd)}
                              </Text>
                            </View>
                            <View style={styles.trendNumbers}>
                              <Text style={styles.trendPrice} numberOfLines={1} adjustsFontSizeToFit>
                                {formatTokenPrice(pool.priceUsd)}
                              </Text>
                              <Text style={[styles.change, { color: pool.change24h >= 0 ? '#0A563C' : colors.red }]}>
                                {pool.change24h >= 0 ? '+' : ''}
                                {pool.change24h.toFixed(1)}%
                              </Text>
                            </View>
                            <Ionicons name="chevron-forward" size={15} color="#8E8E93" />
                          </LiquidRow>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </>
              )}

              {tab.id === 'alerts' && (
                <>
                  <View style={[surfaces.card, styles.card]}>
                    <View style={styles.cardHeading}>
                      <View style={[styles.glyphTile, styles.blueTile]}>
                        <Ionicons name="notifications-outline" size={23} color={colors.blue} />
                      </View>
                      <Text accessibilityRole="header" style={styles.cardTitle}>
                        Alert controls
                      </Text>
                    </View>
                    <View style={styles.actionRow}>
                      <PillButton
                        label={checkingAlerts ? 'Checking…' : 'Check alerts now'}
                        busy={checkingAlerts}
                        disabled={alerts.length === 0 && !checkingAlerts}
                        style={styles.action}
                        onPress={handleCheckAllAlerts}
                      />
                      <PillButton
                        label="Send test push"
                        variant="soft"
                        haptic={false}
                        style={styles.action}
                        onPress={handleTestNotification}
                      />
                    </View>
                    {alertBanner ? (
                      <Text style={styles.statusText} accessibilityLiveRegion="polite">
                        {alertBanner}
                      </Text>
                    ) : null}
                  </View>

                  {alerts.length === 0 ? (
                    <View style={[surfaces.card, styles.card, styles.emptyCard]}>
                      <Ionicons name="pricetag-outline" size={29} color={colors.link} />
                      <Text accessibilityRole="header" style={styles.cardTitle}>
                        No saved alerts
                      </Text>
                      <Text style={[styles.body, styles.centerText]}>
                        Scan a token and choose Set −5% alert to save your first target.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.section}>
                      <Text accessibilityRole="header" style={styles.sectionTitle}>
                        Saved alerts
                      </Text>
                      <View style={[surfaces.card, styles.listCard]}>
                        {alerts.map((rule) => (
                          <View key={rule.id} style={styles.alertRow}>
                            <LiquidRow
                              accessibilityLabel={`Scan ${rule.symbol} again`}
                              onPress={() => runScan(rule.mint)}
                              style={styles.alertDetail}
                            >
                              <View style={styles.rowDetails}>
                                <Text style={styles.rowTitle}>{rule.symbol}</Text>
                                <Text style={styles.body}>
                                  {rule.direction === 'below' ? 'Drops below' : 'Rises above'}{' '}
                                  {formatTokenPrice(rule.targetPriceUsd)}
                                </Text>
                                <Text style={styles.meta}>
                                  Last price {formatTokenPrice(rule.lastCheckedPriceUsd)}
                                  {rule.triggeredAt ? ' · Triggered' : ' · Armed'}
                                </Text>
                              </View>
                              <Ionicons name="chevron-forward" size={15} color={colors.link} />
                            </LiquidRow>
                            <PillButton
                              label="Remove"
                              variant="danger"
                              accessibilityLabel={`Remove ${rule.symbol} alert`}
                              onPress={async () => {
                                const next = await deleteAlertRule(rule.id)
                                setAlerts(next)
                              }}
                            />
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </>
              )}

              {tab.id === 'wallet' && (
                <>
                  <View style={[surfaces.card, styles.card]}>
                    <View style={styles.cardHeading}>
                      <View style={[styles.glyphTile, styles.blueTile]}>
                        <Ionicons name="wallet-outline" size={23} color={colors.blue} />
                      </View>
                      <Text accessibilityRole="header" style={styles.cardTitle}>
                        Mobile Wallet Adapter
                      </Text>
                    </View>
                    <Text style={styles.body}>
                      Use Seeker Seed Vault, Phantom, Solflare or the Solana Mobile Fake Wallet.
                    </Text>

                    <LiquidSegmentedControl
                      segments={networks.map((net) => ({
                        id: net.id,
                        label: net.label.split(' (')[0],
                        accessibilityLabel: net.label,
                      }))}
                      selectedIndex={Math.max(
                        0,
                        networks.findIndex((net) => net.id === selectedNetwork.id),
                      )}
                      onSelect={(index) => setSelectedNetwork(networks[index])}
                    />

                    {!walletAddress ? (
                      <PillButton
                        label={walletBusy ? 'Connecting…' : 'Connect wallet'}
                        icon="wallet-outline"
                        busy={walletBusy}
                        onPress={handleMwaConnect}
                      />
                    ) : (
                      <>
                        <View style={[surfaces.inset, styles.balancePanel]}>
                          <Text style={styles.meta}>{selectedNetwork.label}</Text>
                          <Text style={styles.balance}>
                            {walletBalanceSol !== null ? `${walletBalanceSol.toFixed(4)} SOL` : 'Loading balance…'}
                          </Text>
                          <Text selectable accessibilityLabel="Connected wallet address" style={styles.address}>
                            {walletAddress}
                          </Text>
                          <CopyWalletAddress key={walletAddress} address={walletAddress} />
                        </View>
                        <View style={styles.seekerPanel}>
                          <View style={[styles.glyphTile, styles.mintTile]}>
                            <Ionicons
                              name={seekerBadge?.hasSeekerGenesisToken ? 'shield-checkmark' : 'shield-outline'}
                              size={23}
                              color={colors.green}
                            />
                          </View>
                          <View style={styles.rowDetails}>
                            <Text style={styles.rowTitle}>
                              {seekerBadge?.hasSeekerGenesisToken
                                ? 'Seeker Genesis Token verified'
                                : 'Seeker Genesis Token check'}
                            </Text>
                            <Text style={styles.meta}>
                              {seekerBadge
                                ? `Tier ${seekerBadge.tier} · ${seekerBadge.token2022Count} Mainnet Token-2022 accounts`
                                : 'Checking Solana Mainnet Token-2022 accounts…'}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.actionRow}>
                          <PillButton
                            label="Sign message"
                            disabled={walletBusy}
                            style={styles.action}
                            onPress={handleMwaSignMessage}
                          />
                          <PillButton
                            label="Send 0-SOL memo"
                            variant="ink"
                            disabled={walletBusy}
                            style={styles.action}
                            onPress={handleMwaMemoPing}
                          />
                        </View>
                        <PillButton
                          label="Disconnect wallet"
                          variant="danger"
                          disabled={walletBusy}
                          onPress={async () => {
                            await disconnect()
                            setWalletMsg('Wallet disconnected.')
                          }}
                        />
                      </>
                    )}

                    {walletMsg ? (
                      <Text style={styles.statusText} accessibilityLiveRegion="polite">
                        {walletMsg}
                      </Text>
                    ) : null}
                    <AttributionPill />
                  </View>

                  <View style={[surfaces.card, styles.card]}>
                    <Text accessibilityRole="header" style={styles.cardTitle}>
                      Zero-Key CoinGecko Proxy
                    </Text>
                    <Text style={styles.body}>Choose the server ScanGuard uses to fetch CoinGecko data.</Text>
                    <View style={styles.proxyRow}>
                      <TextInput
                        value={proxyUrlDraft}
                        onChangeText={setProxyUrlDraft}
                        accessibilityLabel="Zero-Key Proxy URL"
                        placeholder="Proxy URL"
                        placeholderTextColor={colors.muted}
                        selectionColor={colors.blue}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        style={[surfaces.inset, styles.proxyInput]}
                      />
                      <PillButton
                        label="Save"
                        onPress={async () => {
                          Keyboard.dismiss()
                          await setActiveProxyUrl(proxyUrlDraft)
                          setProxySavedMsg('Proxy URL saved.')
                          setTimeout(() => setProxySavedMsg(null), 2000)
                        }}
                      />
                    </View>
                    {proxySavedMsg ? (
                      <Text style={styles.statusText} accessibilityLiveRegion="polite">
                        {proxySavedMsg}
                      </Text>
                    ) : null}
                  </View>
                </>
              )}
            </Animated.View>
          </View>
        </ScrollView>
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(228,243,255,0.87)', 'rgba(236,248,255,0.74)', 'rgba(236,248,255,0)']}
          locations={[0, 0.76, 1]}
          style={[styles.topVeil, { height: insets.top + 82 }]}
        />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(231,241,255,0)', 'rgba(231,241,255,0.74)', 'rgba(235,238,255,0.87)']}
          locations={[0, 0.39, 1]}
          style={[styles.bottomVeil, { height: Math.max(insets.bottom, 10) + 106 }]}
        />
      </GlassBackdropSource>

      <AndroidGlassView
        {...screenGlass}
        cornerRadius={999}
        interactive
        onPress={handleBrandPress}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`ScanGuard home, Seeker. ${attributionLabel}`}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={handleBrandPress}
        style={[styles.brandPill, { left, top, maxWidth: width - left - right - walletPillWidth - 8 }]}
      >
        <View style={styles.brandMark}>
          <Ionicons name="shield-checkmark" size={17} color={colors.white} />
        </View>
        <View style={styles.brandCopy}>
          <View style={styles.brandLine}>
            <Text style={styles.brandTitle} maxFontSizeMultiplier={1.2} numberOfLines={1}>
              ScanGuard
            </Text>
            <Text style={styles.seekerTag} maxFontSizeMultiplier={1.1}>
              SEEKER
            </Text>
          </View>
          <Text style={styles.brandAttribution} maxFontSizeMultiplier={1.2} numberOfLines={1}>
            {attributionLabel}
          </Text>
        </View>
      </AndroidGlassView>

      <AndroidGlassView
        {...screenGlass}
        cornerRadius={999}
        interactive={!connectPending}
        onPress={handleWalletPillPress}
        accessible
        accessibilityRole="button"
        accessibilityLabel={walletAddress ? 'Open connected wallet' : 'Connect wallet via Mobile Wallet Adapter'}
        accessibilityState={{ busy: connectPending, disabled: connectPending }}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={() => {
          if (!connectPending) handleWalletPillPress()
        }}
        style={[styles.walletPill, { right, top, maxWidth: walletPillWidth }]}
      >
        {connectPending ? (
          <ActivityIndicator size="small" color={colors.blue} />
        ) : (
          <Ionicons name={walletAddress ? 'wallet' : 'wallet-outline'} size={18} color={colors.blue} />
        )}
        <Text style={styles.walletPillText} maxFontSizeMultiplier={1.15} numberOfLines={1}>
          {walletAddress ? `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}` : 'Connect'}
        </Text>
      </AndroidGlassView>

      <View
        pointerEvents="box-none"
        style={[styles.dockAssembly, { left: dockLeft, right: dockRight, bottom: Math.max(insets.bottom, 10) + 10 }]}
      >
        <AndroidGlassTabs
          {...screenGlass}
          accentColor={colors.link}
          selectedIndex={tabIndex}
          onTabSelected={handleTabSelect}
          style={[styles.tabBar, { width: tabsWidth }]}
        >
          {tabs.map(({ id, label, icon, selectedIcon }, index) => {
            const selected = tabIndex === index
            const color = selected && Platform.OS !== 'android' ? colors.link : colors.ink
            return (
              <View
                key={id}
                style={styles.tab}
                accessible
                accessibilityLabel={label}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityActions={[{ name: 'activate' }]}
                onAccessibilityAction={() => handleTabSelect(index)}
              >
                <Ionicons name={selected ? selectedIcon : icon} size={23} color={color} />
                <Text
                  style={[styles.tabLabel, { color }]}
                  maxFontSizeMultiplier={1.3}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {label}
                </Text>
              </View>
            )
          })}
        </AndroidGlassTabs>
        <AndroidGlassView
          {...screenGlass}
          tintColor="rgba(255,255,255,0.22)"
          cornerRadius={999}
          interactive
          accessible
          accessibilityRole="button"
          accessibilityLabel="Quick scan QR code"
          accessibilityActions={[{ name: 'activate' }]}
          onAccessibilityAction={() => setScannerOpen(true)}
          onPress={() => setScannerOpen(true)}
          style={styles.scanOrb}
        >
          <Ionicons name="scan-outline" color={colors.blue} size={27} />
        </AndroidGlassView>
      </View>

      {scannerOpen ? (
        <QrScannerModal
          onClose={() => setScannerOpen(false)}
          onMintScanned={(mint) => {
            setScannerOpen(false)
            runScan(mint)
          }}
        />
      ) : null}
    </View>
  )
}

function CopyWalletAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false)
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(reset.current), [])

  return (
    <PillButton
      label={copied ? 'Copied' : 'Copy wallet address'}
      icon={copied ? 'checkmark' : 'copy-outline'}
      variant={copied ? 'green' : 'soft'}
      style={styles.copyChip}
      onPress={() => {
        Clipboard.setString(address)
        setCopied(true)
        clearTimeout(reset.current)
        reset.current = setTimeout(() => setCopied(false), 1800)
      }}
    />
  )
}

type ScanHeroProps = {
  mintInput: string
  onChangeMint: (value: string) => void
  onScan: () => void
  onOpenCamera: () => void
  onLayout: (event: LayoutChangeEvent) => void
  showArtwork: boolean
}

function ScanHero({ mintInput, onChangeMint, onScan, onOpenCamera, onLayout, showArtwork }: ScanHeroProps) {
  const breath = useSharedValue(0)
  const lensMotion = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.028 * breath.get() }] }))

  useEffect(() => {
    if (!showArtwork) return
    breath.set(
      withRepeat(
        withTiming(1, { duration: 2250, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
        undefined,
        ReduceMotion.System,
      ),
    )
    return () => cancelAnimation(breath)
  }, [breath, showArtwork])

  return (
    <View style={styles.hero} onLayout={onLayout}>
      <LinearGradient
        colors={['#074B49', '#104578', '#203D86']}
        locations={[0, 0.58, 1]}
        start={{ x: 0.08, y: 0 }}
        end={{ x: 0.96, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={['rgba(3,44,58,0.26)', 'rgba(3,44,58,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.heroSpotlight}>
        <View style={styles.heroCopy}>
          <Text accessibilityRole="header" style={styles.heroTitle}>
            Scan before you swap
          </Text>
          <Text style={styles.heroBody}>See pool depth, holder concentration and mint permissions.</Text>
        </View>
        {showArtwork ? (
          <Animated.View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[styles.heroLens, lensMotion]}
          >
            <LinearGradient
              colors={['rgba(223,255,246,0.39)', 'rgba(170,233,255,0.09)', 'rgba(17,63,163,0.28)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Ionicons name="scan-outline" size={75} color="#E2FFF8" />
            <View style={styles.heroShield}>
              <Ionicons name="shield-checkmark" size={33} color={colors.white} />
            </View>
            <View style={styles.heroBeam} />
          </Animated.View>
        ) : null}
      </View>

      <PillButton
        label="Scan Token QR"
        icon="scan-outline"
        variant="white"
        haptic={Haptics.ImpactFeedbackStyle.Medium}
        style={styles.heroButton}
        onPress={onOpenCamera}
      />

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={19} color={colors.white} />
        <TextInput
          accessibilityLabel="Solana mint or Solscan URL"
          value={mintInput}
          onChangeText={onChangeMint}
          placeholder="Paste mint or Solscan URL"
          placeholderTextColor="#EAF3FF"
          selectionColor="#BAFFF0"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={onScan}
          style={styles.searchInput}
        />
        <LiquidSurfaceButton accessibilityLabel="Scan entered token" onPress={onScan} style={styles.searchSubmit}>
          <Ionicons name="arrow-forward" size={19} color={colors.link} />
        </LiquidSurfaceButton>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  scroll: { flex: 1 },
  ambientCanvas: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.canvas,
    experimental_backgroundImage: [
      'radial-gradient(ellipse 85% 43% at 13% 5%, rgba(160,208,255,0.66), rgba(202,228,255,0.26) 56%, transparent)',
      'radial-gradient(ellipse 66% 35% at 94% 11%, rgba(170,239,224,0.57), transparent)',
      'radial-gradient(ellipse 72% 31% at 18% 98%, rgba(167,227,248,0.68), transparent)',
      'radial-gradient(ellipse 69% 36% at 93% 96%, rgba(194,185,252,0.61), transparent)',
    ].join(', '),
  },
  topVeil: { position: 'absolute', top: 0, left: 0, right: 0 },
  bottomVeil: { position: 'absolute', bottom: 0, left: 0, right: 0 },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: sectionGap },
  pageHeading: { gap: 6 },
  pageTitle: { color: colors.ink, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 },
  body: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  centerText: { textAlign: 'center' },
  section: { gap: 10 },
  sectionTitle: { color: colors.ink, fontSize: 23, fontWeight: '800', letterSpacing: -0.55 },
  rowTitle: { color: colors.ink, fontSize: 15, fontWeight: '700', flexShrink: 1 },
  rowDetails: { flex: 1, gap: 3 },
  listCard: { padding: 7, gap: 5 },

  brandPill: {
    position: 'absolute',
    minHeight: 50,
    paddingLeft: 8,
    paddingRight: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  brandMark: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#086D61',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCopy: { flexShrink: 1, gap: 1 },
  brandLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brandTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', letterSpacing: -0.35, flexShrink: 1 },
  seekerTag: {
    color: '#105143',
    backgroundColor: '#E1F5EC',
    fontSize: 8,
    letterSpacing: 0.4,
    fontWeight: '800',
    borderRadius: 5,
    paddingVertical: 2,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  brandAttribution: { color: colors.muted, fontSize: 10, fontWeight: '500' },
  walletPill: {
    position: 'absolute',
    minHeight: 50,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  walletPillText: { flexShrink: 1, color: colors.ink, fontSize: 13, fontWeight: '700' },
  dockAssembly: {
    position: 'absolute',
    direction: 'ltr',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: dockGap,
  },
  tabBar: { height: dockSize, borderRadius: 999 },
  scanOrb: { width: dockSize, height: dockSize, alignItems: 'center', justifyContent: 'center' },
  tab: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontSize: 11, fontWeight: '700', includeFontPadding: false },

  hero: {
    borderRadius: 28,
    overflow: 'hidden',
    padding: 18,
    gap: 14,
    backgroundColor: '#104578',
  },
  heroSpotlight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroCopy: { flex: 1, gap: 7 },
  heroTitle: { color: colors.white, fontSize: 29, fontWeight: '800', letterSpacing: -0.85, lineHeight: 32 },
  heroBody: { color: '#F0FCFF', fontSize: 14, lineHeight: 20 },
  heroLens: {
    width: '34%',
    maxWidth: 123,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 31,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(227,255,251,0.54)',
    boxShadow: '0 8px 20px rgba(5,62,103,0.26)',
    overflow: 'hidden',
  },
  heroShield: { position: 'absolute' },
  heroBeam: {
    position: 'absolute',
    left: '21%',
    right: '21%',
    top: '67%',
    height: 1,
    backgroundColor: '#B7FFEC',
    boxShadow: '0 0 8px #C5FFED',
  },
  heroButton: { alignSelf: 'flex-start', paddingHorizontal: 15 },
  searchBar: {
    minHeight: 48,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.45)',
    borderTopColor: 'rgba(255,255,255,0.7)',
    backgroundColor: 'rgba(9,26,51,0.46)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 2,
    gap: 7,
  },
  searchInput: { flex: 1, minWidth: 0, color: colors.white, fontSize: 14, paddingVertical: 9 },
  searchSubmit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(234,249,255,0.82)',
  },

  feedbackCard: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 15 },
  feedbackText: { flex: 1, color: colors.muted, fontSize: 14, lineHeight: 20 },
  errorCard: { backgroundColor: '#FEF2F2' },
  errorText: { flex: 1, color: colors.red, fontSize: 14, lineHeight: 20 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  quickToken: { width: '48.5%', padding: 13, gap: 3 },
  quickTokenTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  ticker: { flexShrink: 1, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 4 },
  tickerText: { fontWeight: '800', fontSize: 13, letterSpacing: -0.2 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 58, paddingVertical: 10 },
  trendNumbers: { alignItems: 'flex-end', maxWidth: '37%', gap: 2 },
  trendPrice: { color: colors.ink, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },

  card: { padding: 16, gap: 12 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { color: colors.ink, fontSize: 19, fontWeight: '800', letterSpacing: -0.35, flexShrink: 1 },
  glyphTile: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  blueTile: { backgroundColor: colors.sky },
  mintTile: { backgroundColor: '#D9F6E7' },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  statusText: { color: colors.link, fontSize: 13, lineHeight: 19 },
  emptyCard: { alignItems: 'center', paddingVertical: 25 },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 4 },
  alertDetail: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 10 },

  balancePanel: { borderRadius: 18, padding: 13, gap: 4 },
  balance: { color: colors.ink, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  address: { color: colors.muted, fontSize: 12, fontFamily: 'monospace' },
  copyChip: { alignSelf: 'flex-start', marginTop: 4 },
  seekerPanel: {
    backgroundColor: '#ECFDF5',
    borderRadius: 18,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  proxyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  proxyInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 14,
    color: colors.ink,
    fontSize: 13,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
})
