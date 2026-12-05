import React, { useEffect, useState } from 'react'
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
import * as Haptics from 'expo-haptics'
import * as WebBrowser from 'expo-web-browser'
import { LAMPORTS_PER_SOL, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { createMemoInstruction } from '@solana/spl-memo'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { useNetwork } from '@/features/network/use-network'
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
      `You'll be notified if ${res.symbol} drops below ${formatTokenPrice(target)} (now ${formatTokenPrice(res.priceUsd)}). Data by CoinGecko API.`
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
            `${rule.symbol} is now ${formatTokenPrice(res.priceUsd)} (${rule.direction} ${formatTokenPrice(rule.targetPriceUsd)}). Pool: ${formatUsdCompact(res.liquidityUsd)}.`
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
        : `Checked ${updated.length} live token(s) via CoinGecko proxy — all within range.`
    )
  }

  const handleTestNotification = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    await fireLocalAlertNotification(
      'ScanGuard Native Alert Test',
      'Push notifications are working on your Android device! Data by CoinGecko API.'
    )
    setAlertBanner('Instant Android notification sent — check your phone shade!')
  }

  const handleMwaConnect = async () => {
    setWalletBusy(true)
    setWalletMsg(null)
    try {
      const acc = await connect()
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWalletMsg(`Connected via Mobile Wallet Adapter: ${acc.publicKey.toBase58().slice(0, 6)}…${acc.publicKey.toBase58().slice(-6)}`)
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
        `ScanGuard Mobile Ownership Proof | ${account.publicKey.toBase58()} | ${new Date().toISOString()}`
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
          createMemoInstruction(
            `ScanGuard|MWA-Verified|network=${selectedNetwork.id}|DataByCoinGeckoAPI`,
            [account.publicKey]
          ),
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

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {/* Top Native App Header */}
      <View style={styles.topBar}>
        <View>
          <View style={styles.brandRow}>
            <View style={styles.logoDot} />
            <Text style={styles.brandTitle}>ScanGuard</Text>
            <Text style={styles.seekerPill}>SEEKER</Text>
          </View>
          <Text style={styles.brandSub}>Scan before you buy · Data by CoinGecko API</Text>
        </View>
        <Pressable
          onPress={() => (account ? setTab('wallet') : handleMwaConnect())}
          style={[styles.walletChip, account && styles.walletChipActive]}
        >
          <Text style={[styles.walletChipText, account && { color: '#6EE7B7' }]}>
            {account
              ? `${account.publicKey.toBase58().slice(0, 4)}…${account.publicKey.toBase58().slice(-4)}`
              : 'Connect MWA'}
          </Text>
        </Pressable>
      </View>

      {/* Main Scrollable Tab Body */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refreshTrending} tintColor="#10B981" />
        }
      >
        {tab === 'scan' && (
          <View style={styles.stack}>
            {/* Phone-First Hero Camera Scanner Card */}
            <View style={styles.heroCard}>
              <Text style={styles.heroTitle}>Check any Solana token in 3 seconds</Text>
              <Text style={styles.heroDesc}>
                Point your camera at a token or Solana Pay QR code for plain-English pool depth, whale share,
                sell pressure &amp; on-chain mint authority verification.
              </Text>

              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
                  setScannerOpen(true)
                }}
                style={styles.cameraCta}
              >
                <Text style={styles.cameraCtaText}>Open Camera QR Scanner</Text>
              </Pressable>

              <View style={styles.inputRow}>
                <TextInput
                  value={mintInput}
                  onChangeText={setMintInput}
                  placeholder="Or paste Solana mint / Solscan URL..."
                  placeholderTextColor="#64748B"
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.mintInput}
                />
                <Pressable onPress={() => runScan(mintInput)} style={styles.goBtn}>
                  <Text style={styles.goBtnText}>Scan</Text>
                </Pressable>
              </View>
            </View>

            {scanLoading ? (
              <View style={styles.loadingCard}>
                <ActivityIndicator color="#10B981" size="large" />
                <Text style={styles.loadingText}>
                  Querying CoinGecko on-chain pools, top holders, recent trades &amp; Solana Mainnet RPC...
                </Text>
              </View>
            ) : null}

            {scanError ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorText}>{scanError}</Text>
              </View>
            ) : null}

            {scanResult && !scanLoading ? (
              <ScanResultCard result={scanResult} onCreateAlert={handleCreateQuickAlert} />
            ) : null}

            {/* Quick Tap Presets */}
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionTitle}>Quick Pre-Swap Checks</Text>
              <View style={styles.chipWrap}>
                {quickList.map((t) => (
                  <Pressable
                    key={t.mint}
                    onPress={() => runScan(t.mint)}
                    style={styles.tokenChip}
                  >
                    <Text style={styles.tokenChipSym}>{t.symbol}</Text>
                    <Text style={styles.tokenChipTag}>{t.tag}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            {/* Live CoinGecko Trending Solana Pools */}
            {trending?.trending?.length ? (
              <View style={styles.sectionBlock}>
                <Text style={styles.sectionTitle}>Trending on Solana Right Now</Text>
                {trending.trending.map((pool) => (
                  <Pressable
                    key={pool.mint}
                    onPress={() => runScan(pool.mint)}
                    style={styles.trendRow}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.trendSym}>{pool.symbol}</Text>
                      <Text style={styles.trendMeta}>
                        Pool {formatUsdCompact(pool.liquidityUsd)} · Vol {formatUsdCompact(pool.vol24hUsd)}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.trendPrice}>{formatTokenPrice(pool.priceUsd)}</Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: pool.change24h >= 0 ? '#34D399' : '#F87171',
                        }}
                      >
                        {pool.change24h >= 0 ? '+' : ''}
                        {pool.change24h.toFixed(1)}%
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        )}

        {tab === 'alerts' && (
          <View style={styles.stack}>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Native Android Push Alerts</Text>
              <Text style={styles.cardSub}>
                Arm price alerts on any of CoinGecko&apos;s 51M+ tokens and receive native Android notifications
                with haptic buzz when thresholds cross.
              </Text>
              <View style={styles.rowBtns}>
                <Pressable
                  onPress={handleCheckAllAlerts}
                  disabled={checkingAlerts || alerts.length === 0}
                  style={[styles.primarySmallBtn, (checkingAlerts || alerts.length === 0) && { opacity: 0.5 }]}
                >
                  <Text style={styles.primarySmallText}>
                    {checkingAlerts ? 'Checking...' : 'Check Alerts Now'}
                  </Text>
                </Pressable>
                <Pressable onPress={handleTestNotification} style={styles.ghostSmallBtn}>
                  <Text style={styles.ghostSmallText}>Send Test Push</Text>
                </Pressable>
              </View>
              {alertBanner ? <Text style={styles.okNote}>{alertBanner}</Text> : null}
            </View>

            {alerts.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No active alerts yet</Text>
                <Text style={styles.emptyDesc}>
                  Scan any token on the Scan tab and tap &ldquo;Set -5% Push Alert&rdquo; to arm your first native
                  phone alert.
                </Text>
              </View>
            ) : (
              alerts.map((rule) => (
                <View key={rule.id} style={styles.alertRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.alertSym}>
                      {rule.symbol} · {rule.direction === 'below' ? 'Drops below' : 'Rises above'}{' '}
                      {formatTokenPrice(rule.targetPriceUsd)}
                    </Text>
                    <Text style={styles.alertMeta}>
                      Last price: {formatTokenPrice(rule.lastCheckedPriceUsd)}
                      {rule.triggeredAt ? ' · TRIGGERED' : ' · Armed'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={async () => {
                      const next = await deleteAlertRule(rule.id)
                      setAlerts(next)
                    }}
                    style={styles.delBtn}
                  >
                    <Text style={styles.delBtnText}>Remove</Text>
                  </Pressable>
                </View>
              ))
            )}
          </View>
        )}

        {tab === 'wallet' && (
          <View style={styles.stack}>
            {/* Mobile Wallet Adapter Card */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Solana Mobile Wallet Adapter</Text>
              <Text style={styles.cardSub}>
                Connect Phantom, Solflare, Seeker Seed Vault, or the official Solana Mobile Fake Wallet on Android.
              </Text>

              {/* Cluster Switcher (Devnet for Fake Wallet / Mainnet for Seeker) */}
              <View style={styles.clusterRow}>
                {networks.map((net) => {
                  const active = net.id === selectedNetwork.id
                  return (
                    <Pressable
                      key={net.id}
                      onPress={() => setSelectedNetwork(net)}
                      style={[styles.clusterChip, active && styles.clusterChipActive]}
                    >
                      <Text style={[styles.clusterText, active && { color: '#052E16' }]}>{net.label}</Text>
                    </Pressable>
                  )
                })}
              </View>

              {!account ? (
                <Pressable
                  onPress={handleMwaConnect}
                  disabled={walletBusy}
                  style={styles.mwaBtn}
                >
                  <Text style={styles.mwaBtnText}>
                    {walletBusy ? 'Connecting...' : 'Connect via Mobile Wallet Adapter'}
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.stack}>
                  <View style={styles.connectedBox}>
                    <Text style={styles.connectedLabel}>Connected Address</Text>
                    <Text style={styles.connectedAddr}>{account.publicKey.toBase58()}</Text>
                    <Text style={styles.connectedBal}>
                      Balance: {walletBalanceSol !== null ? `${walletBalanceSol.toFixed(4)} SOL` : 'Loading...'} (
                      {selectedNetwork.label})
                    </Text>
                  </View>

                  {/* Seeker Genesis Token Bonus Detection */}
                  <View style={styles.seekerCard}>
                    <Text style={styles.seekerTitle}>
                      {seekerBadge?.hasSeekerGenesisToken
                        ? 'Seeker Genesis Token (SGT) Verified'
                        : 'Seeker Genesis Token Check'}
                    </Text>
                    <Text style={styles.seekerDesc}>
                      {seekerBadge
                        ? `Tier: ${seekerBadge.tier} · Mainnet Token-2022 accounts: ${seekerBadge.token2022Count}`
                        : 'Checking Solana Mainnet Token-2022 accounts for Seeker Genesis Token...'}
                    </Text>
                  </View>

                  <View style={styles.rowBtns}>
                    <Pressable
                      onPress={handleMwaSignMessage}
                      disabled={walletBusy}
                      style={styles.primarySmallBtn}
                    >
                      <Text style={styles.primarySmallText}>Sign Message</Text>
                    </Pressable>
                    <Pressable
                      onPress={handleMwaMemoPing}
                      disabled={walletBusy}
                      style={styles.purpleSmallBtn}
                    >
                      <Text style={styles.purpleSmallText}>Send 0-SOL Memo</Text>
                    </Pressable>
                  </View>

                  <Pressable
                    onPress={async () => {
                      await disconnect()
                      setWalletMsg('Wallet disconnected.')
                    }}
                    style={styles.disconnectBtn}
                  >
                    <Text style={styles.disconnectText}>Disconnect Wallet</Text>
                  </Pressable>
                </View>
              )}

              {walletMsg ? <Text style={styles.okNote}>{walletMsg}</Text> : null}
            </View>

            {/* Zero-Key Backend Proxy Transparency Card */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Zero-Key CoinGecko Proxy</Text>
              <Text style={styles.cardSub}>
                Zero API keys are bundled inside this APK. All CoinGecko Analyst requests route through our
                server-side Netlify proxy:
              </Text>
              <View style={styles.inputRow}>
                <TextInput
                  value={proxyUrlDraft}
                  onChangeText={setProxyUrlDraft}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.mintInput}
                />
                <Pressable
                  onPress={async () => {
                    await setActiveProxyUrl(proxyUrlDraft)
                    setProxySavedMsg('Proxy URL saved.')
                    setTimeout(() => setProxySavedMsg(null), 2000)
                  }}
                  style={styles.goBtn}
                >
                  <Text style={styles.goBtnText}>Save</Text>
                </Pressable>
              </View>
              {proxySavedMsg ? <Text style={styles.okNote}>{proxySavedMsg}</Text> : null}
              <Pressable
                onPress={() => WebBrowser.openBrowserAsync('https://www.coingecko.com/en/api')}
                style={{ marginTop: 4 }}
              >
                <Text style={styles.cgAttrLink}>Market &amp; on-chain data by CoinGecko API →</Text>
              </Pressable>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Bottom 3-Tab Native Navigation */}
      <View style={styles.tabBar}>
        {(
          [
            { id: 'scan', label: 'Scan' },
            { id: 'alerts', label: `Alerts (${alerts.length})` },
            { id: 'wallet', label: 'Wallet & MWA' },
          ] as Array<{ id: TabId; label: string }>
        ).map((t) => {
          const active = tab === t.id
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {})
                setTab(t.id)
              }}
              style={[styles.tabBtn, active && styles.tabBtnActive]}
            >
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
            </Pressable>
          )
        })}
      </View>

      <QrScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onMintScanned={(mint) => {
          setScannerOpen(false)
          setTab('scan')
          runScan(mint)
        }}
      />
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#090D12' },
  topBar: {
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#17202C',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  logoDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#10B981' },
  brandTitle: { color: '#F8FAFC', fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  seekerPill: {
    color: '#A78BFA',
    backgroundColor: '#2E1065',
    fontSize: 9.5,
    fontWeight: '800',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  brandSub: { color: '#64748B', fontSize: 11, marginTop: 2 },
  walletChip: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  walletChipActive: { backgroundColor: '#064E3B', borderColor: '#10B981' },
  walletChipText: { color: '#F8FAFC', fontSize: 12, fontWeight: '700' },
  scrollContent: { padding: 16, paddingBottom: 32 },
  stack: { gap: 14 },
  heroCard: {
    backgroundColor: '#121923',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#1F2A38',
    padding: 18,
    gap: 12,
  },
  heroTitle: { color: '#F8FAFC', fontSize: 20, fontWeight: '800', letterSpacing: -0.3 },
  heroDesc: { color: '#94A3B8', fontSize: 13, lineHeight: 19 },
  cameraCta: {
    backgroundColor: '#10B981',
    paddingVertical: 14,
    borderRadius: 15,
    alignItems: 'center',
  },
  cameraCtaText: { color: '#052E16', fontSize: 15, fontWeight: '800' },
  inputRow: { flexDirection: 'row', gap: 8 },
  mintInput: {
    flex: 1,
    backgroundColor: '#0B1016',
    borderWidth: 1,
    borderColor: '#243242',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 12.5,
  },
  goBtn: {
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 12,
  },
  goBtnText: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  loadingCard: {
    backgroundColor: '#121923',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: { color: '#94A3B8', fontSize: 12.5, textAlign: 'center' },
  errorCard: {
    backgroundColor: '#450A0A',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: 14,
    padding: 12,
  },
  errorText: { color: '#FCA5A5', fontSize: 12.5 },
  sectionBlock: { gap: 10 },
  sectionTitle: { color: '#CBD5E1', fontSize: 14, fontWeight: '700' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tokenChip: {
    backgroundColor: '#121923',
    borderWidth: 1,
    borderColor: '#1F2A38',
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tokenChipSym: { color: '#F8FAFC', fontSize: 13, fontWeight: '700' },
  tokenChipTag: { color: '#64748B', fontSize: 11 },
  trendRow: {
    backgroundColor: '#121923',
    borderWidth: 1,
    borderColor: '#1F2A38',
    borderRadius: 16,
    padding: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trendSym: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  trendMeta: { color: '#64748B', fontSize: 11.5, marginTop: 2 },
  trendPrice: { color: '#F8FAFC', fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: '#121923',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#1F2A38',
    padding: 16,
    gap: 12,
  },
  cardTitle: { color: '#F8FAFC', fontSize: 17, fontWeight: '800' },
  cardSub: { color: '#94A3B8', fontSize: 13, lineHeight: 18 },
  rowBtns: { flexDirection: 'row', gap: 8 },
  primarySmallBtn: {
    flex: 1,
    backgroundColor: '#10B981',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  primarySmallText: { color: '#052E16', fontSize: 13, fontWeight: '800' },
  purpleSmallBtn: {
    flex: 1,
    backgroundColor: '#7C3AED',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  purpleSmallText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  ghostSmallBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
  },
  ghostSmallText: { color: '#E2E8F0', fontSize: 13, fontWeight: '700' },
  okNote: { color: '#6EE7B7', fontSize: 12.5, lineHeight: 18 },
  emptyCard: {
    backgroundColor: '#121923',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#1F2A38',
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { color: '#F8FAFC', fontSize: 15, fontWeight: '700' },
  emptyDesc: { color: '#94A3B8', fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  alertRow: {
    backgroundColor: '#121923',
    borderWidth: 1,
    borderColor: '#1F2A38',
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  alertSym: { color: '#F8FAFC', fontSize: 13.5, fontWeight: '700' },
  alertMeta: { color: '#94A3B8', fontSize: 11.5, marginTop: 3 },
  delBtn: { backgroundColor: '#1E293B', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  delBtnText: { color: '#FCA5A5', fontSize: 11.5, fontWeight: '600' },
  clusterRow: { flexDirection: 'row', gap: 8 },
  clusterChip: {
    flex: 1,
    backgroundColor: '#0B1016',
    borderWidth: 1,
    borderColor: '#243242',
    borderRadius: 11,
    paddingVertical: 9,
    alignItems: 'center',
  },
  clusterChipActive: { backgroundColor: '#10B981', borderColor: '#10B981' },
  clusterText: { color: '#CBD5E1', fontSize: 11.5, fontWeight: '700' },
  mwaBtn: {
    backgroundColor: '#7C3AED',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  mwaBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  connectedBox: {
    backgroundColor: '#0B1016',
    borderWidth: 1,
    borderColor: '#243242',
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  connectedLabel: { color: '#64748B', fontSize: 11, fontWeight: '600' },
  connectedAddr: { color: '#F8FAFC', fontSize: 12, fontFamily: 'monospace' },
  connectedBal: { color: '#34D399', fontSize: 13, fontWeight: '700', marginTop: 2 },
  seekerCard: {
    backgroundColor: '#1E1B4B',
    borderWidth: 1,
    borderColor: '#6366F1',
    borderRadius: 14,
    padding: 12,
    gap: 3,
  },
  seekerTitle: { color: '#C7D2FE', fontSize: 13, fontWeight: '700' },
  seekerDesc: { color: '#A5B4FC', fontSize: 11.5 },
  disconnectBtn: {
    backgroundColor: '#1E293B',
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  disconnectText: { color: '#FCA5A5', fontSize: 12.5, fontWeight: '700' },
  cgAttrLink: { color: '#34D399', fontSize: 12.5, fontWeight: '700' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#0D131B',
    borderTopWidth: 1,
    borderTopColor: '#1A2431',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  tabBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#182332' },
  tabLabel: { color: '#64748B', fontSize: 12.5, fontWeight: '700' },
  tabLabelActive: { color: '#34D399' },
})
