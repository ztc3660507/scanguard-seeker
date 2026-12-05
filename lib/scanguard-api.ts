import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppConfig } from '@/constants/app-config'

const PROXY_STORAGE_KEY = 'scanguard_proxy_url_v1'

export interface TokenScanResult {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  priceUsd: number
  priceChange24h: number
  liquidityUsd: number
  totalReserveUsd: number
  vol24hUsd: number
  topPoolName: string
  topPoolAddress: string | null
  poolAgeHours: number | null
  top10Pct: number | null
  sellPressurePct: number | null
  recentTradesCount: number
  gtScore: number | null
  mintInfo: {
    verified: boolean
    slot: number
    program: string
    decimals: number
    supply: number
    mintAuthorityRevoked: boolean | null
    freezeAuthorityRevoked: boolean | null
  }
  verdict: {
    score: number
    level: 'SAFE' | 'CAUTION' | 'DANGER'
    headline: string
    reasons: string[]
  }
  attribution: string
  latencyMs: number
  fetchedAt: string
}

export class TokenScanError extends Error {
  constructor(
    readonly status: number,
    message = `Scan failed (HTTP ${status})`,
  ) {
    super(message)
    this.name = 'TokenScanError'
  }
}

export interface TrendingPayload {
  featured: {
    symbol: string
    name: string
    mint: string
    tag: string
    priceUsd: number
    reserveUsd: number
    vol24hUsd: number
  }[]
  trending: {
    symbol: string
    name: string
    mint: string
    priceUsd: number
    change24h: number
    liquidityUsd: number
    vol24hUsd: number
  }[]
  attribution: string
  fetchedAt: string
}

export interface SeekerBadgeResult {
  wallet: string
  solBalance: number
  token2022Count: number
  hasSeekerGenesisToken: boolean
  tier: string
  checkedAt: string
}

export async function getActiveProxyUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(PROXY_STORAGE_KEY)
    if (saved && saved.startsWith('http')) return saved.replace(/\/$/, '')
  } catch {
    // fallback to default
  }
  return AppConfig.proxyBaseUrl.replace(/\/$/, '')
}

export async function setActiveProxyUrl(url: string): Promise<void> {
  const clean = url.trim().replace(/\/$/, '')
  if (!clean) {
    await AsyncStorage.removeItem(PROXY_STORAGE_KEY)
    return
  }
  await AsyncStorage.setItem(PROXY_STORAGE_KEY, clean)
}

export async function fetchTokenScan(mint: string): Promise<TokenScanResult> {
  const base = await getActiveProxyUrl()
  const res = await fetch(`${base}/api/scan?mint=${encodeURIComponent(mint)}`)
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new TokenScanError(res.status, typeof data?.error === 'string' ? data.error : undefined)
  }
  return (await res.json()) as TokenScanResult
}

export async function fetchTrendingTokens(): Promise<TrendingPayload> {
  const base = await getActiveProxyUrl()
  const res = await fetch(`${base}/api/trending`)
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error || `Failed to load trending tokens (HTTP ${res.status})`)
  }
  return data as TrendingPayload
}

export async function fetchSeekerBadge(wallet: string): Promise<SeekerBadgeResult> {
  const base = await getActiveProxyUrl()
  const res = await fetch(`${base}/api/seeker-badge?wallet=${encodeURIComponent(wallet)}`)
  const data = await res.json()
  if (!res.ok) {
    throw new Error(data?.error || `Seeker badge check failed (HTTP ${res.status})`)
  }
  return data as SeekerBadgeResult
}
