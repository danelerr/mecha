import { Tabs } from 'expo-router/js-tabs'
import Ionicons from '@expo/vector-icons/Ionicons'
import * as SystemUI from 'expo-system-ui'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { MechaOnboarding, useOnboarding } from '@/features/mecha/mecha-onboarding'
import { usePalette } from '@/features/mecha/ui/theme'

export default function Layout() {
  return (
    <AppProviders>
      <Root />
    </AppProviders>
  )
}

function Root() {
  const C = usePalette()
  const { finish, seen } = useOnboarding()
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(C.bg).catch(() => undefined)
  }, [C.bg])

  return (
    <>
      {/* While the welcome is up, TalkBack must not reach the app behind it. */}
      <View importantForAccessibility={seen ? 'auto' : 'no-hide-descendants'} style={{ flex: 1 }}>
        <Tabs
          screenOptions={{
            headerShown: false,
            sceneStyle: { backgroundColor: C.bg },
            tabBarActiveTintColor: C.accent,
            tabBarHideOnKeyboard: true,
            tabBarInactiveTintColor: C.steel,
            tabBarStyle: {
              backgroundColor: C.tabBar,
              borderTopColor: C.glassEdge,
              borderTopWidth: StyleSheet.hairlineWidth,
              elevation: 0,
            },
          }}
        >
          <Tabs.Screen name="index" options={{ href: null }} />
          <Tabs.Screen
            name="cover"
            options={{
              title: 'Cover',
              tabBarIcon: ({ color, focused, size }) => (
                <Ionicons color={color as string} name={focused ? 'shield-checkmark' : 'shield-checkmark-outline'} size={size} />
              ),
            }}
          />
          <Tabs.Screen
            name="covers"
            options={{
              title: 'My covers',
              tabBarIcon: ({ color, focused, size }) => (
                <Ionicons color={color as string} name={focused ? 'albums' : 'albums-outline'} size={size} />
              ),
            }}
          />
        </Tabs>
      </View>
      {seen ? null : <MechaOnboarding onDone={finish} />}
    </>
  )
}
