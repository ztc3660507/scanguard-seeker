const PRO_BASE = "https://pro-api.coingecko.com/api/v3";
const DEMO_BASE = "https://api.coingecko.com/api/v3";

let cached = null;
const TTL_MS = 90_000;

const FEATURED_SOLANA_TOKENS = [
  { symbol: "JUP", name: "Jupiter", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", tag: "Blue Chip" },
  { symbol: "BONK", name: "Bonk", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", tag: "Meme" },
  { symbol: "NVDAx", name: "Nvidia xStock", mint: "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh", tag: "Tokenized Stock" },
  { symbol: "USDY", name: "Ondo US Yield", mint: "A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6", tag: "US Treasury" },
  { symbol: "WIF", name: "dogwifhat", mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", tag: "Meme" },
  { symbol: "SOL", name: "Wrapped SOL", mint: "So11111111111111111111111111111111111111112", tag: "Native" },
];

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: { "Access-Control-Allow-Origin": "*" }, body: "" };
  }

  if (cached && Date.now() - cached.at < TTL_MS) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify(cached.payload),
    };
  }

  const key = (process.env.COINGECKO_API_KEY || "").trim();
  const base = key ? PRO_BASE : DEMO_BASE;
  const headers = {
    Accept: "application/json",
    "User-Agent": "ScanGuardProxy/1.0",
    ...(key ? { "x-cg-pro-api-key": key } : {}),
  };

  try {
    const mintsCsv = FEATURED_SOLANA_TOKENS.map((t) => t.mint).join(",");
    const [trendRes, multiRes] = await Promise.all([
      fetch(`${base}/onchain/networks/solana/trending_pools?include=base_token`, { headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`${base}/onchain/networks/solana/tokens/multi/${mintsCsv}`, { headers })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]);

    const priceMap = new Map();
    for (const row of multiRes?.data || []) {
      const a = row.attributes || {};
      if (a.address) {
        priceMap.set(a.address, {
          priceUsd: Number(a.price_usd || 0),
          reserveUsd: Number(a.total_reserve_in_usd || 0),
          vol24hUsd: Number(a.volume_usd?.h24 || 0),
        });
      }
    }

    const featured = FEATURED_SOLANA_TOKENS.map((t) => {
      const m = priceMap.get(t.mint);
      return {
        ...t,
        priceUsd: m?.priceUsd || 0,
        reserveUsd: m?.reserveUsd || 0,
        vol24hUsd: m?.vol24hUsd || 0,
      };
    });

    const incMap = new Map((trendRes?.included || []).map((x) => [x.id, x.attributes || {}]));
    const trending = [];
    const seen = new Set();
    for (const p of (trendRes?.data || []).slice(0, 12)) {
      const a = p.attributes || {};
      const btId = p.relationships?.base_token?.data?.id;
      const bt = incMap.get(btId) || {};
      const mint = bt.address;
      if (!mint || seen.has(mint)) continue;
      seen.add(mint);
      trending.push({
        symbol: bt.symbol || a.name?.split(" ")[0] || "TOKEN",
        name: bt.name || a.name || "Trending Pool",
        mint,
        priceUsd: Number(a.base_token_price_usd || 0),
        change24h: Number(a.price_change_percentage?.h24 || 0),
        liquidityUsd: Number(a.reserve_in_usd || 0),
        vol24hUsd: Number(a.volume_usd?.h24 || 0),
      });
      if (trending.length >= 6) break;
    }

    const payload = {
      featured,
      trending,
      attribution: "Data by CoinGecko API",
      fetchedAt: new Date().toISOString(),
    };
    cached = { at: Date.now(), payload };

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify(payload),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: err instanceof Error ? err.message : "Trending fetch failed" }),
    };
  }
}
