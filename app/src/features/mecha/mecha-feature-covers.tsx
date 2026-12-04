import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { type Candle, type Cover, explorerTx, mechaApi } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { ActionButton, C, Chip, Glass, LiveDot, Screen, Stat, T, TextLink } from '@/features/mecha/ui/instrument'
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

// The state in a word or two, as a chip. Red only where the price is at the liquidation level; green once it
// pays. A cover that resolved YES reads "Ready to claim" until the payout is in the wallet.
function status(
  c: Cover,
  nowMs: number,
  claimed: boolean,
): { text: string; tone: 'violet' | 'liq' | 'up'; live: boolean } {
  if (c.resolved?.side === 'yes') {
    const unclaimed = !claimed && (c.traderYes ?? 0) > 0
    return { text: unclaimed ? 'Ready to claim' : 'Paid out', tone: 'up', live: false }
  }
  if (c.resolved?.side === 'no') return { text: 'Expired', tone: 'violet', live: false }
  if (c.touch) return { text: 'Touched', tone: 'liq', live: true }
  if (nowMs / 1000 >= c.endTs) return { text: 'Settling', tone: 'violet', live: true }
  if (c.frozen?.reason === 'near-barrier') return { text: 'Near the level', tone: 'liq', live: true }
  return { text: 'Covering', tone: 'violet', live: true }
}

// The same state as one plain sentence: what has happened and what happens next.
function explain(c: Cover, nowMs: number, claimed: boolean): string {
  const level = c.level.toFixed(2)
  const pays = `${c.payout} mUSDC`
  const until = time(c.endTs * 1000)
  if (c.resolved?.side === 'yes') {
    const hit = (c.touch?.price ?? c.level).toFixed(2)
    return !claimed && (c.traderYes ?? 0) > 0
      ? `SOL touched ${hit}, so the cover pays ${pays}. Claim it below.`
      : `SOL touched ${hit}. The ${pays} are in your wallet.`
  }
  if (c.resolved?.side === 'no') return `SOL never touched ${level}. The cover expired; it cost ${musdc(c.premium, 2)}.`
  if (c.touch) {
    const at = touchDetail(c.touch).when
    return `SOL touched ${c.touch.price.toFixed(2)} at ${at}. You can claim ${pays} when the cover ends at ${until}.`
  }
  if (nowMs / 1000 >= c.endTs) return `The cover ended at ${until}. Settling it on Solana…`
  if (c.frozen?.reason === 'near-barrier') return `SOL is close to ${level}. If it touches before ${until}, you get ${pays}.`
  return `If SOL touches ${level} before ${until}, you get ${pays}, even if it recovers.`
}

