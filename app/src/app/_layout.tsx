import '../global.css'

import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs'
import { Pressable, Text, View } from 'react-native'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { C, HAIRLINE, T } from '@/features/mecha/ui/instrument'

// Two destinations. Wallet, settings and tools stay reachable as routes (the wallet from the top row) but
// are not tabs.
const TABS: Record<string, string> = { cover: 'Cover', covers: 'My covers' }

export default function Layout() {
  return (
    <AppProviders>
      <Tabs
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: C.bg }, tabBarHideOnKeyboard: true }}
        tabBar={(props) => <MechaTabBar {...props} />}
      >
        <Tabs.Screen name="index" options={{ href: null }} />
        <Tabs.Screen name="cover" options={{ title: 'Cover' }} />
        <Tabs.Screen name="covers" options={{ title: 'My covers' }} />
        <Tabs.Screen name="wallet" options={{ href: null, title: 'Wallet' }} />
        <Tabs.Screen name="tools" options={{ href: null, title: 'Tools' }} />
        <Tabs.Screen name="settings" options={{ href: null, title: 'Settings' }} />
      </Tabs>
    </AppProviders>
  )
}

function MechaTabBar({ emitter, insets, navigateToTab, state }: BottomTabBarProps) {
  const focusedKey = state.routes[state.index]?.key
  return (
    <View
      accessibilityRole="tablist"
      style={{
        backgroundColor: C.bg,
        borderTopColor: C.rule,
        borderTopWidth: HAIRLINE,
        flexDirection: 'row',
        paddingBottom: insets.bottom,
      }}
    >
      {state.routes
        .filter((r) => r.name in TABS)
        .map((route) => {
          const focused = route.key === focusedKey
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
                if (!focused && !event.defaultPrevented) navigateToTab(route.key)
              }}
              style={{ alignItems: 'center', flex: 1, justifyContent: 'center', minHeight: 56 }}
            >
              <Text style={[T.row, { color: focused ? C.text : C.steel, fontWeight: focused ? '500' : '400' }]}>
                {TABS[route.name]}
              </Text>
            </Pressable>
          )
        })}
    </View>
  )
}
