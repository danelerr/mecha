import '../global.css'

import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs'
import { useEffect, useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { C, HAIRLINE, MOTION, T } from '@/features/mecha/ui/instrument'

// Two destinations. Wallet, settings and tools stay reachable as routes (the wallet from the top row) but
// are not tabs.
const TABS: Record<string, string> = { cover: 'Cover', covers: 'My covers' }
const INDICATOR = 24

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
  const visible = state.routes.filter((r) => r.name in TABS)
  const focusedIndex = visible.findIndex((r) => r.key === focusedKey)
  const [barWidth, setBarWidth] = useState(0)

  // A short bar under the chosen tab's label, sliding when the tab changes.
  const x = useSharedValue(-1)
  useEffect(() => {
    if (barWidth === 0 || focusedIndex < 0) return
    const tab = barWidth / visible.length
    const target = tab * focusedIndex + tab / 2 - INDICATOR / 2
    x.set(x.get() < 0 ? target : withTiming(target, MOTION.slide))
  }, [barWidth, focusedIndex, visible.length, x])
  const indicator = useAnimatedStyle(() => ({ opacity: x.get() < 0 ? 0 : 1, transform: [{ translateX: x.get() }] }))

  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
      style={{
        backgroundColor: C.bg,
        borderTopColor: C.rule,
        borderTopWidth: HAIRLINE,
        flexDirection: 'row',
        paddingBottom: insets.bottom,
      }}
    >
      {visible.map((route) => {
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
      <Animated.View
        pointerEvents="none"
        style={[
          { backgroundColor: C.text, height: 2, left: 0, position: 'absolute', top: 44, width: INDICATOR },
          indicator,
        ]}
      />
    </View>
  )
}
