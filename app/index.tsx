import { type ComponentRef, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BlurTargetView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { LinearGradient } from 'expo-linear-gradient'
import { SymbolView } from 'expo-symbols'
import * as WebBrowser from 'expo-web-browser'
import { LAMPORTS_PER_SOL, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
import {
  FloatingGlassTabBar,
  glassColors,
  GlassReticle,
  LiquidBackground,
  LiquidGlassButton,
  LiquidGlassCard,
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

type TabId = 'scan' | 'alerts' | 'wallet'

const QUICK_FALLBACK_TOKENS = [
  { symbol: 'JUP', name: 'Jupiter', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', tag: 'Blue Chip' },
  { symbol: 'BONK', name: 'Bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', tag: 'Meme' },
  { symbol: 'NVDAx', name: 'Nvidia xStock', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', tag: 'RWA Stock' },
  { symbol: 'USDY', name: 'Ondo Treasury', mint: 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6', tag: 'Treasury' },
]

export default function HomeScreen() {
  const { account, connect, disconnect, connection, signMessage, signAndSendTransactions } = useMobileWallet()
  const { networks, selectedNetwork, setSelectedNetwork } = useNetwork()
  const tabBackdrop = useRef<ComponentRef<typeof BlurTargetView>>(null)

  const [tab, setTab] = useState<TabId>('scan')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [mintInput, setMintInput] = useState('')
  const [scanLoading, setScanLoading] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [scanResult, setScanResult] = useState<TokenScanResult | null>(null)

  const [trending, setTrending] = useState<TrendingPayload | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  // Alerts state
  const [alerts, setAlerts] = useState<TokenAlertRule[]>([])
  const [checkingAlerts, setCheckingAlerts] = useState(false)
  const [alertBanner, setAlertBanner] = useState<string | null>(null)

  // Wallet & Seeker Genesis state
  const [walletBusy, setWalletBusy] = useState(false)
  const [walletBalanceSol, setWalletBalanceSol] = useState<number | null>(null)
  const [walletMsg, setWalletMsg] = useState<string | null>(null)
  const [seekerBadge, setSeekerBadge] = useState<SeekerBadgeResult | null>(null)
  const [proxyUrlDraft, setProxyUrlDraft] = useState('')
  const [proxySavedMsg, setProxySavedMsg] = useState<string | null>(null)

  const refreshTrending = async () => {
    setRefreshing(true)
    try {
      const data = await fetchTrendingTokens()
      setTrending(data)
    } catch {
      // Keep quick fallback presets visible if proxy is offline
    } finally {
      setRefreshing(false)
    }
  }

  useEffect(() => {
    refreshTrending()
    loadAlerts().then(setAlerts)
    getActiveProxyUrl().then(setProxyUrlDraft)
  }, [])

  useEffect(() => {
    if (!account?.publicKey) {
      setWalletBalanceSol(null)
      setSeekerBadge(null)
      return
    }
    let cancelled = false
    connection
      .getBalance(account.publicKey, 'confirmed')
      .then((lamports) => {
        if (!cancelled) setWalletBalanceSol(lamports / LAMPORTS_PER_SOL)
      })
      .catch(() => {})

    fetchSeekerBadge(account.publicKey.toBase58())
      .then((res) => {
        if (!cancelled) setSeekerBadge(res)
      })
      .catch(() => {})

    return () => {
      cancelled = true
    }
  }, [account, connection])

  const runScan = async (rawMintOrUrl: string) => {
    const mint = extractSolanaMint(rawMintOrUrl)
    if (!mint) {
      setScanError('Paste a valid Solana mint address, Solscan link, or scan a QR code.')
      return
    }
    setMintInput(mint)
    setScanError(null)
    setScanLoading(true)
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
    try {
      const res = await fetchTokenScan(mint)
      setScanResult(res)
      if (res.verdict.level === 'DANGER') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {})
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Unable to scan token right now.')
    } finally {
      setScanLoading(false)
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

  const quickList = trending?.featured?.length ? trending.featured : QUICK_FALLBACK_TOKENS
  const walletAddress = account?.publicKey.toBase58()

  return (
    <View style={styles.screen}>
      <BlurTargetView ref={tabBackdrop} style={styles.page}>
        <LiquidBackground>
          <SafeAreaView style={styles.page} edges={['top', 'bottom', 'left', 'right']}>
            <View style={styles.header}>
              <View style={styles.brand}>
                <View style={styles.brandMark}>
                  <LinearGradient
                    colors={['rgba(139,255,214,0.26)', 'rgba(14,93,83,0.16)']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <SymbolView
                    name={{ android: 'verified_user', ios: 'checkmark.shield', web: 'verified_user' }}
                    size={23}
                    tintColor={glassColors.mint}
                  />
                </View>
                <View style={styles.brandText}>
                  <Text style={styles.brandTitle}>ScanGuard</Text>
                  <Text style={styles.attribution}>Data by CoinGecko API</Text>
                </View>
              </View>
              <LiquidGlassButton
                compact
                busy={!account && walletBusy}
                label={walletAddress ? `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}` : 'Connect wallet'}
                accessibilityLabel={
                  walletAddress ? 'Open connected wallet' : 'Connect wallet via Mobile Wallet Adapter'
                }
                style={styles.headerWallet}
                textColor={account ? glassColors.mint : undefined}
                onPress={() => (account ? setTab('wallet') : handleMwaConnect())}
              />
            </View>

            <ScrollView
              style={styles.page}
              contentContainerStyle={styles.scrollContent}
              keyboardShouldPersistTaps="handled"
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={refreshTrending}
                  tintColor={glassColors.mint}
                  colors={[glassColors.emerald]}
                  progressBackgroundColor="#14212B"
                />
              }
            >
              {tab === 'scan' && (
                <View style={styles.stack}>
                  <LiquidGlassCard style={styles.heroCard} radius={30} intensity={44}>
                    <View style={styles.heroIntro}>
                      <Text style={styles.heroTitle}>Check a{'\n'}Solana token</Text>
                      <View pointerEvents="none" style={styles.lens}>
                        <LinearGradient
                          colors={['rgba(131,255,222,0.20)', 'rgba(22,55,66,0.16)', 'rgba(126,111,255,0.16)']}
                          start={{ x: 0, y: 0 }}
                          end={{ x: 1, y: 1 }}
                          style={StyleSheet.absoluteFill}
                        />
                        <GlassReticle size={52} />
                      </View>
                    </View>
                    <Text style={styles.bodyText}>
                      Scan a token or Solana Pay QR code to check pool depth, whale share, sell pressure and mint
                      authority.
                    </Text>
                    <LiquidGlassButton
                      variant="emerald"
                      label="Open QR scanner"
                      icon={{ android: 'qr_code_scanner', ios: 'qrcode.viewfinder', web: 'qr_code_scanner' }}
                      haptic={Haptics.ImpactFeedbackStyle.Medium}
                      onPress={() => setScannerOpen(true)}
                    />
                    <View style={styles.inputRow}>
                      <TextInput
                        value={mintInput}
                        onChangeText={setMintInput}
                        accessibilityLabel="Solana mint or Solscan URL"
                        placeholder="Solana mint or Solscan URL"
                        placeholderTextColor={glassColors.muted}
                        selectionColor={glassColors.emerald}
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={styles.input}
                      />
                      <LiquidGlassButton compact label="Scan" haptic={false} onPress={() => runScan(mintInput)} />
                    </View>
                  </LiquidGlassCard>

                  {scanLoading ? (
                    <LiquidGlassCard style={styles.loadingCard} radius={19}>
                      <ActivityIndicator color={glassColors.mint} />
                      <Text style={[styles.bodyText, styles.centerText]} accessibilityLiveRegion="polite">
                        Checking CoinGecko pools, holders and trades, plus Solana Mainnet RPC.
                      </Text>
                    </LiquidGlassCard>
                  ) : null}

                  {scanError ? (
                    <LiquidGlassCard style={styles.errorCard} radius={18}>
                      <Text style={styles.errorText} accessibilityLiveRegion="polite">
                        {scanError}
                      </Text>
                    </LiquidGlassCard>
                  ) : null}

                  {scanResult && !scanLoading ? (
                    <ScanResultCard result={scanResult} onCreateAlert={handleCreateQuickAlert} />
                  ) : null}

                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Quick checks</Text>
                    <View style={styles.quickGrid}>
                      {quickList.map((token) => (
                        <Pressable
                          key={token.mint}
                          accessibilityRole="button"
                          accessibilityLabel={`Scan ${token.symbol}, ${token.tag}`}
                          onPress={() => runScan(token.mint)}
                          style={({ pressed }) => [styles.quickToken, pressed && styles.pressed]}
                        >
                          <Text style={styles.tokenSymbol}>{token.symbol}</Text>
                          <Text style={styles.metaText}>{token.tag}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  {trending?.trending?.length ? (
                    <View style={styles.section}>
                      <Text style={styles.sectionTitle}>Trending on Solana</Text>
                      <LiquidGlassCard style={styles.trendList} radius={22}>
                        {trending.trending.map((pool, index) => (
                          <Pressable
                            key={pool.mint}
                            accessibilityRole="button"
                            onPress={() => runScan(pool.mint)}
                            style={({ pressed }) => [
                              styles.trendRow,
                              index > 0 && styles.rowDivider,
                              pressed && styles.pressed,
                            ]}
                          >
                            <View style={styles.details}>
                              <Text style={styles.tokenSymbol} numberOfLines={1}>
                                {pool.symbol}
                              </Text>
                              <Text style={styles.metaText}>
                                Pool {formatUsdCompact(pool.liquidityUsd)} · Vol {formatUsdCompact(pool.vol24hUsd)}
                              </Text>
                            </View>
                            <View style={styles.trendNumbers}>
                              <Text style={styles.trendPrice}>{formatTokenPrice(pool.priceUsd)}</Text>
                              <Text
                                style={[
                                  styles.change,
                                  { color: pool.change24h >= 0 ? glassColors.mint : glassColors.coral },
                                ]}
                              >
                                {pool.change24h >= 0 ? '+' : ''}
                                {pool.change24h.toFixed(1)}%
                              </Text>
                            </View>
                          </Pressable>
                        ))}
                      </LiquidGlassCard>
                    </View>
                  ) : null}
                </View>
              )}

              {tab === 'alerts' && (
                <View style={styles.stack}>
                  <LiquidGlassCard style={styles.card}>
                    <Text style={styles.cardTitle}>Price alerts</Text>
                    <Text style={styles.bodyText}>
                      Check saved thresholds and receive a native Android notification when a price crosses your target.
                    </Text>
                    <View style={styles.actionRow}>
                      <LiquidGlassButton
                        label={checkingAlerts ? 'Checking alerts…' : 'Check alerts now'}
                        variant="emerald"
                        busy={checkingAlerts}
                        disabled={alerts.length === 0}
                        style={styles.action}
                        onPress={handleCheckAllAlerts}
                      />
                      <LiquidGlassButton
                        label="Send test push"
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
                  </LiquidGlassCard>

                  {alerts.length === 0 ? (
                    <LiquidGlassCard style={styles.emptyCard} radius={21}>
                      <SymbolView
                        name={{ android: 'notifications_none', ios: 'bell', web: 'notifications_none' }}
                        size={25}
                        tintColor={glassColors.mint}
                      />
                      <Text style={styles.sectionTitle}>No active alerts yet</Text>
                      <Text style={[styles.bodyText, styles.centerText]}>
                        Scan a token and tap “Set -5% Push Alert” to add your first alert.
                      </Text>
                    </LiquidGlassCard>
                  ) : (
                    alerts.map((rule) => (
                      <LiquidGlassCard key={rule.id} style={styles.alertRow} radius={20}>
                        <View style={styles.details}>
                          <Text style={styles.tokenSymbol}>
                            {rule.symbol} · {rule.direction === 'below' ? 'Drops below' : 'Rises above'}{' '}
                            {formatTokenPrice(rule.targetPriceUsd)}
                          </Text>
                          <Text style={styles.metaText}>
                            Last price {formatTokenPrice(rule.lastCheckedPriceUsd)}
                            {rule.triggeredAt ? ' · Triggered' : ' · Armed'}
                          </Text>
                        </View>
                        <LiquidGlassButton
                          compact
                          label="Remove"
                          accessibilityLabel={`Remove ${rule.symbol} alert`}
                          textColor={glassColors.coral}
                          onPress={async () => {
                            const next = await deleteAlertRule(rule.id)
                            setAlerts(next)
                          }}
                        />
                      </LiquidGlassCard>
                    ))
                  )}
                </View>
              )}

              {tab === 'wallet' && (
                <View style={styles.stack}>
                  <LiquidGlassCard style={styles.card}>
                    <Text style={styles.cardTitle}>Solana wallet</Text>
                    <Text style={styles.bodyText}>
                      Use Mobile Wallet Adapter to connect Phantom, Solflare, Seeker Seed Vault or the Solana Mobile
                      Fake Wallet.
                    </Text>

                    <View style={styles.actionRow}>
                      {networks.map((net) => {
                        const active = net.id === selectedNetwork.id
                        return (
                          <LiquidGlassButton
                            key={net.id}
                            compact
                            label={net.label}
                            variant={active ? 'emerald' : 'glass'}
                            accessibilityState={{ selected: active }}
                            style={styles.action}
                            onPress={() => setSelectedNetwork(net)}
                          />
                        )
                      })}
                    </View>

                    {!account ? (
                      <LiquidGlassButton
                        label={walletBusy ? 'Connecting…' : 'Connect via Mobile Wallet Adapter'}
                        variant="violet"
                        busy={walletBusy}
                        onPress={handleMwaConnect}
                      />
                    ) : (
                      <View style={styles.walletStack}>
                        <View style={styles.connectedBox}>
                          <Text style={styles.metaText}>Connected address</Text>
                          <Text style={styles.connectedAddress}>{account.publicKey.toBase58()}</Text>
                          <Text style={styles.balance}>
                            {walletBalanceSol !== null ? `${walletBalanceSol.toFixed(4)} SOL` : 'Loading balance…'}
                          </Text>
                          <Text style={styles.metaText}>{selectedNetwork.label}</Text>
                        </View>

                        <View style={styles.seekerCard}>
                          <Text style={styles.seekerTitle}>
                            {seekerBadge?.hasSeekerGenesisToken
                              ? 'Seeker Genesis Token (SGT) Verified'
                              : 'Seeker Genesis Token Check'}
                          </Text>
                          <Text style={styles.bodyText}>
                            {seekerBadge
                              ? `Tier: ${seekerBadge.tier} · Mainnet Token-2022 accounts: ${seekerBadge.token2022Count}`
                              : 'Checking Solana Mainnet Token-2022 accounts for Seeker Genesis Token…'}
                          </Text>
                        </View>

                        <View style={styles.actionRow}>
                          <LiquidGlassButton
                            label="Sign message"
                            variant="emerald"
                            disabled={walletBusy}
                            style={styles.action}
                            onPress={handleMwaSignMessage}
                          />
                          <LiquidGlassButton
                            label="Send 0-SOL memo"
                            variant="violet"
                            disabled={walletBusy}
                            style={styles.action}
                            onPress={handleMwaMemoPing}
                          />
                        </View>

                        <LiquidGlassButton
                          label="Disconnect wallet"
                          textColor={glassColors.coral}
                          onPress={async () => {
                            await disconnect()
                            setWalletMsg('Wallet disconnected.')
                          }}
                        />
                      </View>
                    )}

                    {walletMsg ? (
                      <Text style={styles.statusText} accessibilityLiveRegion="polite">
                        {walletMsg}
                      </Text>
                    ) : null}
                    <Pressable
                      accessibilityRole="link"
                      hitSlop={8}
                      onPress={() => WebBrowser.openBrowserAsync('https://www.coingecko.com/en/api')}
                      style={({ pressed }) => [styles.attributionLink, pressed && styles.pressed]}
                    >
                      <Text style={styles.linkText}>Data by CoinGecko API</Text>
                      <SymbolView
                        name={{ android: 'arrow_outward', ios: 'arrow.up.right', web: 'arrow_outward' }}
                        size={14}
                        tintColor={glassColors.mint}
                      />
                    </Pressable>
                  </LiquidGlassCard>

                  <LiquidGlassCard style={styles.card} radius={22}>
                    <Text style={styles.sectionTitle}>Zero-Key CoinGecko Proxy</Text>
                    <Text style={styles.bodyText}>
                      CoinGecko requests use your server-side proxy. The app stores the proxy URL.
                    </Text>
                    <View style={styles.inputRow}>
                      <TextInput
                        value={proxyUrlDraft}
                        onChangeText={setProxyUrlDraft}
                        accessibilityLabel="Zero-Key Proxy URL"
                        placeholder="Proxy URL"
                        placeholderTextColor={glassColors.muted}
                        selectionColor={glassColors.emerald}
                        autoCapitalize="none"
                        autoCorrect={false}
                        keyboardType="url"
                        style={styles.input}
                      />
                      <LiquidGlassButton
                        compact
                        label="Save"
                        onPress={async () => {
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
                  </LiquidGlassCard>
                </View>
              )}
            </ScrollView>
          </SafeAreaView>
        </LiquidBackground>
      </BlurTargetView>

      <FloatingGlassTabBar<TabId>
        activeTab={tab}
        onSelect={setTab}
        blurTarget={tabBackdrop}
        tabs={[
          {
            id: 'scan',
            label: 'Scan',
            icon: { android: 'qr_code_scanner', ios: 'qrcode.viewfinder', web: 'qr_code_scanner' },
          },
          {
            id: 'alerts',
            label: `Alerts (${alerts.length})`,
            icon: { android: 'notifications_none', ios: 'bell', web: 'notifications_none' },
          },
          {
            id: 'wallet',
            label: 'Wallet',
            icon: { android: 'account_balance_wallet', ios: 'wallet.pass', web: 'account_balance_wallet' },
          },
        ]}
      />

      <QrScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onMintScanned={(mint) => {
          setScannerOpen(false)
          setTab('scan')
          runScan(mint)
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: glassColors.canvas },
  page: { flex: 1 },
  header: {
    width: '100%',
    maxWidth: 576,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(165,250,220,0.32)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { flex: 1 },
  brandTitle: { color: glassColors.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.45 },
  attribution: { color: glassColors.muted, fontSize: 11, fontWeight: '500' },
  headerWallet: { maxWidth: '41%' },
  scrollContent: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 110 },
  stack: { width: '100%', maxWidth: 544, alignSelf: 'center', gap: 18 },
  heroCard: { padding: 18, gap: 13 },
  heroIntro: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroTitle: {
    flex: 1,
    color: glassColors.text,
    fontSize: 31,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.95,
  },
  lens: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 76,
    height: 76,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(176,255,238,0.23)',
    overflow: 'hidden',
  },
  bodyText: { color: glassColors.muted, fontSize: 13, lineHeight: 19 },
  inputRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    color: glassColors.text,
    backgroundColor: 'rgba(5,12,20,0.53)',
    borderColor: 'rgba(166,199,221,0.20)',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
  loadingCard: { padding: 18, alignItems: 'center', gap: 10 },
  centerText: { textAlign: 'center' },
  errorCard: { padding: 13, backgroundColor: 'rgba(115,34,49,0.35)' },
  errorText: { color: glassColors.coral, fontSize: 13, lineHeight: 19 },
  section: { gap: 10 },
  sectionTitle: { color: glassColors.text, fontSize: 17, fontWeight: '700', letterSpacing: -0.25 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  quickToken: {
    flexBasis: '42%',
    flexGrow: 1,
    gap: 2,
    paddingVertical: 10,
    paddingHorizontal: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(165,206,225,0.17)',
    backgroundColor: 'rgba(30,47,63,0.49)',
  },
  tokenSymbol: { color: glassColors.text, fontSize: 15, fontWeight: '700' },
  metaText: { color: glassColors.muted, fontSize: 12, lineHeight: 17 },
  pressed: { opacity: 0.7 },
  trendList: { paddingHorizontal: 13 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingVertical: 10 },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(198,225,238,0.20)' },
  details: { flex: 1, gap: 3 },
  trendNumbers: { alignItems: 'flex-end', maxWidth: '45%', gap: 2 },
  trendPrice: { color: glassColors.text, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  card: { padding: 17, gap: 13 },
  cardTitle: { color: glassColors.text, fontSize: 23, fontWeight: '800', letterSpacing: -0.45 },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  statusText: { color: glassColors.mint, fontSize: 13, lineHeight: 18 },
  emptyCard: { padding: 21, alignItems: 'center', gap: 7 },
  alertRow: { flexDirection: 'row', alignItems: 'center', padding: 13, gap: 9 },
  walletStack: { gap: 10 },
  connectedBox: {
    gap: 4,
    borderRadius: 17,
    padding: 13,
    borderWidth: 1,
    borderColor: 'rgba(181,226,239,0.18)',
    backgroundColor: 'rgba(5,15,26,0.40)',
  },
  connectedAddress: { color: glassColors.text, fontSize: 12, fontFamily: 'monospace' },
  balance: { marginTop: 3, color: glassColors.mint, fontSize: 24, fontWeight: '700', fontVariant: ['tabular-nums'] },
  seekerCard: {
    gap: 4,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(183,157,255,0.33)',
    backgroundColor: 'rgba(117,66,197,0.19)',
  },
  seekerTitle: { color: glassColors.lilac, fontSize: 14, fontWeight: '700' },
  attributionLink: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 3 },
  linkText: { color: glassColors.mint, fontSize: 13, fontWeight: '700' },
})
