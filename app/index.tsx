import { type ComponentRef, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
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
  ReduceMotion,
  type SharedValue,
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
  LiquidInteractiveCard,
  LiquidRow,
  LiquidSegmentedControl,
  LiquidSurfaceButton,
  PillButton,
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
import { languages, type LocalizedMessage, type MessageKey, networkLabel, useI18n } from '@/lib/i18n'
import { extractSolanaMint, formatTokenPrice, formatUsdCompact } from '@/lib/qr-parser'
import {
  fetchSeekerBadge,
  fetchTokenScan,
  fetchTrendingTokens,
  getActiveProxyUrl,
  setActiveProxyUrl,
  TokenScanError,
  type SeekerBadgeResult,
  type TokenScanResult,
  type TrendingPayload,
} from '@/lib/scanguard-api'
import { themePreferences, useAppTheme } from '@/lib/theme'

const tabs = [
  {
    id: 'scan',
    label: 'scan.tab',
    title: 'scan.title',
    description: 'scan.description',
    icon: 'scan-outline',
    selectedIcon: 'scan',
  },
  {
    id: 'alerts',
    label: 'alerts.tab',
    title: 'alerts.title',
    description: 'alerts.description',
    icon: 'notifications-outline',
    selectedIcon: 'notifications',
  },
  {
    id: 'wallet',
    label: 'wallet.tab',
    title: 'wallet.title',
    description: 'wallet.description',
    icon: 'wallet-outline',
    selectedIcon: 'wallet',
  },
] as const

const languageSegments = languages.map(({ id, label, nativeName }) => ({ id, label, accessibilityLabel: nativeName }))

const QUICK_FALLBACK_TOKENS = [
  { symbol: 'JUP', name: 'Jupiter', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', tag: 'Blue Chip' },
  { symbol: 'BONK', name: 'Bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', tag: 'Meme' },
  { symbol: 'NVDAx', name: 'Nvidia xStock', mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', tag: 'RWA Stock' },
  { symbol: 'USDY', name: 'Ondo Treasury', mint: 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6', tag: 'Treasury' },
]

const quickTokenTags = new Map<string, MessageKey>([
  ['Blue Chip', 'scan.blueChip'],
  ['Meme', 'scan.meme'],
  ['RWA Stock', 'scan.rwaStock'],
  ['Tokenized Stock', 'scan.tokenizedStock'],
  ['Treasury', 'scan.treasury'],
  ['US Treasury', 'scan.usTreasury'],
  ['Native', 'scan.native'],
])

const sectionGap = 22
const dockSize = 60
const dockGap = 12

function TabPage({
  index,
  active,
  transition,
  progress,
  children,
}: {
  index: number
  active: boolean
  transition: SharedValue<{ from: number; to: number }>
  progress: SharedValue<number>
  children: ReactNode
}) {
  const motion = useAnimatedStyle(() => {
    const { from, to } = transition.get()
    const fraction = progress.get()
    if (index === to) return { opacity: from === to ? 1 : fraction, zIndex: 2 }
    return { opacity: index === from ? 1 - fraction : 0, zIndex: 1 }
  })

  return (
    <Animated.View
      pointerEvents={active ? 'auto' : 'none'}
      accessibilityElementsHidden={!active}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, motion]}
    >
      {children}
    </Animated.View>
  )
}

export default function HomeScreen() {
  const { account, connect, disconnect, connection, signMessage, signAndSendTransactions } = useMobileWallet()
  const { networks, selectedNetwork, setSelectedNetwork } = useNetwork()
  const { locale, setLocale, t } = useI18n()
  const { preference, isDark, colors, surfaces, setPreference, toggleQuickTheme } = useAppTheme()
  const insets = useSafeAreaInsets()
  const { width, fontScale } = useWindowDimensions()
  const scrollView = useRef<ComponentRef<typeof ScrollView>>(null)
  const scanFeedbackOffset = useRef(0)
  const revealScanOnLayout = useRef(false)
  const scanRequest = useRef(0)
  const walletAddress = account?.publicKey.toBase58()
  const balanceKey = `${selectedNetwork.id}:${walletAddress ?? ''}`
  const screenGlass = colors.screenGlass

  const [tabIndex, setTabIndex] = useState(0)
  const previousTabIndex = useRef(tabIndex)
  const tabTransition = useSharedValue({ from: 0, to: 0 })
  const tabProgress = useSharedValue(1)
  const [languageOpen, setLanguageOpen] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)
  const [mintInput, setMintInput] = useState('')
  const [scanLoading, setScanLoading] = useState(false)
  const [scanError, setScanError] = useState<LocalizedMessage | null>(null)
  const [scanResult, setScanResult] = useState<TokenScanResult | null>(null)

  const [trending, setTrending] = useState<TrendingPayload | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  // Alerts state
  const [alerts, setAlerts] = useState<TokenAlertRule[]>([])
  const [checkingAlerts, setCheckingAlerts] = useState(false)
  const [alertBanner, setAlertBanner] = useState<LocalizedMessage | null>(null)

  // Wallet & Seeker Genesis state
  const [walletBusy, setWalletBusy] = useState(false)
  const [walletBalance, setWalletBalance] = useState<{ key: string; sol: number } | null>(null)
  const [walletMsg, setWalletMsg] = useState<LocalizedMessage | null>(null)
  const [seekerStatus, setSeekerStatus] = useState<SeekerBadgeResult | null>(null)
  const [proxyUrlDraft, setProxyUrlDraft] = useState('')
  const [proxySaved, setProxySaved] = useState(false)

  const languageHeight = useSharedValue(0)
  const languageProgress = useSharedValue(0)
  const languageDisclosure = useAnimatedStyle(() => {
    const p = languageProgress.get()
    return {
      height: languageHeight.get() * p,
      marginTop: 8 * p,
    }
  })
  const languagePanelMotion = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - languageProgress.get()) * -10 }],
  }))
  const languageIndex = languages.findIndex(({ id }) => id === locale)
  const activeLanguage = languages[languageIndex]
  const themeSegments = themePreferences.map((id) => ({
    id,
    label: t(`theme.${id}`),
    nativeID: `wallet-appearance-${id}`,
  }))
  const themeIndex = themePreferences.indexOf(preference)

  const toggleLanguage = () => {
    const next = !languageOpen
    setLanguageOpen(next)
    languageProgress.set(withTiming(next ? 1 : 0, { duration: 220, easing: Easing.out(Easing.cubic) }))
  }

  const selectLanguage = (index: number) => {
    const language = languages[index]
    if (language) setLocale(language.id)
  }

  const selectAppearance = (index: number) => {
    const segment = themeSegments[index]
    if (segment) setPreference(segment.id, { nativeID: segment.nativeID })
  }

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
      setScanError({ key: 'scan.invalidMint' })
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
    } catch (error) {
      if (request === scanRequest.current) {
        if (!(error instanceof TokenScanError)) setScanError({ key: 'scan.failed' })
        else if (error.status === 400) setScanError({ key: 'scan.invalidMint' })
        else if (error.status === 404) setScanError({ key: 'scan.tokenNotFound' })
        else setScanError({ key: 'scan.httpFailed', values: { status: error.status } })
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
      t('alerts.armedTitle', { symbol: res.symbol }),
      `${t('alerts.armedBody', {
        symbol: res.symbol,
        target: formatTokenPrice(target),
        current: formatTokenPrice(res.priceUsd),
      })} ${attributionLabel}.`,
      t('alerts.channel'),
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
            t('alerts.triggeredTitle', { symbol: rule.symbol }),
            t('alerts.triggeredBody', {
              symbol: rule.symbol,
              price: formatTokenPrice(res.priceUsd),
              target: formatTokenPrice(rule.targetPriceUsd),
              pool: formatUsdCompact(res.liquidityUsd),
            }),
            t('alerts.channel'),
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
    if (hitCount === 0) setAlertBanner({ key: 'alerts.checked' })
    else if (hitCount === 1) setAlertBanner({ key: 'alerts.hitOne' })
    else setAlertBanner({ key: 'alerts.hitMany', values: { count: hitCount } })
  }

  const handleTestNotification = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
    await fireLocalAlertNotification(
      t('alerts.testTitle'),
      `${t('alerts.testBody')} ${attributionLabel}.`,
      t('alerts.channel'),
    )
    setAlertBanner({ key: 'alerts.testSent' })
  }

  const handleMwaConnect = async () => {
    setWalletBusy(true)
    setWalletMsg(null)
    try {
      const acc = await connect()
      const address = acc.publicKey.toBase58()
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWalletMsg({ key: 'wallet.connected', values: { address: `${address.slice(0, 6)}…${address.slice(-6)}` } })
    } catch {
      setWalletMsg({ key: 'wallet.connectFailed' })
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
      setWalletMsg({ key: 'wallet.signed', values: { bytes: sigBytes.length } })
    } catch {
      setWalletMsg({ key: 'wallet.signFailed' })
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
          createMemoInstruction(`ScanGuard|MWA-Verified|network=${selectedNetwork.id}|${attributionLabel}`, [
            account.publicKey,
          ]),
        ],
      }).compileToLegacyMessage()

      const tx = new VersionedTransaction(message)
      const sig = await signAndSendTransactions(tx, minContextSlot)
      const sigStr = Array.isArray(sig) ? sig[0] : sig
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWalletMsg({ key: 'wallet.memoConfirmed', values: { signature: String(sigStr).slice(0, 22) } })
    } catch {
      setWalletMsg({ key: 'wallet.transactionFailed' })
    } finally {
      setWalletBusy(false)
    }
  }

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

  const handleTabSelect = useCallback((index: number) => {
    if (!tabs[index]) return
    if (index !== 0) revealScanOnLayout.current = false
    setTabIndex(index)
  }, [])

  useLayoutEffect(() => {
    if (tabIndex === previousTabIndex.current) return
    tabTransition.set({ from: previousTabIndex.current, to: tabIndex })
    tabProgress.set(0)
    tabProgress.set(withTiming(1, { duration: 160, easing: Easing.inOut(Easing.quad) }))
    previousTabIndex.current = tabIndex
    if (tabIndex === 0 && revealScanOnLayout.current && scanFeedbackOffset.current > 0) {
      revealScanOnLayout.current = false
      scrollView.current?.scrollTo({ y: scanFeedbackOffset.current, animated: true })
    }
  }, [tabIndex, tabProgress, tabTransition])

  const handleBrandPress = () => {
    if (tabIndex !== 0) handleTabSelect(0)
    scrollView.current?.scrollTo({ y: 0, animated: tabIndex === 0 })
  }

  const handleWalletPillPress = () => {
    handleTabSelect(2)
    if (!walletAddress) handleMwaConnect()
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <GlassBackdropSource
        name="screen"
        style={StyleSheet.absoluteFill}
        importantForAccessibility={scannerOpen ? 'no-hide-descendants' : 'auto'}
      >
        <View
          pointerEvents="none"
          style={[
            styles.ambientCanvas,
            { backgroundColor: colors.canvas, experimental_backgroundImage: colors.ambientGradient },
          ]}
        />
        {tabs.map((tab, index) => (
          <TabPage
            key={tab.id}
            index={index}
            active={tabIndex === index}
            transition={tabTransition}
            progress={tabProgress}
          >
            <ScrollView
              ref={index === 0 ? scrollView : undefined}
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
                index === 0 ? (
                  <RefreshControl
                    refreshing={refreshing}
                    onRefresh={() => {
                      setRefreshing(true)
                      refreshTrending()
                    }}
                    tintColor={colors.blue}
                    colors={[colors.blue]}
                    progressBackgroundColor={isDark ? '#181D2B' : colors.white}
                    progressViewOffset={insets.top + 62}
                  />
                ) : undefined
              }
            >
              <View style={{ paddingLeft: left, paddingRight: right }}>
                <View style={styles.content}>
                  <View style={styles.pageHeading}>
                    <Text accessibilityRole="header" style={[styles.pageTitle, { color: colors.ink }]}>
                      {t(tab.title)}
                    </Text>
                    <Text style={[styles.body, { color: colors.muted }]}>{t(tab.description)}</Text>
                    <View>
                      <View style={styles.headingActions}>
                        <AttributionPill />
                        {tab.id === 'scan' && (
                          <>
                            <LiquidSurfaceButton
                              accessibilityLabel={t('language.current', { language: activeLanguage.nativeName })}
                              accessibilityState={{ expanded: languageOpen }}
                              hitSlop={6}
                              onPress={toggleLanguage}
                              style={styles.languagePill}
                            >
                              <Ionicons name="globe-outline" size={15} color={colors.link} />
                              <Text style={[styles.languagePillText, { color: colors.link }]}>
                                {activeLanguage.label}
                              </Text>
                              <Ionicons
                                name={languageOpen ? 'chevron-up' : 'chevron-down'}
                                size={12}
                                color={colors.link}
                              />
                            </LiquidSurfaceButton>
                            <LiquidSurfaceButton
                              accessibilityLabel={t(isDark ? 'theme.toggleLight' : 'theme.toggleDark')}
                              hitSlop={6}
                              haptic={false}
                              onPress={(event) => {
                                const { pageX, pageY } = event.nativeEvent
                                toggleQuickTheme({ x: pageX, y: pageY })
                              }}
                              style={styles.themePill}
                            >
                              <Ionicons
                                name={isDark ? 'sunny-outline' : 'moon-outline'}
                                size={15}
                                color={isDark ? '#FCD34D' : colors.link}
                              />
                            </LiquidSurfaceButton>
                          </>
                        )}
                      </View>
                      {tab.id === 'scan' && (
                        <Animated.View
                          accessibilityElementsHidden={!languageOpen}
                          importantForAccessibility={languageOpen ? 'auto' : 'no-hide-descendants'}
                          pointerEvents={languageOpen ? 'auto' : 'none'}
                          style={[styles.languageDisclosure, languageDisclosure]}
                        >
                          <Animated.View
                            onLayout={({ nativeEvent: { layout } }) => languageHeight.set(layout.height)}
                            style={[styles.languagePanel, languagePanelMotion]}
                          >
                            <LiquidSegmentedControl
                              segments={languageSegments}
                              selectedIndex={languageIndex}
                              onSelect={selectLanguage}
                            />
                          </Animated.View>
                        </Animated.View>
                      )}
                    </View>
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
                          <Text style={[styles.feedbackText, { color: colors.muted }]} accessibilityLiveRegion="polite">
                            {t('scan.loading')}
                          </Text>
                        </View>
                      ) : null}

                      {scanError ? (
                        <View style={[surfaces.card, styles.feedbackCard, { backgroundColor: colors.errorCardBg }]}>
                          <Ionicons name="alert-circle-outline" size={22} color={colors.red} />
                          <Text style={[styles.errorText, { color: colors.red }]} accessibilityLiveRegion="polite">
                            {t(scanError.key, scanError.values)}
                          </Text>
                        </View>
                      ) : null}

                      {scanResult && !scanLoading ? (
                        <ScanResultCard
                          key={scanResult.mint}
                          result={scanResult}
                          onCreateAlert={handleCreateQuickAlert}
                        />
                      ) : null}

                      <View style={styles.section}>
                        <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.ink }]}>
                          {t('scan.quickChecks')}
                        </Text>
                        <View style={styles.quickGrid}>
                          {quickList.map((token, index) => {
                            const tokenColor = colors.quickTokenColors[index % colors.quickTokenColors.length]
                            const tagKey = quickTokenTags.get(token.tag)
                            const tag = tagKey ? t(tagKey) : token.tag
                            return (
                              <LiquidInteractiveCard
                                key={token.mint}
                                accessibilityLabel={t('scan.quickToken', {
                                  symbol: token.symbol,
                                  name: token.name,
                                  tag,
                                })}
                                onPress={() => runScan(token.mint)}
                                style={styles.quickToken}
                              >
                                <View style={styles.quickTokenTop}>
                                  <View style={[styles.ticker, { backgroundColor: tokenColor.fill }]}>
                                    <Text style={[styles.tickerText, { color: tokenColor.text }]} numberOfLines={1}>
                                      {token.symbol}
                                    </Text>
                                  </View>
                                  <Ionicons name="chevron-forward" size={15} color={colors.chevron} />
                                </View>
                                <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                                  {token.name}
                                </Text>
                                <Text style={[styles.meta, { color: colors.muted }]}>{tag}</Text>
                              </LiquidInteractiveCard>
                            )
                          })}
                        </View>
                      </View>

                      {trending?.trending?.length ? (
                        <View style={styles.section}>
                          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.ink }]}>
                            {t('scan.trending')}
                          </Text>
                          <View style={[surfaces.card, styles.listCard]}>
                            {trending.trending.map((pool) => (
                              <LiquidRow
                                key={pool.mint}
                                accessibilityLabel={t('scan.trendingToken', {
                                  symbol: pool.symbol,
                                  price: formatTokenPrice(pool.priceUsd),
                                })}
                                onPress={() => runScan(pool.mint)}
                                style={styles.trendRow}
                              >
                                <View style={styles.rowDetails}>
                                  <Text style={[styles.rowTitle, { color: colors.ink }]} numberOfLines={1}>
                                    {pool.symbol}
                                  </Text>
                                  <Text style={[styles.meta, { color: colors.muted }]}>
                                    {t('scan.poolActivity', {
                                      liquidity: formatUsdCompact(pool.liquidityUsd),
                                      volume: formatUsdCompact(pool.vol24hUsd),
                                    })}
                                  </Text>
                                </View>
                                <View style={styles.trendNumbers}>
                                  <Text
                                    style={[styles.trendPrice, { color: colors.ink }]}
                                    numberOfLines={1}
                                    adjustsFontSizeToFit
                                  >
                                    {formatTokenPrice(pool.priceUsd)}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.change,
                                      { color: pool.change24h >= 0 ? colors.positive : colors.red },
                                    ]}
                                  >
                                    {pool.change24h >= 0 ? '+' : ''}
                                    {pool.change24h.toFixed(1)}%
                                  </Text>
                                </View>
                                <Ionicons name="chevron-forward" size={15} color={colors.chevron} />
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
                          <View style={[styles.glyphTile, { backgroundColor: colors.blueTileBg }]}>
                            <Ionicons name="notifications-outline" size={23} color={colors.blue} />
                          </View>
                          <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
                            {t('alerts.controls')}
                          </Text>
                        </View>
                        <View style={styles.actionRow}>
                          <PillButton
                            label={t(checkingAlerts ? 'alerts.checking' : 'alerts.checkNow')}
                            busy={checkingAlerts}
                            disabled={alerts.length === 0 && !checkingAlerts}
                            style={styles.action}
                            onPress={handleCheckAllAlerts}
                          />
                          <PillButton
                            label={t('alerts.testPush')}
                            variant="soft"
                            haptic={false}
                            style={styles.action}
                            onPress={handleTestNotification}
                          />
                        </View>
                        {alertBanner ? (
                          <Text style={[styles.statusText, { color: colors.link }]} accessibilityLiveRegion="polite">
                            {t(alertBanner.key, alertBanner.values)}
                          </Text>
                        ) : null}
                      </View>

                      {alerts.length === 0 ? (
                        <View style={[surfaces.card, styles.card, styles.emptyCard]}>
                          <Ionicons name="pricetag-outline" size={29} color={colors.link} />
                          <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
                            {t('alerts.emptyTitle')}
                          </Text>
                          <Text style={[styles.body, styles.centerText, { color: colors.muted }]}>
                            {t('alerts.emptyDescription')}
                          </Text>
                        </View>
                      ) : (
                        <View style={styles.section}>
                          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.ink }]}>
                            {t('alerts.saved')}
                          </Text>
                          <View style={[surfaces.card, styles.listCard]}>
                            {alerts.map((rule) => (
                              <View key={rule.id} style={styles.alertRow}>
                                <LiquidRow
                                  accessibilityLabel={t('alerts.rescan', { symbol: rule.symbol })}
                                  onPress={() => runScan(rule.mint)}
                                  style={styles.alertDetail}
                                >
                                  <View style={styles.rowDetails}>
                                    <Text style={[styles.rowTitle, { color: colors.ink }]}>{rule.symbol}</Text>
                                    <Text style={[styles.body, { color: colors.muted }]}>
                                      {t(rule.direction === 'below' ? 'alerts.below' : 'alerts.above', {
                                        price: formatTokenPrice(rule.targetPriceUsd),
                                      })}
                                    </Text>
                                    <Text style={[styles.meta, { color: colors.muted }]}>
                                      {t('alerts.lastPrice', { price: formatTokenPrice(rule.lastCheckedPriceUsd) })} ·{' '}
                                      {t(rule.triggeredAt ? 'alerts.triggered' : 'alerts.armed')}
                                    </Text>
                                  </View>
                                  <Ionicons name="chevron-forward" size={15} color={colors.link} />
                                </LiquidRow>
                                <PillButton
                                  label={t('alerts.remove')}
                                  variant="danger"
                                  accessibilityLabel={t('alerts.removeToken', { symbol: rule.symbol })}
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
                          <View style={[styles.glyphTile, { backgroundColor: colors.blueTileBg }]}>
                            <Ionicons name="wallet-outline" size={23} color={colors.blue} />
                          </View>
                          <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
                            {t('wallet.adapter')}
                          </Text>
                        </View>
                        <Text style={[styles.body, { color: colors.muted }]}>{t('wallet.adapterDescription')}</Text>

                        <LiquidSegmentedControl
                          segments={networks.map((net) => ({
                            id: net.id,
                            label: networkLabel(net, t, true),
                            accessibilityLabel: networkLabel(net, t),
                          }))}
                          selectedIndex={Math.max(
                            0,
                            networks.findIndex((net) => net.id === selectedNetwork.id),
                          )}
                          onSelect={(index) => setSelectedNetwork(networks[index])}
                        />

                        {!walletAddress ? (
                          <PillButton
                            label={t(walletBusy ? 'wallet.connecting' : 'wallet.connectWallet')}
                            icon="wallet-outline"
                            busy={walletBusy}
                            onPress={handleMwaConnect}
                          />
                        ) : (
                          <>
                            <View style={[surfaces.inset, styles.balancePanel]}>
                              <Text style={[styles.meta, { color: colors.muted }]}>
                                {networkLabel(selectedNetwork, t)}
                              </Text>
                              <Text style={[styles.balance, { color: colors.ink }]}>
                                {walletBalanceSol !== null
                                  ? `${walletBalanceSol.toFixed(4)} SOL`
                                  : t('wallet.loadingBalance')}
                              </Text>
                              <Text
                                selectable
                                accessibilityLabel={t('wallet.address')}
                                style={[styles.address, { color: colors.muted }]}
                              >
                                {walletAddress}
                              </Text>
                              <CopyWalletAddress key={walletAddress} address={walletAddress} />
                            </View>
                            <View style={[styles.seekerPanel, { backgroundColor: colors.seekerPanelBg }]}>
                              <View style={[styles.glyphTile, { backgroundColor: colors.mintTileBg }]}>
                                <Ionicons
                                  name={seekerBadge?.hasSeekerGenesisToken ? 'shield-checkmark' : 'shield-outline'}
                                  size={23}
                                  color={colors.green}
                                />
                              </View>
                              <View style={styles.rowDetails}>
                                <Text style={[styles.rowTitle, { color: colors.ink }]}>
                                  {t(
                                    seekerBadge?.hasSeekerGenesisToken ? 'wallet.seekerVerified' : 'wallet.seekerCheck',
                                  )}
                                </Text>
                                <Text style={[styles.meta, { color: colors.muted }]}>
                                  {seekerBadge
                                    ? t('wallet.seekerDetails', {
                                        tier: t(
                                          seekerBadge.hasSeekerGenesisToken
                                            ? 'wallet.seekerTier'
                                            : 'wallet.standardTier',
                                        ),
                                        count: seekerBadge.token2022Count,
                                      })
                                    : t('wallet.seekerChecking')}
                                </Text>
                              </View>
                            </View>

                            <View style={styles.actionRow}>
                              <PillButton
                                label={t('wallet.sign')}
                                disabled={walletBusy}
                                style={styles.action}
                                onPress={handleMwaSignMessage}
                              />
                              <PillButton
                                label={t('wallet.sendMemo')}
                                variant="ink"
                                disabled={walletBusy}
                                style={styles.action}
                                onPress={handleMwaMemoPing}
                              />
                            </View>
                            <PillButton
                              label={t('wallet.disconnect')}
                              variant="danger"
                              disabled={walletBusy}
                              onPress={async () => {
                                await disconnect()
                                setWalletMsg({ key: 'wallet.disconnected' })
                              }}
                            />
                          </>
                        )}

                        {walletMsg ? (
                          <Text style={[styles.statusText, { color: colors.link }]} accessibilityLiveRegion="polite">
                            {t(walletMsg.key, walletMsg.values)}
                          </Text>
                        ) : null}
                        <AttributionPill />
                      </View>

                      <View style={[surfaces.card, styles.card]}>
                        <View style={styles.cardHeading}>
                          <View style={[styles.glyphTile, { backgroundColor: colors.blueTileBg }]}>
                            <Ionicons
                              name={isDark ? 'moon-outline' : 'sunny-outline'}
                              size={23}
                              color={isDark ? '#FCD34D' : colors.blue}
                            />
                          </View>
                          <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
                            {t('theme.title')}
                          </Text>
                        </View>
                        <LiquidSegmentedControl
                          segments={themeSegments}
                          selectedIndex={themeIndex}
                          onSelect={selectAppearance}
                        />
                      </View>

                      <View style={[surfaces.card, styles.card]}>
                        <View style={styles.cardHeading}>
                          <View style={[styles.glyphTile, { backgroundColor: colors.blueTileBg }]}>
                            <Ionicons name="globe-outline" size={23} color={colors.blue} />
                          </View>
                          <View style={styles.rowDetails}>
                            <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
                              {t('language.title')}
                            </Text>
                            <Text style={[styles.meta, { color: colors.muted }]}>{activeLanguage.nativeName}</Text>
                          </View>
                        </View>
                        <LiquidSegmentedControl
                          segments={languageSegments}
                          selectedIndex={languageIndex}
                          onSelect={selectLanguage}
                        />
                      </View>

                      <View style={[surfaces.card, styles.card]}>
                        <Text accessibilityRole="header" style={[styles.cardTitle, { color: colors.ink }]}>
                          {t('wallet.proxyTitle')}
                        </Text>
                        <Text style={[styles.body, { color: colors.muted }]}>{t('wallet.proxyDescription')}</Text>
                        <View style={styles.proxyRow}>
                          <TextInput
                            value={proxyUrlDraft}
                            onChangeText={setProxyUrlDraft}
                            accessibilityLabel={t('wallet.proxyUrl')}
                            placeholder={t('wallet.proxyUrl')}
                            placeholderTextColor={colors.muted}
                            selectionColor={colors.blue}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="url"
                            style={[surfaces.inset, styles.proxyInput, { color: colors.ink }]}
                          />
                          <PillButton
                            label={t('wallet.save')}
                            onPress={async () => {
                              Keyboard.dismiss()
                              await setActiveProxyUrl(proxyUrlDraft)
                              setProxySaved(true)
                              setTimeout(() => setProxySaved(false), 2000)
                            }}
                          />
                        </View>
                        {proxySaved ? (
                          <Text style={[styles.statusText, { color: colors.link }]} accessibilityLiveRegion="polite">
                            {t('wallet.proxySaved')}
                          </Text>
                        ) : null}
                      </View>
                    </>
                  )}
                </View>
              </View>
            </ScrollView>
          </TabPage>
        ))}
      </GlassBackdropSource>

      <AndroidGlassView
        {...screenGlass}
        cornerRadius={999}
        interactive
        onPress={handleBrandPress}
        accessible
        importantForAccessibility={scannerOpen ? 'no-hide-descendants' : 'auto'}
        accessibilityRole="button"
        accessibilityLabel={`${t('brand.home')} ${attributionLabel}`}
        accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={handleBrandPress}
        style={[styles.brandPill, { left, top, maxWidth: width - left - right - walletPillWidth - 8 }]}
      >
        <View style={[styles.brandMark, { backgroundColor: colors.brandMarkBg }]}>
          <Ionicons name="shield-checkmark" size={17} color={colors.white} />
        </View>
        <View style={styles.brandCopy}>
          <View style={styles.brandLine}>
            <Text style={[styles.brandTitle, { color: colors.ink }]} maxFontSizeMultiplier={1.2} numberOfLines={1}>
              ScanGuard
            </Text>
            <Text
              style={[styles.seekerTag, { color: colors.seekerTagText, backgroundColor: colors.seekerTagBg }]}
              maxFontSizeMultiplier={1.1}
            >
              SEEKER
            </Text>
          </View>
          <Text style={[styles.brandAttribution, { color: colors.muted }]} maxFontSizeMultiplier={1.2}>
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
        importantForAccessibility={scannerOpen ? 'no-hide-descendants' : 'auto'}
        accessibilityRole="button"
        accessibilityLabel={t(walletAddress ? 'wallet.open' : 'wallet.connectWithAdapter')}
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
        <Text style={[styles.walletPillText, { color: colors.ink }]} maxFontSizeMultiplier={1.15} numberOfLines={1}>
          {walletAddress ? `${walletAddress.slice(0, 4)}…${walletAddress.slice(-4)}` : t('wallet.connect')}
        </Text>
      </AndroidGlassView>

      <View
        pointerEvents="box-none"
        importantForAccessibility={scannerOpen ? 'no-hide-descendants' : 'auto'}
        style={[styles.dockAssembly, { left: dockLeft, right: dockRight, bottom: Math.max(insets.bottom, 10) + 10 }]}
      >
        <AndroidGlassTabs
          {...screenGlass}
          refraction={false}
          blurRadius={5.5}
          accentColor={colors.link}
          selectedIndex={tabIndex}
          onTabSelected={handleTabSelect}
          style={[styles.tabBar, { width: tabsWidth }]}
        >
          {tabs.map(({ id, label, icon, selectedIcon }, index) => {
            const selected = tabIndex === index
            const color = selected && Platform.OS !== 'android' ? colors.link : colors.ink
            const text = t(label)
            return (
              <View
                key={id}
                style={styles.tab}
                accessible
                accessibilityLabel={text}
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
                  {text}
                </Text>
              </View>
            )
          })}
        </AndroidGlassTabs>
        <AndroidGlassView
          {...screenGlass}
          refraction={false}
          blurRadius={4.5}
          cornerRadius={999}
          interactive
          accessible
          accessibilityRole="button"
          accessibilityLabel={t('scan.quickQr')}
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
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const reset = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(reset.current), [])

  return (
    <PillButton
      label={t(copied ? 'wallet.copied' : 'wallet.copyAddress')}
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
  const { t } = useI18n()
  const { colors } = useAppTheme()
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
    <View style={[styles.hero, { backgroundColor: colors.heroBg }]} onLayout={onLayout}>
      <LinearGradient
        colors={colors.heroGradient}
        locations={[0, 0.58, 1]}
        start={{ x: 0.08, y: 0 }}
        end={{ x: 0.96, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        colors={colors.heroOverlay}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.heroSpotlight}>
        <View style={styles.heroCopy}>
          <Text accessibilityRole="header" style={styles.heroTitle}>
            {t('scan.heroTitle')}
          </Text>
          <Text style={styles.heroBody}>{t('scan.heroDescription')}</Text>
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
        label={t('scan.tokenQr')}
        icon="scan-outline"
        variant="white"
        haptic={Haptics.ImpactFeedbackStyle.Medium}
        style={styles.heroButton}
        onPress={onOpenCamera}
      />

      <View style={styles.searchBar}>
        <Ionicons name="search-outline" size={19} color={colors.white} />
        <TextInput
          accessibilityLabel={t('scan.mintLabel')}
          value={mintInput}
          onChangeText={onChangeMint}
          placeholder={t('scan.mintPlaceholder')}
          placeholderTextColor="#EAF3FF"
          selectionColor="#BAFFF0"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={onScan}
          style={styles.searchInput}
        />
        <LiquidSurfaceButton accessibilityLabel={t('scan.submit')} onPress={onScan} style={styles.searchSubmit}>
          <Ionicons name="arrow-forward" size={19} color="#093B70" />
        </LiquidSurfaceButton>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { flex: 1 },
  ambientCanvas: {
    ...StyleSheet.absoluteFill,
  },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', gap: sectionGap },
  pageHeading: { gap: 6 },
  headingActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  languagePill: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  languagePillText: { fontSize: 11, fontWeight: '700' },
  themePill: {
    minWidth: 34,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  languageDisclosure: { overflow: 'hidden', borderRadius: 999 },
  languagePanel: { position: 'absolute', left: 0, right: 0, top: 0 },
  pageTitle: { fontSize: 32, fontWeight: '800', letterSpacing: -0.8 },
  body: { fontSize: 14, lineHeight: 21 },
  meta: { fontSize: 12, lineHeight: 17 },
  centerText: { textAlign: 'center' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 23, fontWeight: '800', letterSpacing: -0.55 },
  rowTitle: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCopy: { flexShrink: 1, gap: 1 },
  brandLine: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  brandTitle: { fontSize: 15, fontWeight: '800', letterSpacing: -0.35, flexShrink: 1 },
  seekerTag: {
    fontSize: 8,
    letterSpacing: 0.4,
    fontWeight: '800',
    borderRadius: 5,
    paddingVertical: 2,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
  brandAttribution: { fontSize: 10, fontWeight: '500' },
  walletPill: {
    position: 'absolute',
    minHeight: 50,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  walletPillText: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  dockAssembly: {
    position: 'absolute',
    direction: 'ltr',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: dockGap,
    overflow: 'visible',
  },
  tabBar: { height: dockSize, borderRadius: 999, overflow: 'visible' },
  scanOrb: { width: dockSize, height: dockSize, alignItems: 'center', justifyContent: 'center' },
  tab: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabLabel: { fontSize: 11, fontWeight: '700', includeFontPadding: false },

  hero: {
    borderRadius: 28,
    overflow: 'hidden',
    padding: 18,
    gap: 14,
  },
  heroSpotlight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroCopy: { flex: 1, gap: 7 },
  heroTitle: { color: '#FFFFFF', fontSize: 29, fontWeight: '800', letterSpacing: -0.85, lineHeight: 32 },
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
  searchInput: { flex: 1, minWidth: 0, color: '#FFFFFF', fontSize: 14, paddingVertical: 9 },
  searchSubmit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(234,249,255,0.88)',
  },

  feedbackCard: { flexDirection: 'row', gap: 10, alignItems: 'center', padding: 15 },
  feedbackText: { flex: 1, fontSize: 14, lineHeight: 20 },
  errorText: { flex: 1, fontSize: 14, lineHeight: 20 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  quickToken: { width: '48.5%', padding: 13, gap: 3 },
  quickTokenTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  ticker: { flexShrink: 1, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 8, marginBottom: 4 },
  tickerText: { fontWeight: '800', fontSize: 13, letterSpacing: -0.2 },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 58, paddingVertical: 10 },
  trendNumbers: { alignItems: 'flex-end', maxWidth: '37%', gap: 2 },
  trendPrice: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  change: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },

  card: { padding: 16, gap: 12 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 19, fontWeight: '800', letterSpacing: -0.35, flexShrink: 1 },
  glyphTile: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  actionRow: { flexDirection: 'row', gap: 8 },
  action: { flex: 1 },
  statusText: { fontSize: 13, lineHeight: 19 },
  emptyCard: { alignItems: 'center', paddingVertical: 25 },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 4 },
  alertDetail: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 10 },

  balancePanel: { borderRadius: 18, padding: 13, gap: 4 },
  balance: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  address: { fontSize: 12, fontFamily: 'monospace' },
  copyChip: { alignSelf: 'flex-start', marginTop: 4 },
  seekerPanel: {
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
    fontSize: 13,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
})
