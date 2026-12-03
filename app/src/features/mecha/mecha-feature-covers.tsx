import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { type Cover, explorerTx, mechaApi } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import { formatError } from '@/features/wallet/util/format-error'

type Status = { label: string; color: 'default' | 'success' | 'warning' | 'danger' | 'accent' }

function statusOf(c: Cover, nowMs: number): Status {
  if (c.resolved?.side === 'yes') return { label: 'Paid out', color: 'success' }
  if (c.resolved?.side === 'no') return { label: 'Expired, no touch', color: 'default' }
  if (c.touch) return { label: 'Touched: pays at expiry', color: 'success' }
  if (c.frozen?.reason === 'near-barrier') return { label: 'Price near the level', color: 'warning' }
  if (nowMs / 1000 >= c.endTs) return { label: 'Resolving', color: 'default' }
  return { label: 'Active', color: 'accent' }
}

const usd = (x: number) => `$${x.toFixed(2)}`
const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function Link({ label, url }: { label: string; url?: string | null }) {
  if (!url) return null
  return (
    <Pressable onPress={() => Linking.openURL(url)}>
      <Text className="text-sm text-blue-600">{label}</Text>
    </Pressable>
  )
}

function CoverCard({
  cover,
  nowMs,
  onClaim,
  claiming,
  claimed,
}: {
  cover: Cover
  nowMs: number
  onClaim: () => void
  claiming: boolean
  claimed?: string
}) {
  const status = statusOf(cover, nowMs)
  const lowest = cover.lowest
  return (
    <Card className="gap-2 p-4">
      <Card.Body className="gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-lg font-bold text-black dark:text-white">
            SOL ≤ {usd(cover.level)} {cover.mode === 'replay' ? '· replay' : `· ${cover.hours} h`}
          </Text>
          <Chip color={status.color} size="sm" variant="soft">
            {status.label}
          </Chip>
        </View>
        <Text className="text-gray-600 dark:text-gray-300">
          Paid {cover.premium.toFixed(2)} mUSDC · pays {cover.payout} mUSDC
        </Text>
        {lowest ? (
          <Text className="text-sm text-gray-500 dark:text-gray-400">
            Lowest seen {usd(lowest.price)} (level {usd(cover.level)})
          </Text>
        ) : null}
        {cover.touch ? (
          <Text className="text-sm text-black dark:text-white">
            Touched {usd(cover.touch.price)} at {time(cover.touch.at)}. Source: {cover.touch.source}
          </Text>
        ) : null}
        {cover.frozen ? (
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            The house stopped selling this cover at {usd(cover.frozen.price)} (
            {cover.frozen.reason === 'near-barrier' ? 'within 1.5% of the level' : 'before expiry'}).
          </Text>
        ) : null}
        <View className="flex-row flex-wrap gap-4">
          <Link label="Buy tx" url={cover.buyTx} />
          <Link label="Resolution tx" url={cover.resolved?.tx} />
          <Link label="Market" url={`https://explorer.solana.com/address/${cover.market}?cluster=devnet`} />
        </View>
        {cover.resolved?.side === 'yes' && (claimed || (cover.traderYes ?? 0) > 0) ? (
          claimed ? (
            <Link label={`Claimed ${cover.payout} mUSDC · view transaction`} url={explorerTx(claimed)} />
          ) : (
            <Button isDisabled={claiming} onPress={onClaim}>
              <Button.Label>{claiming ? 'Claiming…' : `Claim ${cover.payout} mUSDC`}</Button.Label>
            </Button>
          )
        ) : null}
      </Card.Body>
    </Card>
  )
}

export function MechaFeatureCovers() {
  const wallet = useMobileWallet()
  const { client } = useAppCluster()
  const { account, connect } = wallet
  const queryClient = useQueryClient()
  const [claimed, setClaimed] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const covers = useQuery({
    queryKey: ['covers', account?.address],
    queryFn: () => mechaApi.covers(account!.address),
    enabled: !!account,
    refetchInterval: 4_000,
  })

  const claim = useMutation({
    mutationFn: async (market: string) => {
      const { transaction } = await mechaApi.claim(market, account!.address)
      const signature = await signAndSendBase64({
        account: account!,
        client,
        getTransactionSigner: wallet.getTransactionSigner,
        transaction,
      })
      return { market, signature }
    },
    onSuccess: ({ market, signature }) => {
      setClaimed((c) => ({ ...c, [market]: signature }))
      queryClient.invalidateQueries({ queryKey: ['covers'] })
    },
    onError: (e) => setError(formatError(e)),
  })

  if (!account) {
    return (
      <ShellUiPage centered>
        <WalletUiConnectButton connect={connect} size="lg">
          Connect Wallet
        </WalletUiConnectButton>
      </ShellUiPage>
    )
  }

  return (
    <ShellUiPage>
      {error ? <Text className="text-red-600">{error}</Text> : null}
      {covers.data?.length === 0 ? (
        <Text className="text-gray-500">No covers yet. Open one from the Cover tab.</Text>
      ) : null}
      {covers.data?.map((c) => (
        <CoverCard
          key={c.market}
          claimed={claimed[c.market]}
          claiming={claim.isPending && claim.variables === c.market}
          cover={c}
          nowMs={covers.dataUpdatedAt}
          onClaim={() => {
            setError(null)
            claim.mutate(c.market)
          }}
        />
      ))}
    </ShellUiPage>
  )
}
