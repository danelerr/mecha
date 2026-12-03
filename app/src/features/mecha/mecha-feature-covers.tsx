import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Chip } from 'heroui-native/chip'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { type Cover, explorerTx, mechaApi } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { ExternalLink, friendlyError, usd } from '@/features/mecha/ui/mecha-ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

type Status = { label: string; color: 'default' | 'success' | 'warning' | 'danger' | 'accent' }

function statusOf(c: Cover, nowMs: number): Status {
  if (c.resolved?.side === 'yes') return { label: 'Paid out', color: 'success' }
  if (c.resolved?.side === 'no') return { label: 'Expired, no touch', color: 'default' }
  if (c.touch) return { label: 'Touched: pays at expiry', color: 'success' }
  if (c.frozen?.reason === 'near-barrier') return { label: 'Price near the level', color: 'warning' }
  if (nowMs / 1000 >= c.endTs) return { label: 'Resolving', color: 'default' }
  return { label: 'Active', color: 'accent' }
}

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

function CoverCard({
  claimed,
  claiming,
  cover,
  nowMs,
  onClaim,
}: {
  claimed?: string
  claiming: boolean
  cover: Cover
  nowMs: number
  onClaim: () => void
}) {
  const status = statusOf(cover, nowMs)
  const lowest = cover.lowest
  return (
    <Card className="gap-2 p-4">
      <Card.Body className="gap-3">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text className="tabular-nums text-lg font-bold text-foreground">
            SOL ≤ {usd(cover.level)} {cover.mode === 'replay' ? '· replay' : `· ${cover.hours} h`}
          </Text>
          <Chip color={status.color} size="sm" variant="soft">
            {status.label}
          </Chip>
        </View>
        <Text className="tabular-nums text-foreground">
          Paid {cover.premium.toFixed(2)} mUSDC · pays {cover.payout} mUSDC
        </Text>
        {lowest ? (
          <Text className="tabular-nums text-sm text-muted">
            Lowest seen {usd(lowest.price)} (level {usd(cover.level)})
          </Text>
        ) : null}
        {cover.touch ? (
          <Text className="tabular-nums text-sm text-foreground">
            Touched {usd(cover.touch.price)} at {time(cover.touch.at)}. Source: {cover.touch.source}
          </Text>
        ) : null}
        {cover.frozen ? (
          <Text className="tabular-nums text-xs text-muted">
            The house stopped selling this cover at {usd(cover.frozen.price)} (
            {cover.frozen.reason === 'near-barrier' ? 'within 1.5% of the level' : 'before expiry'}).
          </Text>
        ) : null}
        <View className="flex-row flex-wrap gap-x-5 gap-y-3">
          <ExternalLink label="Buy transaction" url={cover.buyTx} />
          <ExternalLink label="Resolution transaction" url={cover.resolved?.tx} />
          <ExternalLink label="Market" url={`https://explorer.solana.com/address/${cover.market}?cluster=devnet`} />
        </View>
        {cover.resolved?.side === 'yes' && (claimed || (cover.traderYes ?? 0) > 0) ? (
          claimed ? (
            <View accessibilityLiveRegion="polite" className="gap-1">
              <Text className="text-success">Claimed {cover.payout} mUSDC.</Text>
              <ExternalLink label="View claim transaction" url={explorerTx(claimed)} />
            </View>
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
  const router = useRouter()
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
    onError: (e) => setError(friendlyError(e, 'claim the payout')),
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
      <View accessibilityLiveRegion="polite">
        {error ? <Text className="text-danger">{error}</Text> : null}
        {covers.error && !covers.data ? (
          <Text className="text-danger">{friendlyError(covers.error, 'load your covers')}</Text>
        ) : null}
      </View>
      {covers.data?.length === 0 ? (
        <View className="gap-3">
          <Text className="text-lg font-semibold text-foreground">No covers yet</Text>
          <Text className="text-muted">Covers you buy show up here with their status, the touch and the payout.</Text>
          <Button onPress={() => router.push('/cover' as Href)} variant="outline">
            <Button.Label>Open a cover</Button.Label>
          </Button>
        </View>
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
