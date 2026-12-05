const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const DEMO_BASE = "https://api.coingecko.com/api/v3";
const SOLANA_RPCS = [
  process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const cache = new Map();
const TTL_MS = 60_000;

function cgHeaders() {
  const key = (process.env.COINGECKO_API_KEY || "").trim();
  if (!key) return { base: DEMO_BASE, headers: { Accept: "application/json", "User-Agent": "ScanGuardProxy/1.0" }, hasKey: false };
  return {
    base: PRO_BASE,
    headers: { Accept: "application/json", "User-Agent": "ScanGuardProxy/1.0", "x-cg-pro-api-key": key },
    hasKey: true,
  };
}

async function fetchJson(url, headers = {}, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function decodeOnchainMint(mint) {
  for (const rpc of SOLANA_RPCS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(rpc, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "getAccountInfo",
          params: [mint, { encoding: "base64", commitment: "confirmed" }],
        }),
      });
      clearTimeout(timer);
      const j = await r.json();
      const val = j?.result?.value;
      if (!val || !Array.isArray(val.data)) continue;
      const buf = Buffer.from(val.data[0], "base64");
      if (buf.length < 82) continue;
      const mintAuthOpt = buf.readUInt32LE(0);
      const supplyLow = BigInt(buf.readUInt32LE(36));
      const supplyHigh = BigInt(buf.readUInt32LE(40));
      const rawSupply = supplyLow + (supplyHigh << 32n);
      const decimals = buf.readUInt8(44);
      const freezeAuthOpt = buf.readUInt32LE(46);
      const owner = val.owner;
      return {
        verified: true,
        slot: j?.result?.context?.slot || 0,
        program: owner === TOKEN_2022_PROGRAM ? "Token-2022" : owner === TOKEN_PROGRAM ? "SPL Token" : owner,
        decimals,
        supply: Number(rawSupply) / 10 ** Math.min(decimals, 12),
        mintAuthorityRevoked: mintAuthOpt === 0,
        freezeAuthorityRevoked: freezeAuthOpt === 0,
      };
    } catch {
      continue;
    }
  }
  return {
    verified: false,
    slot: 0,
    program: "SPL Token",
    decimals: 6,
    supply: 0,
    mintAuthorityRevoked: null,
    freezeAuthorityRevoked: null,
  };
}

