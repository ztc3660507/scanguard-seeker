import { useEffect } from 'react'
import { Platform } from 'react-native'
import { NavigationBar } from 'expo-navigation-bar'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import 'react-native-reanimated'
import { AppProviders } from '@/components/app-providers'
import { useAppTheme, useBackgroundTheme } from '@/lib/theme'

function ThemedNavigator() {
  const { isDark, colors } = useAppTheme()
  const barStyle = isDark ? 'light' : 'dark'
  const navigationBarStyle = useBackgroundTheme().isDark ? 'light' : 'dark'

  useEffect(() => {
    if (Platform.OS === 'android') NavigationBar.setStyle(navigationBarStyle)
  }, [navigationBarStyle])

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
