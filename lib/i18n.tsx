import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

export const languages = [
  { id: 'en', label: 'EN', nativeName: 'English' },
  { id: 'zh', label: '中文', nativeName: '简体中文' },
  { id: 'ja', label: '日本語', nativeName: '日本語' },
  { id: 'ko', label: '한국어', nativeName: '한국어' },
  { id: 'es', label: 'ES', nativeName: 'Español' },
] as const

type Locale = (typeof languages)[number]['id']
const localeStorageKey = '@scanguard_locale_v1'

const messages = {
  'language.title': { en: 'Language', zh: '语言', ja: '言語', ko: '언어', es: 'Idioma' },
  'language.current': {
    en: 'Language: {language}',
    zh: '语言：{language}',
    ja: '言語：{language}',
    ko: '언어: {language}',
    es: 'Idioma: {language}',
  },
  'theme.title': { en: 'Appearance', zh: '外观模式', ja: '外観モード', ko: '화면 모드', es: 'Apariencia' },
  'theme.description': {
    en: 'Follow Android system theme or switch with circular ripple.',
    zh: '支持跟随系统深浅色，点击或滑动切换带圆形波纹动效。',
    ja: 'システム設定に連動するか、波紋アニメーションで切り替えられます。',
    ko: '시스템 테마를 따르거나 원형 리플로 전환할 수 있습니다.',
    es: 'Sigue el tema del sistema o cambia con transición circular.',
  },
  'theme.system': { en: 'System', zh: '跟随系统', ja: 'システム', ko: '시스템', es: 'Sistema' },
  'theme.light': { en: 'Light', zh: '浅色', ja: 'ライト', ko: '라이트', es: 'Claro' },
  'theme.dark': { en: 'Dark', zh: '深色', ja: 'ダーク', ko: '다크', es: 'Oscuro' },
  'theme.toggleDark': {
    en: 'Switch to dark mode',
    zh: '切换到深色模式',
    ja: 'ダークモードに切り替え',
    ko: '다크 모드로 전환',
    es: 'Cambiar a modo oscuro',
  },
  'theme.toggleLight': {
    en: 'Switch to light mode',
    zh: '切换到浅色模式',
    ja: 'ライトモードに切り替え',
    ko: '라이트 모드로 전환',
    es: 'Cambiar a modo claro',
  },
  'scan.tab': { en: 'Scan', zh: '扫描', ja: 'スキャン', ko: '스캔', es: 'Escanear' },
  'scan.title': {
    en: 'Token scanner',
    zh: '代币扫描',
    ja: 'トークンスキャン',
    ko: '토큰 스캔',
    es: 'Escáner de tokens',
  },
  'scan.description': {
    en: 'Check a Solana token before you swap.',
    zh: '兑换前，先检查 Solana 代币。',
    ja: 'スワップ前に Solana トークンをチェック。',
    ko: '스왑하기 전에 Solana 토큰을 확인하세요.',
    es: 'Revisa un token de Solana antes de intercambiarlo.',
  },
  'scan.heroTitle': {
    en: 'Scan before you swap',
    zh: '先扫描，再兑换',
    ja: 'スワップ前にスキャン',
    ko: '스왑 전에 스캔하세요',
    es: 'Escanea antes de intercambiar',
  },
  'scan.heroDescription': {
    en: 'See pool depth, holder concentration and mint permissions.',
    zh: '查看流动性深度、持仓集中度和铸造权限。',
    ja: 'プールの流動性、保有の集中度、発行権限を確認できます。',
    ko: '풀 유동성, 보유 집중도, 발행 권한을 확인하세요.',
    es: 'Consulta la liquidez, la concentración de titulares y los permisos de acuñación.',
  },
  'scan.tokenQr': {
    en: 'Scan Token QR',
    zh: '扫描代币二维码',
    ja: 'トークンの QR を読み取る',
    ko: '토큰 QR 스캔',
    es: 'Escanear QR del token',
  },
  'scan.mintLabel': {
    en: 'Solana mint or Solscan URL',
    zh: 'Solana 代币铸币地址或 Solscan 链接',
    ja: 'Solana のミントアドレスまたは Solscan の URL',
    ko: 'Solana 민트 주소 또는 Solscan 링크',
    es: 'Dirección de acuñación de Solana o enlace de Solscan',
  },
  'scan.mintPlaceholder': {
    en: 'Paste mint or Solscan URL',
    zh: '粘贴铸币地址或 Solscan 链接',
    ja: 'ミントアドレスか Solscan URL',
    ko: '민트 주소 또는 Solscan 링크 붙여넣기',
    es: 'Pega la dirección o el enlace de Solscan',
  },
  'scan.submit': {
    en: 'Scan entered token',
    zh: '扫描输入的代币',
    ja: '入力したトークンをスキャン',
    ko: '입력한 토큰 스캔',
    es: 'Escanear el token ingresado',
  },
  'scan.quickQr': {
    en: 'Quick scan QR code',
    zh: '快速扫描二维码',
    ja: 'QR コードをすぐにスキャン',
    ko: 'QR 코드 빠른 스캔',
    es: 'Escaneo rápido de QR',
  },
  'scan.invalidMint': {
    en: 'Paste a valid Solana mint address, a Solscan link, or scan a QR code.',
    zh: '请粘贴有效的 Solana 铸币地址或 Solscan 链接，也可以扫描二维码。',
    ja: '有効な Solana のミントアドレスか Solscan の URL を貼り付けるか、QR コードを読み取ってください。',
    ko: '유효한 Solana 민트 주소나 Solscan 링크를 붙여넣거나 QR 코드를 스캔하세요.',
    es: 'Pega una dirección de acuñación válida de Solana o un enlace de Solscan, o escanea un QR.',
  },
  'scan.tokenNotFound': {
    en: 'CoinGecko could not find this token on Solana.',
    zh: 'CoinGecko 未在 Solana 上找到该代币。',
    ja: 'CoinGecko でこの Solana トークンが見つかりませんでした。',
    ko: 'CoinGecko에서 이 Solana 토큰을 찾을 수 없습니다.',
    es: 'CoinGecko no encontró este token en Solana.',
  },
  'scan.failed': {
    en: 'Unable to scan the token right now. Try again.',
    zh: '暂时无法扫描该代币，请重试。',
    ja: 'トークンをスキャンできませんでした。もう一度お試しください。',
    ko: '지금은 토큰을 스캔할 수 없습니다. 다시 시도하세요.',
    es: 'No se pudo escanear el token. Vuelve a intentarlo.',
  },
  'scan.httpFailed': {
    en: 'Scan failed (HTTP {status}). Try again.',
    zh: '扫描失败（HTTP {status}），请重试。',
    ja: 'スキャンできませんでした（HTTP {status}）。もう一度お試しください。',
    ko: '스캔에 실패했습니다(HTTP {status}). 다시 시도하세요.',
    es: 'Falló el escaneo (HTTP {status}). Vuelve a intentarlo.',
  },
  'scan.loading': {
    en: 'Checking CoinGecko pools, holders and trades, plus Solana Mainnet RPC.',
    zh: '正在通过 CoinGecko 和 Solana 主网 RPC 查询流动性池、持仓和交易。',
    ja: 'CoinGecko と Solana メインネット RPC でプール、保有者、取引を確認中です。',
    ko: 'CoinGecko와 Solana 메인넷 RPC에서 풀, 보유자, 거래를 확인하는 중입니다.',
    es: 'Consultando pools, titulares y operaciones con CoinGecko y el RPC de la red principal de Solana.',
  },
  'scan.quickChecks': {
    en: 'Quick checks',
    zh: '快速检查',
    ja: 'クイックチェック',
    ko: '빠른 확인',
    es: 'Revisión rápida',
  },
  'scan.quickToken': {
    en: 'Scan {symbol}, {name}, {tag}',
    zh: '扫描 {symbol}，{name}，{tag}',
    ja: '{symbol}、{name}、{tag} をスキャン',
    ko: '{symbol}, {name}, {tag} 스캔',
    es: 'Escanear {symbol}, {name}, {tag}',
  },
  'scan.blueChip': { en: 'Blue Chip', zh: '蓝筹', ja: 'ブルーチップ', ko: '블루칩', es: 'Consolidado' },
  'scan.meme': { en: 'Meme', zh: '迷因币', ja: 'ミーム', ko: '밈', es: 'Meme' },
  'scan.rwaStock': {
    en: 'RWA Stock',
    zh: '代币化股票',
    ja: 'トークン化株式',
    ko: '토큰화 주식',
    es: 'Acción tokenizada',
  },
  'scan.tokenizedStock': {
    en: 'Tokenized Stock',
    zh: '代币化股票',
    ja: 'トークン化株式',
    ko: '토큰화 주식',
    es: 'Acción tokenizada',
  },
  'scan.treasury': { en: 'Treasury', zh: '国债', ja: '国債', ko: '국채', es: 'Bonos del Tesoro' },
  'scan.usTreasury': {
    en: 'US Treasury',
    zh: '美国国债',
    ja: '米国債',
    ko: '미국 국채',
    es: 'Bonos del Tesoro de EE. UU.',
  },
  'scan.native': { en: 'Native', zh: '原生代币', ja: 'ネイティブ', ko: '네이티브 토큰', es: 'Token nativo' },
  'scan.trending': {
    en: 'Trending on Solana',
    zh: 'Solana 热门代币',
    ja: 'Solana の注目トークン',
    ko: 'Solana 인기 토큰',
    es: 'En tendencia en Solana',
  },
  'scan.trendingToken': {
    en: 'Scan {symbol}, {price}',
    zh: '扫描 {symbol}，价格 {price}',
    ja: '{symbol}、価格 {price} をスキャン',
    ko: '{symbol} 스캔, 가격 {price}',
    es: 'Escanear {symbol}, precio {price}',
  },
  'scan.poolActivity': {
    en: 'Pool {liquidity} · Vol {volume}',
    zh: '池深 {liquidity} · 交易量 {volume}',
    ja: '流動性 {liquidity} · 出来高 {volume}',
    ko: '유동성 {liquidity} · 거래량 {volume}',
    es: 'Liquidez {liquidity} · Vol. {volume}',
  },
  'brand.home': {
    en: 'ScanGuard home, Seeker.',
    zh: 'ScanGuard 首页，Seeker。',
    ja: 'ScanGuard ホーム、Seeker。',
    ko: 'ScanGuard 홈, Seeker.',
    es: 'Inicio de ScanGuard, Seeker.',
  },
  'alerts.tab': { en: 'Alerts', zh: '告警', ja: 'アラート', ko: '알림', es: 'Alertas' },
  'alerts.title': { en: 'Price alerts', zh: '价格告警', ja: '価格アラート', ko: '가격 알림', es: 'Alertas de precio' },
  'alerts.description': {
    en: 'Check your targets and get notified when a token reaches one.',
    zh: '查看目标价，代币达到目标时接收通知。',
    ja: '目標価格を確認し、トークンが到達したら通知を受け取れます。',
    ko: '목표가를 확인하고 토큰이 도달하면 알림을 받으세요.',
    es: 'Revisa tus precios objetivo y recibe un aviso cuando un token llegue a ellos.',
  },
  'alerts.controls': {
    en: 'Alert controls',
    zh: '告警管理',
    ja: 'アラート管理',
    ko: '알림 관리',
    es: 'Controles de alertas',
  },
  'alerts.checkNow': {
    en: 'Check alerts now',
    zh: '立即检查告警',
    ja: '今すぐ確認',
    ko: '지금 알림 확인',
    es: 'Revisar alertas ahora',
  },
  'alerts.checking': { en: 'Checking…', zh: '检查中…', ja: '確認中…', ko: '확인 중…', es: 'Revisando…' },
  'alerts.testPush': {
    en: 'Send test push',
    zh: '发送测试通知',
    ja: 'テスト通知を送信',
    ko: '테스트 알림 보내기',
    es: 'Enviar aviso de prueba',
  },
  'alerts.emptyTitle': {
    en: 'No saved alerts',
    zh: '还没有告警',
    ja: '保存済みアラートはありません',
    ko: '저장된 알림 없음',
    es: 'No hay alertas guardadas',
  },
  'alerts.emptyDescription': {
    en: 'Scan a token and set a −5% alert to save your first target.',
    zh: '扫描一个代币，再设置跌幅 5% 的告警，即可保存第一个目标价。',
    ja: 'トークンをスキャンし、−5% アラートを設定して最初の目標を保存しましょう。',
    ko: '토큰을 스캔하고 5% 하락 알림을 설정해 첫 목표가를 저장하세요.',
    es: 'Escanea un token y configura una alerta de caída del 5 % para guardar tu primer objetivo.',
  },
  'alerts.saved': {
    en: 'Saved alerts',
    zh: '已保存的告警',
    ja: '保存済みアラート',
    ko: '저장된 알림',
    es: 'Alertas guardadas',
  },
  'alerts.below': {
    en: 'Drops below {price}',
    zh: '跌破 {price}',
    ja: '{price} 以下',
    ko: '{price} 이하',
    es: 'Baja de {price}',
  },
  'alerts.above': {
    en: 'Rises above {price}',
    zh: '涨破 {price}',
    ja: '{price} 以上',
    ko: '{price} 이상',
    es: 'Sube de {price}',
  },
  'alerts.lastPrice': {
    en: 'Last price {price}',
    zh: '上次价格 {price}',
    ja: '前回の価格 {price}',
    ko: '마지막 가격 {price}',
    es: 'Último precio {price}',
  },
  'alerts.armed': { en: 'Armed', zh: '监测中', ja: '監視中', ko: '감시 중', es: 'Activa' },
  'alerts.triggered': { en: 'Triggered', zh: '已触发', ja: '通知済み', ko: '발동됨', es: 'Activada' },
  'alerts.remove': { en: 'Remove', zh: '移除', ja: '削除', ko: '삭제', es: 'Eliminar' },
  'alerts.removeToken': {
    en: 'Remove {symbol} alert',
    zh: '移除 {symbol} 的告警',
    ja: '{symbol} のアラートを削除',
    ko: '{symbol} 알림 삭제',
    es: 'Eliminar alerta de {symbol}',
  },
  'alerts.rescan': {
    en: 'Scan {symbol} again',
    zh: '重新扫描 {symbol}',
    ja: '{symbol} を再スキャン',
    ko: '{symbol} 다시 스캔',
    es: 'Volver a escanear {symbol}',
  },
  'alerts.channel': {
    en: 'ScanGuard Price & Safety Alerts',
    zh: 'ScanGuard 价格与安全告警',
    ja: 'ScanGuard 価格・安全性アラート',
    ko: 'ScanGuard 가격 및 안전 알림',
    es: 'Alertas de precio y seguridad de ScanGuard',
  },
  'alerts.armedTitle': {
    en: 'ScanGuard alert set: {symbol}',
    zh: 'ScanGuard 告警已设置：{symbol}',
    ja: 'ScanGuard アラート設定：{symbol}',
    ko: 'ScanGuard 알림 설정: {symbol}',
    es: 'Alerta de ScanGuard configurada: {symbol}',
  },
  'alerts.armedBody': {
    en: 'You’ll be notified if {symbol} drops below {target} (now {current}).',
    zh: '{symbol} 跌破 {target} 时会通知你。当前价格为 {current}。',
    ja: '{symbol} が {target} 以下になったらお知らせします。現在は {current} です。',
    ko: '{symbol} 가격이 {target} 이하로 내려가면 알려드려요. 현재 가격은 {current}입니다.',
    es: 'Te avisaremos si {symbol} baja de {target}. Ahora vale {current}.',
  },
  'alerts.triggeredTitle': {
    en: 'ScanGuard alert triggered: {symbol}',
    zh: 'ScanGuard 告警已触发：{symbol}',
    ja: 'ScanGuard アラート：{symbol}',
    ko: 'ScanGuard 알림 발동: {symbol}',
    es: 'Alerta de ScanGuard activada: {symbol}',
  },
  'alerts.triggeredBody': {
    en: '{symbol} reached {price} (target {target}). Pool liquidity: {pool}.',
    zh: '{symbol} 当前为 {price}（目标价 {target}）。池中流动性：{pool}。',
    ja: '{symbol} は {price} です（目標 {target}）。プールの流動性：{pool}。',
    ko: '{symbol} 가격이 {price}에 도달했습니다(목표가 {target}). 풀 유동성: {pool}.',
    es: '{symbol} llegó a {price} (objetivo: {target}). Liquidez del pool: {pool}.',
  },
  'alerts.hitOne': {
    en: '1 alert triggered. Check your notifications.',
    zh: '触发了 1 条告警，请查看通知。',
    ja: '1 件のアラートが発動しました。通知を確認してください。',
    ko: '알림 1개가 발동했습니다. 알림을 확인하세요.',
    es: 'Se activó 1 alerta. Revisa tus notificaciones.',
  },
  'alerts.hitMany': {
    en: '{count} alerts triggered. Check your notifications.',
    zh: '触发了 {count} 条告警，请查看通知。',
    ja: '{count} 件のアラートが発動しました。通知を確認してください。',
    ko: '알림 {count}개가 발동했습니다. 알림을 확인하세요.',
    es: 'Se activaron {count} alertas. Revisa tus notificaciones.',
  },
  'alerts.checked': {
    en: 'No price alerts triggered in the CoinGecko check.',
    zh: '本次 CoinGecko 检查未触发价格告警。',
    ja: 'CoinGecko での確認では価格アラートは発動しませんでした。',
    ko: 'CoinGecko 확인에서 발동된 가격 알림이 없습니다.',
    es: 'La consulta de CoinGecko no activó ninguna alerta de precio.',
  },
  'alerts.testTitle': {
    en: 'ScanGuard notification test',
    zh: 'ScanGuard 通知测试',
    ja: 'ScanGuard テスト通知',
    ko: 'ScanGuard 알림 테스트',
    es: 'Notificación de prueba de ScanGuard',
  },
  'alerts.testBody': {
    en: 'Notifications are working on your Android device.',
    zh: '你的 Android 设备可以正常接收通知。',
    ja: 'この Android デバイスで通知を受け取れます。',
    ko: '이 Android 기기에서 알림을 받을 수 있습니다.',
    es: 'Tu dispositivo Android recibe las notificaciones.',
  },
  'alerts.testSent': {
    en: 'Test notification sent. Check your notifications.',
    zh: '测试通知已发送，请查看通知栏。',
    ja: 'テスト通知を送信しました。通知を確認してください。',
    ko: '테스트 알림을 보냈습니다. 알림을 확인하세요.',
    es: 'Enviamos el aviso de prueba. Revisa tus notificaciones.',
  },
  'wallet.tab': { en: 'Wallet', zh: '钱包', ja: 'ウォレット', ko: '지갑', es: 'Billetera' },
  'wallet.title': {
    en: 'Solana wallet',
    zh: 'Solana 钱包',
    ja: 'Solana ウォレット',
    ko: 'Solana 지갑',
    es: 'Billetera de Solana',
  },
  'wallet.description': {
    en: 'Connect your wallet, choose a network and verify your Seeker.',
    zh: '连接钱包、选择网络并验证你的 Seeker。',
    ja: 'ウォレットを接続し、ネットワークを選んで Seeker を確認できます。',
    ko: '지갑을 연결하고 네트워크를 선택한 뒤 Seeker를 확인하세요.',
    es: 'Conecta tu billetera, elige una red y verifica tu Seeker.',
  },
  'wallet.adapter': {
    en: 'Mobile Wallet Adapter',
    zh: '移动钱包适配器',
    ja: 'モバイルウォレットアダプター',
    ko: '모바일 지갑 어댑터',
    es: 'Adaptador de billeteras móviles',
  },
  'wallet.adapterDescription': {
    en: 'Use Seeker Seed Vault, Phantom, Solflare or the Solana Mobile Fake Wallet.',
    zh: '支持 Seeker Seed Vault、Phantom、Solflare 和 Solana Mobile Fake Wallet 测试钱包。',
    ja: 'Seeker Seed Vault、Phantom、Solflare、Solana Mobile のテスト用 Fake Wallet に対応しています。',
    ko: 'Seeker Seed Vault, Phantom, Solflare 또는 Solana Mobile 테스트용 Fake Wallet을 사용할 수 있습니다.',
    es: 'Usa Seeker Seed Vault, Phantom, Solflare o la billetera de prueba de Solana Mobile.',
  },
  'wallet.devnet': { en: 'Devnet', zh: '开发网', ja: 'Devnet', ko: '데브넷', es: 'Devnet' },
  'wallet.mainnet': { en: 'Mainnet', zh: '主网', ja: 'メインネット', ko: '메인넷', es: 'Red principal' },
  'wallet.devnetFull': {
    en: 'Devnet (Fake Wallet)',
    zh: '开发网（Fake Wallet）',
    ja: 'Devnet（Fake Wallet）',
    ko: '데브넷(Fake Wallet)',
    es: 'Devnet (billetera de prueba)',
  },
  'wallet.mainnetFull': {
    en: 'Mainnet (Seeker / Phantom)',
    zh: '主网（Seeker / Phantom）',
    ja: 'メインネット（Seeker / Phantom）',
    ko: '메인넷(Seeker / Phantom)',
    es: 'Red principal (Seeker / Phantom)',
  },
  'wallet.connect': { en: 'Connect', zh: '连接', ja: '接続', ko: '연결', es: 'Conectar' },
  'wallet.connectWallet': {
    en: 'Connect wallet',
    zh: '连接钱包',
    ja: 'ウォレットを接続',
    ko: '지갑 연결',
    es: 'Conectar billetera',
  },
  'wallet.connectWithAdapter': {
    en: 'Connect wallet via Mobile Wallet Adapter',
    zh: '通过移动钱包适配器连接钱包',
    ja: 'モバイルウォレットアダプターで接続',
    ko: '모바일 지갑 어댑터로 지갑 연결',
    es: 'Conectar mediante el adaptador de billeteras móviles',
  },
  'wallet.open': {
    en: 'Open connected wallet',
    zh: '打开已连接的钱包',
    ja: '接続済みウォレットを開く',
    ko: '연결된 지갑 열기',
    es: 'Abrir billetera conectada',
  },
  'wallet.connecting': { en: 'Connecting…', zh: '连接中…', ja: '接続中…', ko: '연결 중…', es: 'Conectando…' },
  'wallet.connected': {
    en: 'Wallet connected via Mobile Wallet Adapter: {address}',
    zh: '已通过移动钱包适配器连接：{address}',
    ja: 'アダプターでウォレットに接続しました：{address}',
    ko: '모바일 지갑 어댑터로 연결했습니다: {address}',
    es: 'Billetera conectada con el adaptador móvil: {address}',
  },
  'wallet.connectFailed': {
    en: 'Could not connect the wallet.',
    zh: '无法连接钱包。',
    ja: 'ウォレットに接続できませんでした。',
    ko: '지갑에 연결할 수 없습니다.',
    es: 'No se pudo conectar la billetera.',
  },
  'wallet.loadingBalance': {
    en: 'Loading balance…',
    zh: '加载余额中…',
    ja: '残高を取得中…',
    ko: '잔액 불러오는 중…',
    es: 'Cargando saldo…',
  },
  'wallet.address': {
    en: 'Connected wallet address',
    zh: '已连接的钱包地址',
    ja: '接続済みウォレットのアドレス',
    ko: '연결된 지갑 주소',
    es: 'Dirección de la billetera conectada',
  },
  'wallet.copyAddress': {
    en: 'Copy wallet address',
    zh: '复制钱包地址',
    ja: 'ウォレットアドレスをコピー',
    ko: '지갑 주소 복사',
    es: 'Copiar dirección',
  },
  'wallet.copied': { en: 'Copied', zh: '已复制', ja: 'コピーしました', ko: '복사됨', es: 'Copiada' },
  'wallet.seekerVerified': {
    en: 'Seeker Genesis Token verified',
    zh: 'Seeker Genesis Token 已验证',
    ja: 'Seeker Genesis Token 確認済み',
    ko: 'Seeker Genesis Token 인증 완료',
    es: 'Seeker Genesis Token verificado',
  },
  'wallet.seekerCheck': {
    en: 'Seeker Genesis Token check',
    zh: 'Seeker Genesis Token 验证',
    ja: 'Seeker Genesis Token の確認',
    ko: 'Seeker Genesis Token 확인',
    es: 'Verificación de Seeker Genesis Token',
  },
  'wallet.seekerTier': {
    en: 'Seeker Genesis Verified',
    zh: 'Seeker Genesis 已验证',
    ja: 'Seeker Genesis 確認済み',
    ko: 'Seeker Genesis 인증',
    es: 'Seeker Genesis verificado',
  },
  'wallet.standardTier': {
    en: 'Standard Mobile',
    zh: '普通移动钱包',
    ja: '通常のモバイルウォレット',
    ko: '일반 모바일 지갑',
    es: 'Billetera móvil estándar',
  },
  'wallet.seekerDetails': {
    en: '{tier} · {count} Mainnet Token-2022 accounts',
    zh: '{tier} · 主网 Token-2022 账户数：{count}',
    ja: '{tier} · メインネットの Token-2022 アカウント {count} 件',
    ko: '{tier} · 메인넷 Token-2022 계정 {count}개',
    es: '{tier} · Cuentas Token-2022 en la red principal: {count}',
  },
  'wallet.seekerChecking': {
    en: 'Checking Solana Mainnet Token-2022 accounts…',
    zh: '正在检查 Solana 主网的 Token-2022 账户…',
    ja: 'Solana メインネットの Token-2022 アカウントを確認中…',
    ko: 'Solana 메인넷의 Token-2022 계정을 확인하는 중…',
    es: 'Revisando cuentas Token-2022 en la red principal de Solana…',
  },
  'wallet.sign': {
    en: 'Sign message',
    zh: '签署消息',
    ja: 'メッセージに署名',
    ko: '메시지 서명',
    es: 'Firmar mensaje',
  },
  'wallet.signed': {
    en: 'Message signed via MWA ({bytes}-byte signature).',
    zh: '已通过 MWA 签署消息（{bytes} 字节签名）。',
    ja: 'MWA で署名しました（署名は {bytes} バイト）。',
    ko: 'MWA로 메시지에 서명했습니다({bytes}바이트 서명).',
    es: 'Mensaje firmado mediante MWA (firma de {bytes} bytes).',
  },
  'wallet.signFailed': {
    en: 'Could not sign the message.',
    zh: '消息签署未完成。',
    ja: 'メッセージに署名できませんでした。',
    ko: '메시지에 서명할 수 없습니다.',
    es: 'No se pudo firmar el mensaje.',
  },
  'wallet.sendMemo': {
    en: 'Send 0-SOL memo',
    zh: '发送 0 SOL 备注',
    ja: '0 SOL のメモを送信',
    ko: '0 SOL 메모 보내기',
    es: 'Enviar memo de 0 SOL',
  },
  'wallet.memoConfirmed': {
    en: '0-SOL SPL Memo confirmed. Tx: {signature}…',
    zh: '0 SOL SPL 备注已确认，交易签名：{signature}…',
    ja: '0 SOL の SPL メモを確認しました。取引：{signature}…',
    ko: '0 SOL SPL 메모를 확인했습니다. 거래: {signature}…',
    es: 'Memo SPL de 0 SOL confirmado. Tx: {signature}…',
  },
  'wallet.transactionFailed': {
    en: 'Transaction failed.',
    zh: '交易失败。',
    ja: '取引に失敗しました。',
    ko: '거래에 실패했습니다.',
    es: 'La transacción falló.',
  },
  'wallet.disconnect': {
    en: 'Disconnect wallet',
    zh: '断开钱包连接',
    ja: 'ウォレットの接続を解除',
    ko: '지갑 연결 해제',
    es: 'Desconectar billetera',
  },
  'wallet.disconnected': {
    en: 'Wallet disconnected.',
    zh: '钱包已断开。',
    ja: 'ウォレットの接続を解除しました。',
    ko: '지갑 연결을 해제했습니다.',
    es: 'Billetera desconectada.',
  },
  'wallet.proxyTitle': {
    en: 'Zero-Key CoinGecko Proxy',
    zh: '免密钥 CoinGecko 代理',
    ja: 'キー不要の CoinGecko プロキシ',
    ko: 'API 키 없는 CoinGecko 프록시',
    es: 'Proxy de CoinGecko sin clave',
  },
  'wallet.proxyDescription': {
    en: 'Choose the server ScanGuard uses to fetch CoinGecko data.',
    zh: '选择 ScanGuard 获取 CoinGecko 数据时使用的服务器。',
    ja: 'ScanGuard が CoinGecko のデータ取得に使うサーバーを選びます。',
    ko: 'ScanGuard가 CoinGecko 데이터를 가져올 서버를 선택하세요.',
    es: 'Elige el servidor que ScanGuard usa para obtener datos de CoinGecko.',
  },
  'wallet.proxyUrl': {
    en: 'Proxy URL',
    zh: '代理服务器地址',
    ja: 'プロキシの URL',
    ko: '프록시 URL',
    es: 'URL del proxy',
  },
  'wallet.save': { en: 'Save', zh: '保存', ja: '保存', ko: '저장', es: 'Guardar' },
  'wallet.proxySaved': {
    en: 'Proxy URL saved.',
    zh: '代理服务器地址已保存。',
    ja: 'プロキシの URL を保存しました。',
    ko: '프록시 URL을 저장했습니다.',
    es: 'URL del proxy guardada.',
  },
  'result.safe': { en: 'SAFE', zh: '安全', ja: '安全', ko: '안전', es: 'SEGURO' },
  'result.caution': { en: 'CAUTION', zh: '谨慎', ja: '注意', ko: '주의', es: 'PRECAUCIÓN' },
  'result.danger': { en: 'DANGER', zh: '高风险', ja: '危険', ko: '위험', es: 'RIESGO ALTO' },
  'result.score': {
    en: 'Score {score} out of 100',
    zh: '评分 {score} 分，满分 100',
    ja: '100 点満点中 {score} 点',
    ko: '100점 중 {score}점',
    es: 'Puntuación: {score} de 100',
  },
  'result.dayChange': {
    en: '{change} (24h)',
    zh: '{change}（24 小时）',
    ja: '{change}（24 時間）',
    ko: '{change} (24시간)',
    es: '{change} (24 h)',
  },
  'result.gtScore': {
    en: 'GT Score {score}',
    zh: 'GT 评分 {score}',
    ja: 'GT スコア {score}',
    ko: 'GT 점수 {score}',
    es: 'Puntuación GT: {score}',
  },
  'result.poolDepth': {
    en: 'Top pool depth',
    zh: '最大池流动性',
    ja: '最大プールの流動性',
    ko: '최대 풀 유동성',
    es: 'Liquidez del pool principal',
  },
  'result.volume24h': {
    en: '24h volume',
    zh: '24 小时交易量',
    ja: '24 時間の出来高',
    ko: '24시간 거래량',
    es: 'Volumen en 24 h',
  },
  'result.topHolders': {
    en: 'Top 10 holders',
    zh: '前 10 大持有者',
    ja: '上位 10 保有者',
    ko: '상위 10개 보유 주소',
    es: '10 principales titulares',
  },
  'result.holderShare': {
    en: 'Holder share',
    zh: '持仓占比',
    ja: '保有割合',
    ko: '보유 비중',
    es: 'Proporción en su poder',
  },
  'result.unavailable': { en: 'N/A', zh: '暂无数据', ja: 'データなし', ko: '데이터 없음', es: 'Sin datos' },
  'result.poolAge': {
    en: 'Top pool age',
    zh: '最大池创建时长',
    ja: '最大プールの経過時間',
    ko: '최대 풀 생성 후 경과',
    es: 'Antigüedad del pool principal',
  },
  'result.ageUnknown': { en: 'Unknown', zh: '未知', ja: '不明', ko: '알 수 없음', es: 'Desconocida' },
  'result.ageHours': { en: '{count}h old', zh: '{count} 小时', ja: '{count} 時間', ko: '{count}시간', es: '{count} h' },
  'result.ageDays': { en: '{count}d old', zh: '{count} 天', ja: '{count} 日', ko: '{count}일', es: '{count} d' },
  'result.ageMonths': {
    en: '{count} mo old',
    zh: '{count} 个月',
    ja: '{count} か月',
    ko: '{count}개월',
    es: '{count} meses',
  },
  'result.mintAuthority': {
    en: 'Mint authority',
    zh: '铸造权限',
    ja: '発行権限',
    ko: '발행 권한',
    es: 'Autoridad de acuñación',
  },
  'result.onChainBytes': {
    en: 'On-chain 82 B',
    zh: '链上 82 字节',
    ja: 'オンチェーン 82 バイト',
    ko: '온체인 82바이트',
    es: 'En cadena · 82 B',
  },
  'result.freezeAuthority': {
    en: 'Freeze authority',
    zh: '冻结权限',
    ja: '凍結権限',
    ko: '동결 권한',
    es: 'Autoridad de congelación',
  },
  'result.slot': {
    en: 'Slot #{slot}',
    zh: '槽位 #{slot}',
    ja: 'スロット #{slot}',
    ko: '슬롯 #{slot}',
    es: 'Slot n.º {slot}',
  },
  'result.revoked': { en: 'Revoked', zh: '已撤销', ja: '無効化済み', ko: '권한 해제', es: 'Revocada' },
  'result.active': { en: 'Active', zh: '仍有效', ja: '有効', ko: '활성', es: 'Activa' },
  'result.unverified': { en: 'Unverified', zh: '未验证', ja: '未確認', ko: '미확인', es: 'Sin verificar' },
  'result.buyVsSell': {
    en: 'Buy vs Sell',
    zh: '买卖比例',
    ja: '買いと売りの割合',
    ko: '매수와 매도',
    es: 'Compras y ventas',
  },
  'result.recentTrade': {
    en: '1 recent trade',
    zh: '近期 1 笔成交',
    ja: '直近の取引 1 件',
    ko: '최근 거래 1건',
    es: '1 operación reciente',
  },
  'result.recentTrades': {
    en: '{count} recent trades',
    zh: '近期 {count} 笔成交',
    ja: '直近の取引 {count} 件',
    ko: '최근 거래 {count}건',
    es: '{count} operaciones recientes',
  },
  'result.buys': {
    en: 'Buys {percent}%',
    zh: '买入 {percent}%',
    ja: '買い {percent}%',
    ko: '매수 {percent}%',
    es: 'Compras {percent} %',
  },
  'result.sells': {
    en: 'Sells {percent}%',
    zh: '卖出 {percent}%',
    ja: '売り {percent}%',
    ko: '매도 {percent}%',
    es: 'Ventas {percent} %',
  },
  'result.noTradeSplit': {
    en: 'Trade split unavailable',
    zh: '暂无买卖比例数据',
    ja: '売買比率のデータなし',
    ko: '매수·매도 비율 데이터 없음',
    es: 'Sin datos sobre la proporción de compras y ventas',
  },
  'result.stamp': {
    en: 'Stamp on-chain · 0-SOL memo',
    zh: '链上存证 · 0 SOL 备注',
    ja: 'オンチェーンに記録 · 0 SOL メモ',
    ko: '온체인 기록 · 0 SOL 메모',
    es: 'Registrar en cadena · Memo de 0 SOL',
  },
  'result.connectAndStamp': {
    en: 'Connect and stamp on-chain',
    zh: '连接钱包并链上存证',
    ja: '接続してオンチェーンに記録',
    ko: '지갑을 연결해 온체인에 기록',
    es: 'Conectar y registrar en cadena',
  },
  'result.stamping': {
    en: 'Stamping check…',
    zh: '正在提交存证…',
    ja: 'チェック結果を記録中…',
    ko: '검사 결과 기록 중…',
    es: 'Registrando la revisión…',
  },
  'result.setAlert': {
    en: 'Set −5% alert',
    zh: '设置跌幅 5% 告警',
    ja: '−5% アラートを設定',
    ko: '5% 하락 알림 설정',
    es: 'Alerta de caída del 5 %',
  },
  'result.alertSaved': {
    en: 'Alert saved',
    zh: '告警已保存',
    ja: 'アラートを保存しました',
    ko: '알림 저장됨',
    es: 'Alerta guardada',
  },
  'result.swap': {
    en: 'Swap on Jupiter',
    zh: '在 Jupiter 兑换',
    ja: 'Jupiter でスワップ',
    ko: 'Jupiter에서 스왑',
    es: 'Intercambiar en Jupiter',
  },
  'result.receipt': {
    en: 'On-chain safety receipt',
    zh: '链上安全凭证',
    ja: 'オンチェーン安全性チェック記録',
    ko: '온체인 안전 점검 증명',
    es: 'Comprobante de seguridad en cadena',
  },
  'result.transaction': {
    en: 'Tx {signature}',
    zh: '交易 {signature}',
    ja: '取引 {signature}',
    ko: '거래 {signature}',
    es: 'Tx {signature}',
  },
  'result.explorer': {
    en: 'View on Solana Explorer',
    zh: '在 Solana Explorer 查看',
    ja: 'Solana Explorer で見る',
    ko: 'Solana Explorer에서 보기',
    es: 'Ver en Solana Explorer',
  },
  'result.proxy': {
    en: '{latency} ms · Zero-Key Proxy',
    zh: '{latency} 毫秒 · 免密钥代理',
    ja: '{latency} ms · キー不要プロキシ',
    ko: '{latency} ms · API 키 없는 프록시',
    es: '{latency} ms · Proxy sin clave',
  },
  'camera.title': {
    en: 'Scan QR code',
    zh: '扫描二维码',
    ja: 'QR コードをスキャン',
    ko: 'QR 코드 스캔',
    es: 'Escanear código QR',
  },
  'camera.subtitle': {
    en: 'Solana tokens & Solana Pay',
    zh: 'Solana 代币与 Solana Pay',
    ja: 'Solana トークンと Solana Pay',
    ko: 'Solana 토큰 및 Solana Pay',
    es: 'Tokens de Solana y Solana Pay',
  },
  'camera.close': {
    en: 'Close QR scanner',
    zh: '关闭扫码器',
    ja: 'QR スキャナーを閉じる',
    ko: 'QR 스캐너 닫기',
    es: 'Cerrar escáner QR',
  },
  'camera.flashlight': {
    en: 'Scanner flashlight',
    zh: '扫码补光灯',
    ja: 'スキャナーのライト',
    ko: '스캐너 손전등',
    es: 'Linterna del escáner',
  },
  'camera.align': {
    en: 'Align the QR code inside the frame',
    zh: '将二维码对准扫描框',
    ja: 'QR コードを枠内に合わせてください',
    ko: 'QR 코드를 프레임 안에 맞추세요',
    es: 'Coloca el código QR dentro del marco',
  },
  'camera.starting': {
    en: 'Starting camera…',
    zh: '正在启动相机…',
    ja: 'カメラを起動中…',
    ko: '카메라 시작 중…',
    es: 'Iniciando cámara…',
  },
  'camera.invalidQr': {
    en: 'Try a QR code for a Solana token or Solana Pay.',
    zh: '请扫描 Solana 代币或 Solana Pay 的二维码。',
    ja: 'Solana トークンか Solana Pay の QR コードを読み取ってください。',
    ko: 'Solana 토큰이나 Solana Pay QR 코드를 스캔하세요.',
    es: 'Prueba con un QR de un token de Solana o de Solana Pay.',
  },
  'camera.unavailable': {
    en: 'Camera unavailable. Close and reopen the scanner to try again.',
    zh: '相机暂不可用，请关闭扫码器后重新打开。',
    ja: 'カメラを使えません。スキャナーを開き直してください。',
    ko: '카메라를 사용할 수 없습니다. 스캐너를 닫았다가 다시 열어 주세요.',
    es: 'Cámara no disponible. Cierra y vuelve a abrir el escáner.',
  },
  'camera.permissionChecking': {
    en: 'Checking camera permission…',
    zh: '正在检查相机权限…',
    ja: 'カメラの権限を確認中…',
    ko: '카메라 권한 확인 중…',
    es: 'Comprobando el permiso de cámara…',
  },
  'camera.permissionTitle': {
    en: 'Allow camera access',
    zh: '允许访问相机',
    ja: 'カメラへのアクセスを許可',
    ko: '카메라 접근 허용',
    es: 'Permitir acceso a la cámara',
  },
  'camera.permissionDescription': {
    en: 'Scan token QR codes, DexScreener links and Solana Pay QR codes.',
    zh: '扫描代币、DexScreener 链接和 Solana Pay 的二维码。',
    ja: 'トークン、DexScreener のリンク、Solana Pay の QR コードを読み取れます。',
    ko: '토큰, DexScreener 링크, Solana Pay의 QR 코드를 스캔할 수 있습니다.',
    es: 'Escanea códigos QR de tokens, enlaces de DexScreener y códigos de Solana Pay.',
  },
  'camera.allow': {
    en: 'Allow camera',
    zh: '允许使用相机',
    ja: 'カメラを許可',
    ko: '카메라 허용',
    es: 'Permitir cámara',
  },
  'camera.settings': {
    en: 'Open settings',
    zh: '打开设置',
    ja: '設定を開く',
    ko: '설정 열기',
    es: 'Abrir ajustes',
  },
  'result.programSpl': {
    en: 'SPL Token',
    zh: 'SPL 代币',
    ja: 'SPL トークン',
    ko: 'SPL 토큰',
    es: 'Token SPL',
  },
  'verdict.headlineSafe': {
    en: '{symbol} looks healthy to trade',
    zh: '{symbol} 整体交易指标健康',
    ja: '{symbol} は比較的安全に取引できます',
    ko: '{symbol} 거래 지표가 양호합니다',
    es: '{symbol} presenta indicadores saludables',
  },
  'verdict.headlineCaution': {
    en: 'Use caution before buying {symbol}',
    zh: '买入 {symbol} 前请注意风险',
    ja: '{symbol} の購入前に注意が必要です',
    ko: '{symbol} 매수 전 주의가 필요합니다',
    es: 'Ten precaución antes de comprar {symbol}',
  },
  'verdict.headlineDanger': {
    en: 'High risk detected on {symbol}',
    zh: '检测到 {symbol} 存在高风险',
    ja: '{symbol} に高リスクを検出しました',
    ko: '{symbol}에서 고위험이 감지되었습니다',
    es: 'Alto riesgo detectado en {symbol}',
  },
  'verdict.reasonShallowPool': {
    en: 'Very shallow pool ({amount}) — high slippage or exit risk.',
    zh: '流动性池极浅（{amount}），滑点与退出风险极高。',
    ja: '流動性プールが非常に浅い（{amount}）ため、スリッページや売却リスクが高いです。',
    ko: '유동성 풀이 매우 얕아({amount}) 슬리피지 및 출구 위험이 높습니다.',
    es: 'Pool muy poco profundo ({amount}): alto riesgo de deslizamiento o salida.',
  },
  'verdict.reasonSmallLiquidity': {
    en: 'Small liquidity ({amount}) — keep orders under $1,000.',
    zh: '流动性较小（{amount}），建议单笔金额控制在 $1,000 以内。',
    ja: '流動性が小さめ（{amount}）のため、注文は $1,000 未満に抑えるのが安全です。',
    ko: '유동성이 작아({amount}) 주문 금액을 $1,000 이하로 유지하세요.',
    es: 'Liquidez reducida ({amount}): mantén órdenes por debajo de $1,000.',
  },
  'verdict.reasonDeepLiquidity': {
    en: 'Deep Solana liquidity ({amount}) supports smooth swaps.',
    zh: 'Solana 链上流动性深厚（{amount}），支持顺畅兑换。',
    ja: 'Solana 上の流動性が豊富（{amount}）で、スムーズにスワップできます。',
    ko: 'Solana 유동성이 풍부해({amount}) 원활한 스왑을 지원합니다.',
    es: 'Profunda liquidez en Solana ({amount}) para intercambios fluidos.',
  },
  'verdict.reasonModerateLiquidity': {
    en: 'Moderate liquidity ({amount}) on top Solana DEX pool.',
    zh: 'Solana 主流 DEX 资金池流动性适中（{amount}）。',
    ja: 'Solana 主要 DEX プールの流動性は中程度（{amount}）です。',
    ko: '주요 Solana DEX 풀의 유동성이 보통 수준입니다({amount}).',
    es: 'Liquidez moderada ({amount}) en el principal pool DEX de Solana.',
  },
  'verdict.reasonExtremeWhales': {
    en: 'Extreme whale concentration: Top 10 wallets hold {percent}% of supply.',
    zh: '巨鲸极度集中：前 10 大钱包持有 {percent}% 供应量。',
    ja: '大口への極端な集中：上位 10 ウォレットが供給量の {percent}% を保有しています。',
    ko: '고래 집중도 극심: 상위 10개 지갑이 공급량의 {percent}%를 보유 중입니다.',
    es: 'Concentración extrema de ballenas: las 10 principales carteras poseen el {percent}%.',
  },
  'verdict.reasonElevatedHolders': {
    en: 'Elevated Top-10 holder share ({percent}%).',
    zh: '前 10 大持有者持仓占比较高（{percent}%）。',
    ja: '上位 10 保有者の占有率が高めです（{percent}%）。',
    ko: '상위 10대 보유자 비중이 높습니다({percent}%).',
    es: 'Participación elevada de los 10 principales titulares ({percent}%).',
  },
  'verdict.reasonHealthyDistribution': {
    en: 'Healthy distribution: Top 10 holders own {percent}%.',
    zh: '持仓分布健康：前 10 大持有者占比 {percent}%。',
    ja: '保有分布は健全です：上位 10 保有者の合計は {percent}% です。',
    ko: '보유 분포가 건전합니다: 상위 10대 보유자 비중 {percent}%.',
    es: 'Distribución saludable: los 10 principales titulares poseen el {percent}%.',
  },
  'verdict.reasonMintActive': {
    en: 'Mint authority is ACTIVE on Solana (issuer can mint more supply).',
    zh: 'Solana 铸造权限未销毁（发行方可随时增发代币）。',
    ja: 'Solana のミント権限が有効です（発行者が追加発行できます）。',
    ko: 'Solana 민트 권한이 활성 상태입니다(발행자가 추가 발행 가능).',
    es: 'La autoridad de acuñación está ACTIVA en Solana (el emisor puede emitir más suministro).',
  },
  'verdict.reasonMintRevoked': {
    en: 'Mint authority revoked on Solana Mainnet (fixed supply).',
    zh: 'Solana 主网铸造权限已销毁（总量固定）。',
    ja: 'Solana メインネットのミント権限は放棄済みです（供給量固定）。',
    ko: 'Solana 메인넷에서 민트 권한이 철회되었습니다(공급량 고정).',
    es: 'Autoridad de acuñación revocada en la red principal de Solana (suministro fijo).',
  },
  'verdict.reasonFreezeActive': {
    en: 'Freeze authority is ACTIVE (accounts can be frozen by issuer).',
    zh: '冻结权限未销毁（发行方可冻结持币账户）。',
    ja: '凍結権限が有効です（発行者がアカウントを凍結できます）。',
    ko: '동결 권한이 활성 상태입니다(발행자가 계정을 동결할 수 있음).',
    es: 'La autoridad de congelación está ACTIVA (el emisor puede congelar cuentas).',
  },
  'verdict.reasonHeavySelling': {
    en: 'Heavy recent selling: {percent}% of recent trades are sells.',
    zh: '近期抛压沉重：最近成交中 {percent}% 为卖单。',
    ja: '直近の売り圧力が強め：最近の取引の {percent}% が売り注文です。',
    ko: '최근 매도 압력 심함: 최근 거래의 {percent}%가 매도입니다.',
    es: 'Fuerte presión vendedora reciente: el {percent}% de las operaciones son ventas.',
  },
  'verdict.reasonBuyerDemand': {
    en: 'Net buyer demand: {percent}% of recent trades are buys.',
    zh: '买盘需求占优：最近成交中 {percent}% 为买单。',
    ja: '買い需要が優勢：最近の取引の {percent}% が買い注文です。',
    ko: '순매수 우위: 최근 거래의 {percent}%가 매수입니다.',
    es: 'Demanda neta compradora: el {percent}% de las operaciones recientes son compras.',
  },
  'verdict.reasonNewPool': {
    en: 'Brand-new pool ({hours}h old) — highest rug & decay window.',
    zh: '全新资金池（仅创建 {hours} 小时），处于跑路与剧烈波动高发期。',
    ja: '新規プール（作成から {hours} 時間）— ラグプル・急落リスクが最も高い時期です。',
    ko: '신규 풀({hours}시간 경과) — 러그풀 및 급락 위험이 가장 높은 구간입니다.',
    es: 'Pool recién creado ({hours} h): máxima ventana de riesgo de rug pull y caída.',
  },
  'verdict.reasonLowVolume': {
    en: 'Low 24h trading activity (< $5K).',
    zh: '24 小时交易活跃度偏低（< $5K）。',
    ja: '24 時間の取引量が少なめです（< $5K）。',
    ko: '24시간 거래 활동이 낮습니다(< $5K).',
    es: 'Baja actividad de negociación en 24 h (< $5K).',
  },
} satisfies Record<string, Record<Locale, string>>

