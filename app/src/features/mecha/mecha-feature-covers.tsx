import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { type Cover, explorerTx, mechaApi } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { DISPLAY, ExternalLink, friendlyError, musdc, usd } from '@/features/mecha/ui/mecha-ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

// The rail beside each cover repeats its state in color; the headline states it in words.
const RAIL = { paid: '#5FD39C', touched: '#5FD39C', near: '#FF6B6B', active: '#F5A524', done: '#5A5F94' } as const

// Space under an error, so it stands apart from the first cover.
const ERROR_SPACING = { marginBottom: 24 } as const

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const utcDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

// The keeper records "replay: <feed>, <ISO time of the recorded candle>" for a replay, or the live feed's name.
function touchLine(touch: NonNullable<Cover['touch']>): string {
  const replay = /^replay: (.+), (\d{4}-\d\d-\d\dT[\d:.]+Z)$/.exec(touch.source)
  if (replay) {
    const candle = new Date(replay[2]!)
    return `Touched ${usd(touch.price)} on the ${replay[2]!.slice(11, 16)} UTC candle of ${utcDay.format(candle)}, replayed from ${replay[1]}.`
  }
  return `Touched ${usd(touch.price)} at ${time(touch.at)}. Source: ${touch.source}.`
}

function headline(c: Cover, nowMs: number): { text: string; rail: string } {
  if (c.resolved?.side === 'yes') return { text: `Paid ${musdc(c.payout)}`, rail: RAIL.paid }
  if (c.resolved?.side === 'no') return { text: 'Expired without a touch', rail: RAIL.done }
  if (c.touch) return { text: `Touched, pays ${musdc(c.payout)} at expiry`, rail: RAIL.touched }
  if (nowMs / 1000 >= c.endTs) return { text: 'Settling', rail: RAIL.done }
  if (c.frozen?.reason === 'near-barrier') return { text: 'Price near your level', rail: RAIL.near }
  return { text: `Covering until ${time(c.endTs * 1000)}`, rail: RAIL.active }
}

function CoverRow({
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
  const h = headline(cover, nowMs)
  const canClaim = cover.resolved?.side === 'yes' && (claimed || (cover.traderYes ?? 0) > 0)
  return (
    <View className="flex-row gap-4">
      <View style={{ backgroundColor: h.rail, borderRadius: 2, width: 4 }} />
      <View className="flex-1 gap-2 py-1">
        <Text className="tabular-nums text-2xl text-foreground" style={DISPLAY}>
          {h.text}
        </Text>
        <Text className="tabular-nums text-base text-foreground">
          SOL under {usd(cover.level)}, {cover.mode === 'replay' ? '3 Dec replay' : `${cover.hours}-hour window`}. You
          paid {musdc(cover.premium, 2)}.
        </Text>
        {cover.touch ? (
          <Text className="tabular-nums text-sm leading-5 text-muted">{touchLine(cover.touch)}</Text>
        ) : cover.lowest ? (
          <Text className="tabular-nums text-sm text-muted">Lowest so far {usd(cover.lowest.price)}.</Text>
        ) : null}
        <View className="flex-row flex-wrap gap-x-5 gap-y-3 pt-1">
          <ExternalLink label="Buy transaction" url={cover.buyTx} />
          <ExternalLink label="Resolution" url={cover.resolved?.tx} />
          <ExternalLink label="Market" url={`https://explorer.solana.com/address/${cover.market}?cluster=devnet`} />
        </View>
        {canClaim ? (
          claimed ? (
            <View accessibilityLiveRegion="polite" className="gap-1 pt-2">
              <Text className="text-success">Claimed {musdc(cover.payout)}.</Text>
              <ExternalLink label="View claim transaction" url={explorerTx(claimed)} />
            </View>
          ) : (
            <View className="pt-2">
              <Button isDisabled={claiming} onPress={onClaim}>
                <Button.Label>{claiming ? 'Claiming…' : `Claim ${musdc(cover.payout)}`}</Button.Label>
              </Button>
            </View>
          )
        ) : null}
      </View>
    </View>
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
      {/* One child, so the page's gap never applies. The live region is rendered empty so later errors are
          announced, and it takes no room until it holds text. */}
      <View>
        <View accessibilityLiveRegion="polite">
          {error ? (
            <Text className="text-danger" style={ERROR_SPACING}>
              {error}
            </Text>
          ) : null}
          {covers.error && !covers.data ? (
            <Text className="text-danger" style={ERROR_SPACING}>
              {friendlyError(covers.error, 'load your covers')}
            </Text>
          ) : null}
        </View>
        <View className="gap-10">
          {covers.data?.length === 0 ? (
            <View className="gap-4">
              <Text className="text-3xl text-foreground" style={DISPLAY}>
                No covers yet
              </Text>
              <Text className="text-base text-muted">
                Covers you buy show up here with their status, the touch and the payout.
              </Text>
              <Button onPress={() => router.push('/cover' as Href)} variant="outline">
                <Button.Label>Open a cover</Button.Label>
              </Button>
            </View>
          ) : null}
          {covers.data?.map((c) => (
            <CoverRow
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
        </View>
      </View>
    </ShellUiPage>
  )
}
