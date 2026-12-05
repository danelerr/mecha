import '../global.css'

import { type BottomTabBarProps, Tabs } from 'expo-router/js-tabs'
import Ionicons from '@expo/vector-icons/Ionicons'
import { type ComponentProps, useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { AppProviders } from '@/features/core/data-access/app-providers'
import { MechaOnboarding, useOnboarding } from '@/features/mecha/mecha-onboarding'
import { MOTION, T, usePalette } from '@/features/mecha/ui/instrument'

// Two destinations. Wallet, settings and tools stay reachable as routes (the wallet from the top row) but
// are not tabs.
const TABS: Record<string, { label: string; icon: 'shield-checkmark' | 'albums' }> = {
  cover: { label: 'Cover', icon: 'shield-checkmark' },
  covers: { label: 'My covers', icon: 'albums' },
}

export default function Layout() {
  return (
    <AppProviders>
      <Root />
    </AppProviders>
  )
}

// The tabs, with the first-run story over them until it is finished or skipped.
function Root() {
  const C = usePalette()
  const { finish, seen } = useOnboarding()
  return (
    <>
      {/* While the welcome is up, TalkBack must not reach the app behind it. */}
      <View importantForAccessibility={seen ? 'auto' : 'no-hide-descendants'} style={{ flex: 1 }}>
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
      </View>
      {seen ? null : <MechaOnboarding onDone={finish} />}
    </>
  )
}

function MechaTabBar({ emitter, insets, navigateToTab, state }: BottomTabBarProps) {
  const C = usePalette()
  const focusedKey = state.routes[state.index]?.key
  const visible = state.routes.filter((r) => r.name in TABS)

  return (
    <View
      accessibilityRole="tablist"
      style={{
        backgroundColor: C.tabBar,
        borderTopColor: C.glassEdge,
        borderTopWidth: StyleSheet.hairlineWidth,
        flexDirection: 'row',
        paddingBottom: insets.bottom,
        paddingTop: 6,
      }}
    >
      {visible.map((route) => {
        const focused = route.key === focusedKey
        const tab = TABS[route.name]!
        return (
          <TabButton
            key={route.key}
            focused={focused}
            icon={focused ? tab.icon : (`${tab.icon}-outline` as const)}
            label={tab.label}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true })
              if (!focused && !event.defaultPrevented) navigateToTab(route.key)
            }}
          />
        )
      })}
    </View>
  )
}

// The icon lifts 2px when its tab is chosen.
function TabButton({
  focused,
  icon,
  label,
  onPress,
}: {
  focused: boolean
  icon: ComponentProps<typeof Ionicons>['name']
  label: string
  onPress: () => void
}) {
  const C = usePalette()
  const lift = useSharedValue(focused ? 1 : 0)
  useEffect(() => {
    lift.set(withTiming(focused ? 1 : 0, MOTION.slide))
  }, [focused, lift])
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * lift.get() }] }))
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      onPress={onPress}
      style={{ alignItems: 'center', flex: 1, gap: 2, justifyContent: 'center', minHeight: 56 }}
    >
      <Animated.View style={iconStyle}>
        <Ionicons color={focused ? C.accent : C.steel} name={icon} size={22} />
      </Animated.View>
      <Text style={[T.label, { color: focused ? C.accent : C.steel, fontWeight: focused ? '600' : '400' }]}>
        {label}
      </Text>
    </Pressable>
  )
}
