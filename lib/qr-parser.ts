import type { Translate } from '@/lib/i18n'

const BASE58_MINT_RE = /[1-9A-HJ-NP-Za-km-z]{32,44}/g

/**
 * Extracts a valid Solana token mint address from:
 * - Raw Base58 address
 * - Solana Pay QR (`solana:<recipient>?spl-token=<mint>`)
 * - Jupiter / DexScreener / Birdeye / Solscan / Pump.fun URLs
 */
export function extractSolanaMint(rawInput: string): string | null {
  const text = (rawInput || '').trim()
  if (!text) return null

  // 1. Check Solana Pay ?spl-token=<mint> first
  const splTokenMatch = text.match(/spl-token=([1-9A-HJ-NP-Za-km-z]{32,44})/i)
  if (splTokenMatch?.[1]) return splTokenMatch[1]

  // 2. Check Jupiter /swap/USDC-<mint>
  const jupMatch = text.match(/swap\/[1-9A-HJ-NP-Za-km-z]{32,44}-([1-9A-HJ-NP-Za-km-z]{32,44})/i)
  if (jupMatch?.[1]) return jupMatch[1]

  // 3. Generic Base58 match (skip common URL words that aren't 32..44 chars)
  const matches = text.match(BASE58_MINT_RE)
  if (matches && matches.length > 0) {
    // Prefer last match for URLs like solscan.io/token/<mint> or pump.fun/coin/<mint>
    return matches[matches.length - 1]
  }
  return null
}

export function formatUsdCompact(n: number): string {
  if (!Number.isFinite(n)) return '$0'
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`
  return `$${n.toFixed(0)}`
}

export function formatTokenPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00'
  if (price >= 100) return `$${price.toFixed(2)}`
  if (price >= 1) return `$${price.toFixed(3)}`
  if (price >= 0.01) return `$${price.toFixed(4)}`
  if (price >= 0.0001) return `$${price.toFixed(6)}`
  return `$${price.toExponential(2)}`
}

export function formatPoolAge(hours: number | null, t: Translate): string {
  if (hours === null || !Number.isFinite(hours)) return t('result.ageUnknown')
  if (hours < 24) return t('result.ageHours', { count: hours.toFixed(1) })
  const days = hours / 24
  if (days < 60) return t('result.ageDays', { count: Math.round(days) })
  return t('result.ageMonths', { count: (days / 30).toFixed(1) })
}
