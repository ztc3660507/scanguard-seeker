# ScanGuard — Native Solana Mobile "Scan Before You Buy" Companion

> **Built for Long Tail: Seeker Mobile Apps with CoinGecko Data**  
> _Scaffolded from the official `npx solana-mobile@latest create` (`expo-web3js-minimal`) template with Mobile Wallet Adapter wired end-to-end. Live market & on-chain pool data powered by [CoinGecko API](https://www.coingecko.com/en/api) via a zero-key server-side proxy._

Point your phone camera at any Solana token QR code, DexScreener/Solscan link, or Solana Pay QR—and in 3 seconds **ScanGuard** delivers a plain-English **Safe / Caution / Danger** verdict with live liquidity depth, pool age, Top-10 whale concentration, 300-trade sell pressure, and raw 82-byte Solana Mainnet Mint & Freeze authority checks. Arm native Android push notifications for price alerts, check Seeker Genesis Token (SGT) ownership, and stamp a **0-SOL SPL Memo safety receipt** on-chain via **Solana Mobile Wallet Adapter (MWA)**.

---

## Real Android Device Screenshots (`v1.9.10`)

| Token Scanner Home (Light) | Live JUP Risk Verdict (86/100) | Live Camera AGSL Liquid-Glass HUD | Solana Wallet & Zero-Key Proxy (Dark) |
| :---: | :---: | :---: | :---: |
| ![Token Scanner Home](docs/screenshots/01-home-scanner-light.png) | ![JUP Risk Verdict](docs/screenshots/02-jup-risk-verdict.png) | ![Live Camera AGSL HUD](docs/screenshots/03-live-camera-agsl-hud.png) | ![Wallet & Zero-Key Proxy](docs/screenshots/04-wallet-dark-proxy.png) |

---

## Installable Release APK

- [Download signed Android APK (`v1.9.10`)](https://github.com/ztc3660507/scanguard-seeker/releases/download/v1.9.10/scanguard-seeker.apk) · [Latest Release](https://github.com/ztc3660507/scanguard-seeker/releases/latest)
- **Zero-Key Backend Proxy**: `https://scanguard-seeker-api.netlify.app` _(source in [`backend/`](backend/) — `COINGECKO_API_KEY` is never bundled inside the APK)_
- **Solana dApp Store Ready**: Publishing manifest pre-configured in [`dapp-store/config.yaml`](dapp-store/config.yaml).
- **Built Fresh for Hackathon**: Built from scratch from December 2026 onwards on the official `npx solana-mobile@latest create` (`expo-web3js-minimal`) template.

---

## Why This Only Makes Sense on a Phone

1. **Native Camera QR Scanner + Live AGSL Liquid-Glass HUD (`expo-camera`)**: Point your phone at a friend's screen, conference booth QR, DexScreener QR, or Solana Pay QR code—`extractSolanaMint()` automatically extracts the SPL/Token-2022 mint and fires haptic feedback (`expo-haptics`), rendered behind custom Android AGSL `RuntimeShader` optical refraction HUD controls.
2. **Native Android Push Notifications (`expo-notifications`)**: Arm `-5%` or custom price alerts on any of CoinGecko's 51M+ tokens and receive real Android OS notifications with sound and vibration—plus an instant **Send Test Push** button for judges.
3. **One-Tap Mobile Wallet Adapter (MWA) Receipts**: Connects natively to Phantom, Solflare, Seeker Seed Vault, or Solana Mobile's **Fake Wallet** on Android to verify **Seeker Genesis Token (SGT)** ownership, sign ownership proofs, and stamp a **0-SOL SPL Memo** safety check on Devnet or Mainnet.
4. **Native Android Craft**: Custom AGSL liquid-glass dock and local-backdrop draggable segmented controls, GPU `PixelCopy` circular Light/Dark theme reveal anchored to the tapped button, and live 5-language localization (`EN`, `中文`, `日本語`, `한국어`, `ES`) with verbatim `"Data by CoinGecko API"` attribution in every language.

---

## How CoinGecko API is Used

All CoinGecko Analyst requests run strictly server-side inside [`backend/netlify/functions/`](backend/netlify/functions/) with 60–90s TTL caching—**zero API keys are ever shipped in the APK or committed to git**:

| CoinGecko API Endpoint (Server-Side Proxy)                                                 | Role in ScanGuard                                                                                    |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools`                             | Live Solana DEX price, total liquidity reserves, 24h volume, top pool address, and pool creation age |
| `GET /onchain/networks/solana/tokens/{mint}/info`                                          | Token metadata, logo, and GeckoTerminal security score (`gt_score`)                                  |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders`                                   | Exact Top-10 whale holder concentration (%) for rug-risk scoring                                     |
| `GET /onchain/networks/solana/pools/{pool}/trades`                                         | Scans up to 300 live recent DEX swaps to measure real-time sell pressure (%)                         |
| `GET /onchain/networks/solana/trending_pools?include=base_token` & `/tokens/multi/{mints}` | Powers the live Trending Solana Pools feed and instant quick-scan presets                            |

**Data Attribution**: Explicit **"Data by CoinGecko API"** attribution appears in the native app header, every Safety Report card, Android push alert text, on-chain SPL Memo payload, and the backend status page.

---

## How Solana Mobile is Used

1. **Official Solana Mobile Template + Mobile Wallet Adapter (`@wallet-ui/react-native-web3js`)**: Built directly from `npx solana-mobile@latest create` (`expo-web3js-minimal`). Supports **Connect**, **Disconnect**, **Sign Message**, and **Sign & Send Versioned Transaction** with a built-in **Devnet (Fake Wallet) / Mainnet (Seeker / Phantom)** cluster switcher so judges can test immediately on any Android device or emulator.
2. **On-Chain 0-SOL SPL Memo Safety Receipts (`@solana/spl-memo`)**: Tapping **"Stamp Check On-Chain (MWA 0-SOL Memo)"** constructs a `VersionedTransaction` containing `ScanGuard|<SYM>|score=<N>|<LEVEL>|price=...|liq=...|mintRevoked=...|DataByCoinGeckoAPI`, signs and submits it through MWA, and links directly to Solana Explorer.
3. **Direct 82-Byte Solana Mainnet Mint Binary Verification & Seeker Genesis Token (SGT) Detection**: Decodes raw SPL & Token-2022 mint accounts on Solana Mainnet RPC (`getAccountInfo`) to prove Mint & Freeze authority revocation, and scans connected wallets (`getTokenAccountsByOwner` on Token-2022) for **Seeker Genesis Token (SGT)** ownership.

---

## Local Setup & Build Verification

```bash
# 1. Clone and install
git clone https://github.com/ztc3660507/scanguard-seeker.git
cd scanguard-seeker
npm install --legacy-peer-deps

# 2. Configure environment (copy .env.example -> .env; NEVER put COINGECKO_API_KEY in the mobile .env!)
cp .env.example .env
# EXPO_PUBLIC_PROXY_URL=https://scanguard-seeker-api.netlify.app

# 3. Typecheck
npx tsc --noEmit

# 4. Run on connected Android device or emulator (requires Android SDK + Fake Wallet or Phantom)
npx expo prebuild --platform android
npx expo run:android
```

The install runs the native glass patch automatically. Rebuild the Android app after installing; Expo Go and a JavaScript reload do not pick up Kotlin changes.

### Deploying Your Own Zero-Key Proxy (`backend/`)

Deploy `backend/` on Netlify (`Base directory: backend`, `Publish directory: public`, `Functions directory: netlify/functions`) and add `COINGECKO_API_KEY` solely in **Netlify Environment Variables** (see `backend/.env.example`).

---

## License

MIT © 2026 ScanGuard Contributors. Market & on-chain data by [CoinGecko API](https://www.coingecko.com/en/api).
