import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'

const ALERTS_KEY = 'scanguard_alerts_v1'

export interface TokenAlertRule {
  id: string
  mint: string
  symbol: string
  direction: 'below' | 'above'
  targetPriceUsd: number
  lastCheckedPriceUsd: number
  createdAt: string
  triggeredAt?: string
}

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
})

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('scanguard-alerts', {
      name: 'ScanGuard Price & Safety Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 220, 120, 220],
      lightColor: '#10B981',
    })
  }
  const existing = await Notifications.getPermissionsAsync()
  if (existing.granted) return true
  const req = await Notifications.requestPermissionsAsync()
  return req.granted
}

export async function fireLocalAlertNotification(title: string, body: string): Promise<void> {
  await ensureNotificationPermissions()
  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: true,
    },
    trigger: null,
  })
}

export async function loadAlerts(): Promise<TokenAlertRule[]> {
  try {
    const raw = await AsyncStorage.getItem(ALERTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function saveAlerts(alerts: TokenAlertRule[]): Promise<void> {
  await AsyncStorage.setItem(ALERTS_KEY, JSON.stringify(alerts))
}

export async function addAlertRule(
  rule: Omit<TokenAlertRule, 'id' | 'createdAt'>
): Promise<TokenAlertRule[]> {
  const current = await loadAlerts()
  const next: TokenAlertRule[] = [
    {
      ...rule,
      id: `${rule.symbol}-${Date.now()}`,
      createdAt: new Date().toISOString(),
    },
    ...current,
  ]
  await saveAlerts(next)
  return next
}

export async function deleteAlertRule(id: string): Promise<TokenAlertRule[]> {
  const current = await loadAlerts()
  const next = current.filter((a) => a.id !== id)
  await saveAlerts(next)
  return next
}
