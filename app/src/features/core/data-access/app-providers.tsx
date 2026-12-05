import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type AppIdentity, createSolanaDevnet, MobileWalletProvider } from '@wallet-ui/react-native-kit'
import { StatusBar } from 'expo-status-bar'
import type { ReactNode } from 'react'
import { GestureHandlerRootView } from 'react-native-gesture-handler'

import { initTheme } from '@/features/mecha/ui/theme'

const identity: AppIdentity = { name: 'Mecha', uri: 'https://github.com/danelerr/mecha' }
// Mecha runs on devnet only: the API builds devnet transactions.
const cluster = createSolanaDevnet()
const queryClient = new QueryClient()
initTheme()

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <QueryClientProvider client={queryClient}>
        <MobileWalletProvider cluster={cluster} identity={identity}>
          {children}
          <StatusBar style="auto" />
        </MobileWalletProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  )
}
