import { Stack } from 'expo-router/stack'

import { C } from '@/features/mecha/ui/instrument'

// No navigation header: the screen draws Mecha's own top row.
export default function Layout() {
  return <Stack screenOptions={{ contentStyle: { backgroundColor: C.bg }, headerShown: false }} />
}
