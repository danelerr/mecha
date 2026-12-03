import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { Fragment, useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { type Candle, type Cover, explorerTx, mechaApi } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { ActionButton, C, LiveDot, Rule, Screen, Stat, T, TextLink } from '@/features/mecha/ui/instrument'
import { friendlyError, musdc } from '@/features/mecha/ui/mecha-ui'
import { Sparkline } from '@/features/mecha/ui/sparkline'

const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// The keeper records "replay: <feed>, <ISO time of the recorded candle>" for a replay, or the live feed's name.
function touchDetail(touch: NonNullable<Cover['touch']>): { when: string; t: number; source: string } {
  const replay = /^replay: (.+), (\d{4}-\d\d-\d\dT[\d:.]+Z)$/.exec(touch.source)
  if (replay)
    return { when: `${replay[2]!.slice(11, 16)} UTC`, t: Date.parse(replay[2]!), source: `${replay[1]}, replayed` }
  return { when: time(touch.at), t: touch.at, source: touch.source }
}

function left(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000))
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min left` : `${min} min left`
}

// The state in one word. Red only where the price is at the liquidation level. Live states carry a dot.
function status(c: Cover, nowMs: number): { text: string; color: string; live: boolean } {
  if (c.resolved?.side === 'yes') return { text: 'Paid out', color: C.text, live: false }
  if (c.resolved?.side === 'no') return { text: 'Expired', color: C.steel, live: false }
  if (c.touch) return { text: 'Touched', color: C.liq, live: true }
  if (nowMs / 1000 >= c.endTs) return { text: 'Settling', color: C.steel, live: true }
  if (c.frozen?.reason === 'near-barrier') return { text: 'Near the level', color: C.liq, live: true }
  return { text: 'Covering', color: C.text, live: true }
}

// How much of the window has gone by, eased between the four-second refreshes.
function TimeBar({ fraction }: { fraction: number }) {
  const w = useSharedValue(fraction)
  useEffect(() => {
    w.set(withTiming(fraction, { duration: 1000, easing: Easing.linear }))
  }, [fraction, w])
  const fill = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }))
  return (
    <View style={{ backgroundColor: C.rule, height: 2 }}>
      <Animated.View style={[{ backgroundColor: C.text, height: 2 }, fill]} />
    </View>
  )
}

function CoverRow({
  candles,
  claimed,
  claiming,
  cover,
  index,
  nowMs,
  onClaim,
}: {
  candles?: Candle[]
  claimed?: string
  claiming: boolean
  cover: Cover
  index: number
  nowMs: number
  onClaim: () => void
}) {
  const s = status(cover, nowMs)
  const touch = cover.touch ? touchDetail(cover.touch) : null
  const canClaim = cover.resolved?.side === 'yes' && (claimed || (cover.traderYes ?? 0) > 0)
  const active = !cover.resolved && nowMs / 1000 < cover.endTs
  const span = cover.endTs * 1000 - cover.createdAt
  const elapsed = Math.min(1, Math.max(0, (nowMs - cover.createdAt) / span))

  return (
    <Animated.View
      entering={FadeInDown.delay(index * 100)
        .duration(300)
        .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })}
      style={{ gap: 14 }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[T.strong, { color: C.text, fontVariant: ['tabular-nums'] }]}>
          SOL under {cover.level.toFixed(2)}
        </Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          {s.live ? <LiveDot color={s.color} /> : null}
          <Text style={[T.row, { color: s.color, fontWeight: '500' }]}>{s.text}</Text>
        </View>
      </View>

      {candles ? (
        <View style={{ gap: 4 }}>
          <Sparkline
            candles={candles}
            level={cover.level}
            touch={touch && cover.touch ? { t: touch.t, price: cover.touch.price } : undefined}
          />
          {touch ? <Text style={[T.label, { color: C.steel, textAlign: 'right' }]}>{touch.source}</Text> : null}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 28 }}>
        <Stat label="Cost" value={cover.premium.toFixed(2)} />
        <Stat label="Payout" value={String(cover.payout)} />
        {cover.touch ? (
          <Stat label="Touch" note={touch?.when} tone="liq" value={cover.touch.price.toFixed(2)} />
        ) : cover.lowest ? (
          <Stat label="Lowest" value={cover.lowest.price.toFixed(2)} />
        ) : null}
      </View>

      {active ? (
        <View style={{ gap: 6 }}>
          <TimeBar fraction={elapsed} />
          <Text style={[T.label, { color: C.steel, fontVariant: ['tabular-nums'] }]}>
            {left(cover.endTs * 1000 - nowMs)}
          </Text>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 24 }}>
        {/* The API stores these as Solana Explorer links already. */}
        <TextLink label="Buy" url={cover.buyTx} />
        <TextLink label="Resolution" url={cover.resolved?.tx} />
        <TextLink label="Market" url={`https://explorer.solana.com/address/${cover.market}?cluster=devnet`} />
      </View>

      {canClaim ? (
        claimed ? (
          <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
            <Text style={[T.row, { color: C.text }]}>Claimed {musdc(cover.payout)}.</Text>
            <TextLink label="View claim transaction" url={explorerTx(claimed)} />
          </View>
        ) : (
          <ActionButton
            disabled={claiming}
            label={claiming ? 'Claiming…' : `Claim ${musdc(cover.payout)}`}
            onPress={onClaim}
          />
        )
      ) : null}
    </Animated.View>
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
  // The same price data the Cover screen charts, shared through the query cache.
  const hasLive = !!covers.data?.some((c) => c.mode === 'live')
  const replayChart = useQuery({ queryKey: ['chart', 'replay'], queryFn: () => mechaApi.chart('replay') })
  const liveChart = useQuery({
    queryKey: ['chart', 'phoenix'],
    queryFn: () => mechaApi.chart('live'),
    enabled: hasLive,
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

  return (
    <Screen>
      <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between', paddingTop: 24 }}>
        <Text accessibilityRole="header" style={[T.page, { color: C.text }]}>
          My covers
        </Text>
        <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
      </View>

      <View accessibilityLiveRegion="polite">
        {error ? <Text style={[T.row, { color: C.text, paddingTop: 16 }]}>{error}</Text> : null}
        {covers.error && !covers.data ? (
          <Text style={[T.row, { color: C.text, paddingTop: 16 }]}>
            {friendlyError(covers.error, 'load your covers')}
          </Text>
        ) : null}
      </View>

      {!account ? (
        <View style={{ gap: 16, paddingTop: 24 }}>
          <Text style={[T.body, { color: C.text }]}>Connect the wallet you bought covers with.</Text>
          <ActionButton label="Connect wallet" onPress={() => connect().catch(() => undefined)} />
        </View>
      ) : covers.data?.length === 0 ? (
        <View style={{ gap: 16, paddingTop: 24 }}>
          <Text style={[T.body, { color: C.text }]}>No covers yet.</Text>
          <ActionButton label="Open a cover" onPress={() => router.push('/cover' as Href)} secondary />
        </View>
      ) : null}

      {covers.data?.map((c, i) => (
        <Fragment key={c.market}>
          <Rule spacing={i === 0 ? 20 : 28} />
          <CoverRow
            candles={(c.mode === 'replay' ? replayChart.data : liveChart.data)?.candles}
            claimed={claimed[c.market]}
            claiming={claim.isPending && claim.variables === c.market}
            cover={c}
            index={i}
            nowMs={covers.dataUpdatedAt}
            onClaim={() => {
              setError(null)
              claim.mutate(c.market)
            }}
          />
        </Fragment>
      ))}
    </Screen>
  )
}
