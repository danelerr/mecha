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
  Disclosure,
  Glass,
  Screen,
  SolanaMark,
  Stat,
  StatusText,
  T,
  TextLink,
} from '@/features/mecha/ui/instrument'
import { friendlyError, musdc, usd } from '@/features/mecha/ui/mecha-ui'
import { usePalette } from '@/features/mecha/ui/theme'
import { Sparkline } from '@/features/mecha/ui/sparkline'

const utc = (ms: number) => `${new Date(ms).toISOString().slice(11, 16)} UTC`
// Rounded up to the cent, as the buy button shows it, so the price reads the same before and after the buy.
const paid = (premium: number) => (Math.ceil(premium * 100) / 100).toFixed(2)

// The keeper records "replay: <feed>, <ISO time of the recorded candle>" for a replay, or the live feed's name.
function touchDetail(touch: NonNullable<Cover['touch']>): { when: string; t: number; source: string } {
  const replay = /^replay: (.+), (\d{4}-\d\d-\d\dT[\d:.]+Z)$/.exec(touch.source)
  if (replay) return { when: utc(Date.parse(replay[2]!)), t: Date.parse(replay[2]!), source: `${replay[1]}, replayed` }
  return { when: utc(touch.at), t: touch.at, source: touch.source }
}

function left(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000))
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min left` : `${min} min left`
}

// One clock per cover: a replay runs on 3 Dec's clock (UTC), sped up; a live cover on today's (UTC).
function clockOf(c: Cover, nowMs: number, candles?: Candle[]) {
  if (c.mode !== 'replay' || !candles || candles.length < 2) return { now: utc(nowMs), end: utc(c.endTs * 1000), at: nowMs }
  const step = candles[1]!.t - candles[0]!.t
  const start = candles[0]!.t
  const span = candles[candles.length - 1]!.t + step - start
  const progress = Math.min(1, Math.max(0, (nowMs - c.createdAt) / ((c.playEndsAt ?? c.endTs * 1000) - c.createdAt)))
  return { now: utc(start + progress * span), end: utc(start + span), at: start + progress * span }
}

// The state in a word or two. "Ready to claim" until the payout is in the wallet.
function status(c: Cover, nowMs: number, claimed: boolean): { text: string; tone: 'violet' | 'liq' | 'up' } {
  if (c.resolved?.side === 'yes') return { text: !claimed && c.traderYes > 0 ? 'Ready to claim' : 'Claimed', tone: 'up' }
  if (c.resolved?.side === 'no') return { text: 'Expired', tone: 'violet' }
  if (c.touch) return { text: 'Touched', tone: 'liq' }
  if (nowMs / 1000 >= c.endTs) return { text: 'Confirming', tone: 'violet' }
  if (c.frozen?.reason === 'near-barrier') return { text: 'Near liquidation', tone: 'liq' }
  return { text: 'Active', tone: 'violet' }
}

// The state as a sentence: what happened and what comes next.
function explain(c: Cover, nowMs: number, claimed: boolean, end: string): string {
  const level = usd(c.level)
  const pays = musdc(c.payout)
  if (c.resolved?.side === 'yes') {
    const hit = usd(c.touch?.price ?? c.level)
    return !claimed && c.traderYes > 0
      ? `You won ${pays}. Claim it to move it to your wallet.`
      : `SOL touched ${hit}. The ${pays} are in your wallet.`
  }
  if (c.resolved?.side === 'no') return `SOL stayed above ${level}. No payout; the cover cost ${paid(c.premium)} mUSDC.`
  if (c.touch) {
    return `SOL touched ${usd(c.touch.price)} at ${touchDetail(c.touch).when}. Your ${pays} unlock when the cover ends at ${end}.`
  }
  if (nowMs / 1000 >= c.endTs) return 'The cover ended. Confirming the result on Solana…'
  if (c.frozen?.reason === 'near-barrier') return `SOL is close to ${level}. If it touches before ${end}, you get ${pays}.`
  return `If SOL touches ${level} before ${end}, you get ${pays}, even if it bounces back.`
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
  const [detailsOpen, setDetailsOpen] = useState(false)
  const done = claimed !== undefined
  const s = status(cover, nowMs, done)
  const touch = cover.touch ? touchDetail(cover.touch) : null
  const canClaim = cover.resolved?.side === 'yes' && (done || cover.traderYes > 0)
  const active = !cover.resolved && nowMs / 1000 < cover.endTs
  const clockNow = clockOf(cover, nowMs, candles)
  const elapsed = Math.min(1, Math.max(0, (nowMs - cover.createdAt) / (cover.endTs * 1000 - cover.createdAt)))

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
            SOL at {usd(cover.level)} or lower
          </Text>
          <StatusText tone={s.tone}>{s.text}</StatusText>
        </View>

        <Text accessibilityLiveRegion="polite" style={[T.row, { color: C.text }]}>
          {explain(cover, nowMs, done, clockNow.end)}
        </Text>

        {canClaim ? (
          done ? (
            <View accessibilityLiveRegion="polite" style={{ gap: 8 }}>
              <Text style={[T.row, { color: C.text }]}>Claimed {musdc(cover.payout)}.</Text>
              <TextLink label="View claim transaction" url={claimed && explorerTx(claimed)} />
            </View>
          ) : (
            <View style={{ gap: 6 }}>
              <ActionButton
                disabled={claiming}
                label={claiming ? 'Approve in your wallet…' : `Claim ${musdc(cover.payout)}`}
                onPress={onClaim}
              />
              <Text style={[T.label, { color: C.steel, textAlign: 'center' }]}>Your wallet will ask you to approve.</Text>
            </View>
          )
        ) : null}

        {candles ? (
          <Sparkline
            candles={candles}
            height={64}
            level={cover.level}
            touch={touch && cover.touch ? { t: touch.t, price: cover.touch.price } : undefined}
            until={cover.mode === 'replay' && active ? clockNow.at : undefined}
          />
        ) : null}

        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Stat label="You paid" note="mUSDC" value={paid(cover.premium)} />
          <Stat label="Payout" note="mUSDC" value={String(cover.payout)} />
          {cover.touch ? (
            <Stat label="Touched" note={touch?.when} tone="liq" value={cover.touch.price.toFixed(2)} />
          ) : cover.lowest ? (
            <Stat label="Lowest so far" note={`needs ${cover.level.toFixed(2)}`} value={cover.lowest.price.toFixed(2)} />
          ) : (
            <View />
          )}
        </View>

        {active ? (
          <View style={{ gap: 6 }}>
            <TimeBar fraction={elapsed} />
            <Text style={[T.label, { color: C.steel, fontVariant: ['tabular-nums'] }]}>
              {cover.mode === 'replay' ? `Replay at ${clockNow.now} · ` : ''}
              {left(cover.endTs * 1000 - nowMs)}
            </Text>
          </View>
        ) : null}

        <Disclosure label="Details" onToggle={() => setDetailsOpen((o) => !o)} open={detailsOpen}>
          {detailsOpen ? (
            <View style={{ gap: 10, paddingBottom: 4 }}>
              <Text style={[T.label, { color: C.steel }]}>
                Market on pm-AMM: SOL at {usd(cover.level)} or lower before {clockNow.end}.
                {touch ? ` Touch source: ${touch.source}.` : ''}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}>
                <TextLink label="Purchase" url={cover.buyTx} />
                <TextLink label="Touch, on chain" url={cover.touch?.tx} />
                <TextLink label="Settlement" url={cover.resolved?.tx} />
                <TextLink label="Market" url={`https://explorer.solana.com/address/${cover.market}?cluster=devnet`} />
              </View>
            </View>
          ) : null}
        </Disclosure>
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
      const paid = async () => (await mechaApi.cover(market)).traderYes === 0
      let signature = ''
      try {
        signature = await signAndSend(transaction)
      } catch (e) {
        if (await landed(paid)) return { market, signature }
        throw e
      }
      // The wallet returns a signature once it sends. It counts as claimed only when the chain shows it.
      if (!(await landed(paid, 20))) throw new Error('did not land on chain')
      return { market, signature }
    },
    onSuccess: ({ market, signature }) => {
      setClaimed((c) => ({ ...c, [market]: signature }))
      queryClient.invalidateQueries({ queryKey: ['covers'] })
    },
    onError: (e) => setError(friendlyError(e, 'claim the payout')),
  })

  const list = covers.data ?? []
  const resolved = list.filter((c) => c.resolved)
  const won = resolved.filter((c) => c.resolved?.side === 'yes').reduce((sum, c) => sum + c.payout, 0)
  const spent = resolved.reduce((sum, c) => sum + c.premium, 0)
  const net = won - spent

  return (
    <Screen>
      <View
        style={{
          alignItems: 'baseline',
          flexDirection: 'row',
          justifyContent: 'space-between',
          paddingBottom: 14,
          paddingTop: 4,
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
          <Text style={[T.body, { color: C.text }]}>No covers yet. The 3 Dec replay takes about 7 minutes.</Text>
          <ActionButton label="Buy a cover" onPress={() => router.push('/cover' as Href)} />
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

      {resolved.length ? (
        <Glass style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
          <Stat label="Payouts won" note="mUSDC" value={won.toFixed(2)} />
          <Stat label="Paid for covers" note="mUSDC" value={spent.toFixed(2)} />
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text style={[T.label, { color: C.steel }]}>Net</Text>
            <Text style={[T.stat, { color: net >= 0 ? C.up : C.liq }]}>{`${net >= 0 ? '+' : '−'}${Math.abs(net).toFixed(2)}`}</Text>
            <Text style={[T.label, { color: C.steel }]}>finished covers</Text>
          </View>
        </Glass>
      ) : null}
    </Screen>
  )
}
