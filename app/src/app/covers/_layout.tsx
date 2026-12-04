import { Stack } from 'expo-router/stack'

import { usePalette } from '@/features/mecha/ui/instrument'

// No navigation header: the screen draws Mecha's own top row.
export default function Layout() {
  const C = usePalette()
  return <Stack screenOptions={{ contentStyle: { backgroundColor: C.bg }, headerShown: false }} />
}