export type MessageKey = keyof typeof messages
type MessageValues = Record<string, string | number>
export type LocalizedMessage = { key: MessageKey; values?: MessageValues }
export type Translate = (key: MessageKey, values?: MessageValues) => string

type I18n = {
  locale: Locale
  setLocale: (locale: Locale) => void
  t: Translate
}

const I18nContext = createContext<I18n | null>(null)

export function I18nProvider({ children }: PropsWithChildren) {
  const [locale, updateLocale] = useState<Locale>('en')
  const selectedByUser = useRef(false)
  const pendingWrite = useRef(Promise.resolve())

  useEffect(() => {
    let mounted = true
    AsyncStorage.getItem(localeStorageKey)
      .then((stored) => {
        const savedLanguage = languages.find(({ id }) => id === stored)
        if (mounted && !selectedByUser.current && savedLanguage) updateLocale(savedLanguage.id)
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [])

  const setLocale = useCallback((next: Locale) => {
    selectedByUser.current = true
    updateLocale(next)
    pendingWrite.current = pendingWrite.current.then(() => AsyncStorage.setItem(localeStorageKey, next)).catch(() => {})
  }, [])

  const t = useCallback<Translate>(
    (key, values) =>
      values
        ? messages[key][locale].replace(/\{(\w+)\}/g, (placeholder, name: string) =>
            String(values[name] ?? placeholder),
          )
        : messages[key][locale],
    [locale],
  )
  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t])

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n() {
  const i18n = useContext(I18nContext)
  if (!i18n) throw new Error('useI18n must be used inside I18nProvider')
  return i18n
}

export function networkLabel(network: { id: string; label: string }, t: Translate, short = false) {
  if (network.id === 'solana:devnet') return t(short ? 'wallet.devnet' : 'wallet.devnetFull')
  if (network.id === 'solana:mainnet') return t(short ? 'wallet.mainnet' : 'wallet.mainnetFull')
  return network.label
}

export function localizeTokenProgram(program: string, t: Translate): string {
  if (program === 'SPL Token') return t('result.programSpl')
  return program
}

export function localizeVerdictHeadline(level: 'SAFE' | 'CAUTION' | 'DANGER', symbol: string, t: Translate): string {
  if (level === 'SAFE') return t('verdict.headlineSafe', { symbol })
  if (level === 'CAUTION') return t('verdict.headlineCaution', { symbol })
  return t('verdict.headlineDanger', { symbol })
}

export function localizeVerdictReason(reason: string, t: Translate): string {
  let m: RegExpMatchArray | null
  if ((m = reason.match(/^Very shallow pool \(([^)]+)\)/))) {
    return t('verdict.reasonShallowPool', { amount: m[1] })
  }
  if ((m = reason.match(/^Small liquidity \(([^)]+)\)/))) {
    return t('verdict.reasonSmallLiquidity', { amount: m[1] })
  }
  if ((m = reason.match(/^Deep Solana liquidity \(([^)]+)\)/))) {
    return t('verdict.reasonDeepLiquidity', { amount: m[1] })
  }
  if ((m = reason.match(/^Moderate liquidity \(([^)]+)\)/))) {
    return t('verdict.reasonModerateLiquidity', { amount: m[1] })
  }
  if ((m = reason.match(/^Extreme whale concentration: Top 10 wallets hold ([\d.]+)%/))) {
    return t('verdict.reasonExtremeWhales', { percent: m[1] })
  }
  if ((m = reason.match(/^Elevated Top-10 holder share \(([\d.]+)%\)/))) {
    return t('verdict.reasonElevatedHolders', { percent: m[1] })
  }
  if ((m = reason.match(/^Healthy distribution: Top 10 holders own ([\d.]+)%/))) {
    return t('verdict.reasonHealthyDistribution', { percent: m[1] })
  }
  if (reason.startsWith('Mint authority is ACTIVE')) {
    return t('verdict.reasonMintActive')
  }
  if (reason.startsWith('Mint authority revoked')) {
    return t('verdict.reasonMintRevoked')
  }
  if (reason.startsWith('Freeze authority is ACTIVE')) {
    return t('verdict.reasonFreezeActive')
  }
  if ((m = reason.match(/^Heavy recent selling: ([\d.]+)%/))) {
    return t('verdict.reasonHeavySelling', { percent: m[1] })
  }
  if ((m = reason.match(/^Net buyer demand: ([\d.]+)%/))) {
    return t('verdict.reasonBuyerDemand', { percent: m[1] })
  }
  if ((m = reason.match(/^Brand-new pool \(([\d.]+)h old\)/))) {
    return t('verdict.reasonNewPool', { hours: m[1] })
  }
  if (reason.startsWith('Low 24h trading activity')) {
    return t('verdict.reasonLowVolume')
  }
  return reason
}