function buildSafetyVerdict({ symbol, liquidityUsd, vol24hUsd, top10Pct, sellPressurePct, poolAgeHours, mintInfo, gtScore }) {
  let score = 88;
  const reasons = [];

  if (liquidityUsd < 25_000) {
    score -= 38;
    reasons.push(`Very shallow pool ($${Math.round(liquidityUsd).toLocaleString("en-US")}) — high slippage or exit risk.`);
  } else if (liquidityUsd < 150_000) {
    score -= 18;
    reasons.push(`Small liquidity ($${Math.round(liquidityUsd).toLocaleString("en-US")}) — keep orders under $1,000.`);
  } else if (liquidityUsd >= 1_000_000) {
    score += 6;
    reasons.push(`Deep Solana liquidity ($${(liquidityUsd / 1e6).toFixed(2)}M) supports smooth swaps.`);
  } else {
    reasons.push(`Moderate liquidity ($${Math.round(liquidityUsd / 1000)}K) on top Solana DEX pool.`);
  }

  if (typeof top10Pct === "number") {
    if (top10Pct >= 75) {
      score -= 28;
      reasons.push(`Extreme whale concentration: Top 10 wallets hold ${top10Pct.toFixed(1)}% of supply.`);
    } else if (top10Pct >= 45) {
      score -= 12;
      reasons.push(`Elevated Top-10 holder share (${top10Pct.toFixed(1)}%).`);
    } else {
      score += 4;
      reasons.push(`Healthy distribution: Top 10 holders own ${top10Pct.toFixed(1)}%.`);
    }
  }

  if (mintInfo.verified) {
    if (mintInfo.mintAuthorityRevoked === false) {
      score -= 16;
      reasons.push("Mint authority is ACTIVE on Solana (issuer can mint more supply).");
    } else if (mintInfo.mintAuthorityRevoked === true) {
      reasons.push("Mint authority revoked on Solana Mainnet (fixed supply).");
    }
    if (mintInfo.freezeAuthorityRevoked === false) {
      score -= 14;
      reasons.push("Freeze authority is ACTIVE (accounts can be frozen by issuer).");
    }
  }

  if (typeof sellPressurePct === "number") {
    if (sellPressurePct >= 68) {
      score -= 14;
      reasons.push(`Heavy recent selling: ${sellPressurePct.toFixed(0)}% of recent trades are sells.`);
    } else if (sellPressurePct <= 35) {
      reasons.push(`Net buyer demand: ${(100 - sellPressurePct).toFixed(0)}% of recent trades are buys.`);
    }
  }

  if (typeof poolAgeHours === "number" && poolAgeHours < 24) {
    score -= 16;
    reasons.push(`Brand-new pool (${poolAgeHours.toFixed(1)}h old) — highest rug & decay window.`);
  }

  if (vol24hUsd < 5_000) {
    score -= 12;
    reasons.push("Low 24h trading activity (< $5K).");
  }

  if (typeof gtScore === "number" && gtScore >= 75) {
    score += 4;
  }

  score = Math.max(5, Math.min(99, Math.round(score)));
  const level = score >= 75 ? "SAFE" : score >= 48 ? "CAUTION" : "DANGER";
  const headline =
    level === "SAFE"
      ? `${symbol} looks healthy to trade`
      : level === "CAUTION"
        ? `Use caution before buying ${symbol}`
        : `High risk detected on ${symbol}`;

  return { score, level, headline, reasons };
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: { "Access-Control-Allow-Origin": "*" }, body: "" };
  }

  const mint = (event.queryStringParameters?.mint || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: "Invalid Solana token mint address." }),
    };
  }

  const cached = cache.get(mint);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify(cached.payload),
    };
  }

  const cg = cgHeaders();
  const startedAt = Date.now();

  try {
    const [tokenRes, infoRes, holdersRes, mintInfo] = await Promise.all([
      fetchJson(`${cg.base}/onchain/networks/solana/tokens/${mint}?include=top_pools`, cg.headers).catch(() => null),
      fetchJson(`${cg.base}/onchain/networks/solana/tokens/${mint}/info`, cg.headers).catch(() => null),
      cg.hasKey
        ? fetchJson(`${cg.base}/onchain/networks/solana/tokens/${mint}/top_holders`, cg.headers).catch(() => null)
        : Promise.resolve(null),
      decodeOnchainMint(mint),
    ]);

    if (!tokenRes?.data?.attributes) {
      return {
        statusCode: 404,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ error: "Token not found in CoinGecko Solana on-chain index." }),
      };
    }

    const attr = tokenRes.data.attributes;
    const infoAttr = infoRes?.data?.attributes || {};
    const pools = (tokenRes.included || []).filter((x) => x.type === "pool");
    pools.sort((a, b) => Number(b.attributes?.reserve_in_usd || 0) - Number(a.attributes?.reserve_in_usd || 0));
    const topPool = pools[0]?.attributes || null;
    const topPoolAddr = topPool?.address || null;

    let sellPressurePct = null;
    let recentTradesCount = 0;
    if (topPoolAddr) {
      const tradesRes = await fetchJson(
        `${cg.base}/onchain/networks/solana/pools/${topPoolAddr}/trades?trade_volume_in_usd_greater_than=10`,
        cg.headers
      ).catch(() => null);
      const tList = tradesRes?.data || [];
      recentTradesCount = tList.length;
      if (tList.length >= 3) {
        const sells = tList.filter((t) => t.attributes?.kind === "sell").length;
        sellPressurePct = (sells / tList.length) * 100;
      }
    }

    let top10Pct = null;
    const hRows = holdersRes?.data?.attributes?.holders || [];
    if (hRows.length > 0) {
      top10Pct = hRows.slice(0, 10).reduce((acc, row) => acc + Number(row.percentage || 0), 0);
    }

    const poolCreated = topPool?.pool_created_at ? Date.parse(topPool.pool_created_at) : null;
    const poolAgeHours = poolCreated ? Math.max(0.1, (Date.now() - poolCreated) / 3600_000) : null;

    const liquidityUsd = Number(topPool?.reserve_in_usd || attr.total_reserve_in_usd || 0);
    const totalReserveUsd = Number(attr.total_reserve_in_usd || liquidityUsd);
    const vol24hUsd = Number(attr.volume_usd?.h24 || topPool?.volume_usd?.h24 || 0);
    const priceUsd = Number(attr.price_usd || topPool?.base_token_price_usd || 0);
    const priceChange24h = Number(topPool?.price_change_percentage?.h24 || 0);
    const gtScore = typeof infoAttr.gt_score === "number" ? infoAttr.gt_score : null;

    const verdict = buildSafetyVerdict({
      symbol: attr.symbol || "TOKEN",
      liquidityUsd,
      vol24hUsd,
      top10Pct,
      sellPressurePct,
      poolAgeHours,
      mintInfo,
      gtScore,
    });

    const payload = {
      mint,
      symbol: attr.symbol || infoAttr.symbol || "TOKEN",
      name: attr.name || infoAttr.name || "Solana Token",
      imageUrl: infoAttr.image_url || attr.image_url || null,
      priceUsd,
      priceChange24h,
      liquidityUsd,
      totalReserveUsd,
      vol24hUsd,
      topPoolName: topPool?.name || "Solana DEX Pool",
      topPoolAddress: topPoolAddr,
      poolAgeHours,
      top10Pct,
      sellPressurePct,
      recentTradesCount,
      gtScore,
      mintInfo,
      verdict,
      attribution: "Data by CoinGecko API",
      latencyMs: Date.now() - startedAt,
      fetchedAt: new Date().toISOString(),
    };

    cache.set(mint, { at: Date.now(), payload });
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify(payload),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: err instanceof Error ? err.message : "Scan failed" }),
    };
  }
}
