import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'

import { type Candle, type Cover, explorerTx, landed, mechaApi, useChart, useCovers } from '@/features/mecha/data-access/mecha-api'
import { useSignAndSend } from '@/features/mecha/data-access/use-sign-and-send'
import {
  ActionButton,
  Glass,
  Screen,
  SolanaMark,
  Stat,
  StatusText,
  T,
  TextLink,
} from '@/features/mecha/ui/instrument'
import { clock, friendlyError, musdc, usd } from '@/features/mecha/ui/mecha-ui'
import { usePalette } from '@/features/mecha/ui/theme'
import { Sparkline } from '@/features/mecha/ui/sparkline'

// The keeper records "replay: <feed>, <ISO time of the recorded candle>" for a replay, or the live feed's name.
function touchDetail(touch: NonNullable<Cover['touch']>): { when: string; t: number; source: string } {
  const replay = /^replay: (.+), (\d{4}-\d\d-\d\dT[\d:.]+Z)$/.exec(touch.source)
  if (replay)
    return { when: `${replay[2]!.slice(11, 16)} UTC`, t: Date.parse(replay[2]!), source: `${replay[1]}, replayed` }
  return { when: clock(touch.at), t: touch.at, source: touch.source }
}

function left(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000))
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min left` : `${min} min left`
}

// The state in a word or two. "Ready to claim" until the payout is in the wallet.
function status(
  c: Cover,
  nowMs: number,
  claimed: boolean,
): { text: string; tone: 'violet' | 'liq' | 'up' } {
  if (c.resolved?.side === 'yes') {
    const unclaimed = !claimed && c.traderYes > 0
    return { text: unclaimed ? 'Ready to claim' : 'Paid out', tone: 'up' }
  }
  if (c.resolved?.side === 'no') return { text: 'Expired', tone: 'violet' }
  if (c.touch) return { text: 'Touched', tone: 'liq' }
  if (nowMs / 1000 >= c.endTs) return { text: 'Settling', tone: 'violet' }
  if (c.frozen?.reason === 'near-barrier') return { text: 'Near the level', tone: 'liq' }
  return { text: 'Covering', tone: 'violet' }
}

// The state as a sentence: what happened and what comes next.
function explain(c: Cover, nowMs: number, claimed: boolean): string {
  const level = c.level.toFixed(2)
  const pays = `${c.payout} mUSDC`
  const until = clock(c.endTs * 1000)
  if (c.resolved?.side === 'yes') {
    const hit = (c.touch?.price ?? c.level).toFixed(2)
    return !claimed && c.traderYes > 0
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

// How much of the window has gone by, eased between refreshes.
function TimeBar({ fraction }: { fraction: number }) {
  const C = usePalette()
  const w = useSharedValue(fraction)
  useEffect(() => {
    w.set(withTiming(fraction, { duration: 1000, easing: Easing.linear }))
  }, [fraction, w])
  const fill = useAnimatedStyle(() => ({ width: `${w.get() * 100}%` }))
  return (
    <View style={{ backgroundColor: C.surfaceSoft, borderRadius: 3, height: 6, overflow: 'hidden' }}>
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
  const C = usePalette()
  const done = claimed !== undefined
  const s = status(cover, nowMs, done)
  const touch = cover.touch ? touchDetail(cover.touch) : null
  const canClaim = cover.resolved?.side === 'yes' && (done || cover.traderYes > 0)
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
          <SolanaMark size={18} />
          <Text style={[T.strong, { color: C.text, flex: 1, fontVariant: ['tabular-nums'] }]}>
            Solana under {usd(cover.level)}
          </Text>
          <StatusText tone={s.tone}>{s.text}</StatusText>
        </View>

        <Text accessibilityLiveRegion="polite" style={[T.row, { color: C.text }]}>
          {explain(cover, nowMs, done)}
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
          <TextLink label="Purchase tx" url={cover.buyTx} />
          <TextLink label="Settlement tx" url={cover.resolved?.tx} />
          <TextLink label="Market account" url={`https://explorer.solana.com/address/${cover.market}?cluster=devnet`} />
        </View>

        {canClaim ? (
          done ? (
            <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
              <Text style={[T.row, { color: C.text }]}>Claimed {musdc(cover.payout)}.</Text>
              <TextLink label="View claim transaction" url={claimed && explorerTx(claimed)} />
            </View>
          ) : (
            <ActionButton
              disabled={claiming}
              label={claiming ? 'Claiming…' : `Claim ${musdc(cover.payout)}`}
              onPress={onClaim}
            />
          )
        ) : null}
      </Glass>
    </Animated.View>
  )
}

export function MechaFeatureCovers() {
  const C = usePalette()
  const { account, connect } = useMobileWallet()
  const signAndSend = useSignAndSend()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [claimed, setClaimed] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)

  const covers = useCovers(account?.address)
  const replayChart = useChart('replay')
  const liveChart = useChart('live', !!covers.data?.some((c) => c.mode === 'live'))

  const claim = useMutation({
    mutationFn: async (market: string) => {
      const { transaction } = await mechaApi.claim(market, account!.address)
      try {
        return { market, signature: await signAndSend(transaction) }
      } catch (e) {
        if (await landed(async () => (await mechaApi.cover(market)).traderYes === 0)) return { market, signature: '' }
        throw e
      }
    },
    onSuccess: ({ market, signature }) => {
      setClaimed((c) => ({ ...c, [market]: signature }))
      queryClient.invalidateQueries({ queryKey: ['covers'] })
    },
    onError: (e) => setError(friendlyError(e, 'claim the payout')),
  })

  const list = covers.data ?? []
  const paidOut = list.filter((c) => c.resolved?.side === 'yes').reduce((sum, c) => sum + c.payout, 0)
  const cost = list.reduce((sum, c) => sum + c.premium, 0)
  const net = paidOut - cost

  return (
    <Screen>
      {list.length ? (
        <Glass style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, paddingVertical: 24 }}>
          <View style={{ gap: 4 }}>
            <Text style={[T.body, { color: C.steel }]}>Paid out</Text>
            <Text style={[T.figure, { color: C.text, fontSize: 28, lineHeight: 34 }]}>{paidOut.toFixed(2)}</Text>
            <Text style={[T.label, { color: C.steel }]}>mUSDC, devnet</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[T.body, { color: C.steel }]}>Net</Text>
            <Text style={[T.figure, { color: net >= 0 ? C.up : C.liq, fontSize: 28, lineHeight: 34 }]}>
              {`${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(2)}`}
            </Text>
            <Text style={[T.label, { color: C.steel, fontVariant: ['tabular-nums'] }]}>Cost {cost.toFixed(2)}</Text>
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
          <ActionButton label="Connect wallet" onPress={() => connect().catch(() => undefined)} />
        </Glass>
      ) : covers.data && list.length === 0 ? (
        <Glass style={{ gap: 14 }}>
          <Text style={[T.body, { color: C.text }]}>No covers yet.</Text>
          <ActionButton label="Open a cover" onPress={() => router.push('/cover' as Href)} />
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
