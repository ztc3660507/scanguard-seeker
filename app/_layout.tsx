import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'
import { NavigationBar } from 'expo-navigation-bar'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useAppTheme } from '@/lib/theme'

function ThemedNavigator() {
  const { isDark, colors } = useAppTheme()
  const barStyle = isDark ? 'light' : 'dark'
  const mounted = useRef(false)

  useEffect(() => {
    if (Platform.OS !== 'android') return
    if (!mounted.current) {
      mounted.current = true
      NavigationBar.setStyle(barStyle)
      return
    }
    // Defer WindowManager nav-bar restyle until after the circular theme reveal finishes
    // so Android does not trigger a mid-animation DecorView relayout stutter.
    const timer = setTimeout(() => {
      NavigationBar.setStyle(barStyle)
    }, 680)
    return () => clearTimeout(timer)
  }, [barStyle])

  return (
    <>
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.canvas } }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
      </Stack>
      <StatusBar style={barStyle} />
    </>
  )
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProviders>
        <ThemedNavigator />
      </AppProviders>
    </GestureHandlerRootView>
  )
}
