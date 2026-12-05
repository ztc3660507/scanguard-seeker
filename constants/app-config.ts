import { SolanaCluster } from '@wallet-ui/react-native-web3js'

export class AppConfig {
  static name = 'ScanGuard'
  static uri = 'https://scanguard-seeker-api.netlify.app'
  /** Zero-key public backend proxy URL (COINGECKO_API_KEY is NEVER bundled in the APK) */
  static proxyBaseUrl =
    process.env.EXPO_PUBLIC_PROXY_URL?.trim() || 'https://scanguard-seeker-api.netlify.app'
  static networks: SolanaCluster[] = [
    {
      id: 'solana:devnet',
      label: 'Devnet (Fake Wallet)',
      url: 'https://api.devnet.solana.com',
    },
    {
      id: 'solana:mainnet',
      label: 'Mainnet (Seeker / Phantom)',
      url: 'https://api.mainnet-beta.solana.com',
    },
  ]
}
