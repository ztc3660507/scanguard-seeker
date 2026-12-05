const SOLANA_RPCS = [
  process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SGT_MINT_AUTHORITY = "GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4";

async function rpcCall(method, params) {
  for (const rpc of SOLANA_RPCS) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const r = await fetch(rpc, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      clearTimeout(timer);
      if (!r.ok) continue;
      const j = await r.json();
      if (j.result !== undefined) return j.result;
    } catch {
      continue;
    }
  }
  return null;
}

export async function handler(event) {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: { "Access-Control-Allow-Origin": "*" }, body: "" };
  }

  const wallet = (event.queryStringParameters?.wallet || "").trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) {
    return {
      statusCode: 400,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: "Invalid Solana wallet address." }),
    };
  }

  const [balRes, t22Res] = await Promise.all([
    rpcCall("getBalance", [wallet, { commitment: "confirmed" }]),
    rpcCall("getTokenAccountsByOwner", [
      wallet,
      { programId: TOKEN_2022_PROGRAM },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]),
  ]);

  const solBalance = balRes?.value ? balRes.value / 1e9 : 0;
  const t22Accounts = t22Res?.value || [];
  let hasSeekerGenesisToken = false;
  let token2022Count = 0;

  for (const acc of t22Accounts) {
    const info = acc?.account?.data?.parsed?.info;
    const amt = Number(info?.tokenAmount?.uiAmount || 0);
    if (amt > 0) token2022Count++;
    const rawStr = JSON.stringify(acc);
    if (rawStr.includes(SGT_MINT_AUTHORITY) || rawStr.toLowerCase().includes("seeker")) {
      hasSeekerGenesisToken = true;
    }
  }

  return {
    statusCode: 200,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    body: JSON.stringify({
      wallet,
      solBalance,
      token2022Count,
      hasSeekerGenesisToken,
      tier: hasSeekerGenesisToken ? "Seeker Genesis Verified" : "Standard Mobile",
      checkedAt: new Date().toISOString(),
    }),
  };
}