// How much of the window has gone by, eased between the four-second refreshes.
function TimeBar({ fraction }: { fraction: number }) {
  const w = useSharedValue(fraction)
  useEffect(() => {
    w.set(withTiming(fraction, { duration: 1000, easing: Easing.linear }))
  }, [fraction, w])
  const fill = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }))
  return (
    <View style={{ backgroundColor: 'rgba(255, 255, 255, 0.8)', borderRadius: 3, height: 6, overflow: 'hidden' }}>
      <Animated.View style={[{ backgroundColor: C.violet, borderRadius: 3, height: 6 }, fill]} />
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
  const s = status(cover, nowMs, !!claimed)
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
    >
      <Glass style={{ gap: 14 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <View style={styles.coin}>
            <Text style={{ color: C.violet, fontSize: 10, fontWeight: '800' }}>SOL</Text>
          </View>
          <Text style={[T.strong, { color: C.text, flex: 1, fontVariant: ['tabular-nums'] }]}>
            SOL under {cover.level.toFixed(2)}
          </Text>
          <Chip tone={s.tone}>
            {s.live ? <LiveDot color={s.tone === 'liq' ? C.liq : C.violet} /> : null}
            <Text
              style={[
                T.label,
                { color: s.tone === 'liq' ? C.liq : s.tone === 'up' ? C.up : C.violet, fontWeight: '600' },
              ]}
            >
              {s.text}
            </Text>
          </Chip>
        </View>

        <Text accessibilityLiveRegion="polite" style={[T.row, { color: C.text }]}>
          {explain(cover, nowMs, !!claimed)}
        </Text>

        {candles ? (
          <Sparkline
            candles={candles}
            height={64}
            level={cover.level}
            touch={touch && cover.touch ? { t: touch.t, price: cover.touch.price } : undefined}
          />
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stat label="Cost" value={cover.premium.toFixed(2)} />
          <Stat label="Payout" value={String(cover.payout)} />
          {cover.touch ? (
            <Stat label="Touch" note={touch?.when} tone="liq" value={cover.touch.price.toFixed(2)} />
          ) : cover.lowest ? (
            <Stat label="Lowest" value={cover.lowest.price.toFixed(2)} />
          ) : (
            <View />
          )}
        </View>

        {active ? (
          <View style={{ gap: 6 }}>
            <TimeBar fraction={elapsed} />
            <Text style={[T.label, { color: C.steel, fontVariant: ['tabular-nums'] }]}>
              {left(cover.endTs * 1000 - nowMs)}
            </Text>
          </View>
        ) : null}

        {touch ? <Text style={[T.label, { color: C.steel }]}>Source: {touch.source}</Text> : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}>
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
            <View style={{ flexDirection: 'row' }}>
              <ActionButton
                disabled={claiming}
                label={claiming ? 'Claiming…' : `Claim ${musdc(cover.payout)}`}
                onPress={onClaim}
              />
            </View>
          )
        ) : null}
      </Glass>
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

  // Only covers that were bought: one opened but never signed has nothing to pay (the API filters too).
  const list = (covers.data ?? []).filter((c) => c.buyTx || (c.traderYes ?? 0) > 0)
  const paidOut = list.filter((c) => c.resolved?.side === 'yes').reduce((sum, c) => sum + c.payout, 0)
  const cost = list.reduce((sum, c) => sum + c.premium, 0)
  const net = paidOut - cost

  return (
    <Screen>
      {/* The total, laid out like the design's portfolio card, once there is something to total. */}
      {list.length ? (
        <Glass style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingVertical: 24 }}>
          <View style={{ gap: 4 }}>
            <Text style={[T.body, { color: C.steel }]}>Paid out</Text>
            <Text style={[T.figure, { color: C.text, fontSize: 28, lineHeight: 34 }]}>{paidOut.toFixed(2)}</Text>
            <Text style={[T.label, { color: C.steel }]}>mUSDC, devnet</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Text style={[T.body, { color: C.steel }]}>Cost</Text>
            {list.length ? (
              <Chip tone={net >= 0 ? 'up' : 'liq'}>{`Net ${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(2)}`}</Chip>
            ) : null}
            <Text style={[T.strong, { color: C.text, fontVariant: ['tabular-nums'] }]}>{cost.toFixed(2)}</Text>
          </View>
        </Glass>
      ) : null}

      <View
        style={{
          alignItems: 'baseline',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingBottom: 14,
          paddingTop: 24,
        }}
      >
        <Text accessibilityRole="header" style={[T.page, { color: C.text }]}>
          My covers
        </Text>
        <Text style={[T.label, { color: C.steel }]}>{list.length ? `${list.length}` : ''}</Text>
      </View>

      <View accessibilityLiveRegion="polite">
        {error ? <Text style={[T.row, { color: C.text, paddingBottom: 12 }]}>{error}</Text> : null}
        {covers.error && !covers.data ? (
          <Text style={[T.row, { color: C.text, paddingBottom: 12 }]}>
            {friendlyError(covers.error, 'load your covers')}
          </Text>
        ) : null}
      </View>

      {!account ? (
        <Glass style={{ gap: 14 }}>
          <Text style={[T.body, { color: C.text }]}>Connect the wallet you bought covers with.</Text>
          <View style={{ flexDirection: 'row' }}>
            <ActionButton label="Connect wallet" onPress={() => connect().catch(() => undefined)} />
          </View>
        </Glass>
      ) : covers.data && list.length === 0 ? (
        <Glass style={{ gap: 14 }}>
          <Text style={[T.body, { color: C.text }]}>No covers yet.</Text>
          <View style={{ flexDirection: 'row' }}>
            <ActionButton label="Open a cover" onPress={() => router.push('/cover' as Href)} />
          </View>
        </Glass>
      ) : null}

      <View style={{ gap: 14 }}>
        {list.map((c, i) => (
          <CoverRow
            key={c.market}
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
        ))}
      </View>
    </Screen>
  )
}

const styles = StyleSheet.create({
  coin: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
    borderColor: C.glassEdge,
    borderRadius: 14,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
})
