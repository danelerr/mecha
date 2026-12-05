import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'

import { explorerTx, landed, mechaApi, type PhoenixPosition, useChart, useCovers } from '@/features/mecha/data-access/mecha-api'
import { useSignAndSend } from '@/features/mecha/data-access/use-sign-and-send'
import {
  ActionButton,
  CONTROL_R,
  DataRow,
  Disclosure,
  Glass,
  Pills,
  Rule,
  Screen,
  SolanaMark,
  SwapText,
  StatusText,
  T,
  TextLink,
} from '@/features/mecha/ui/instrument'
import { clock, friendlyError, musdc, pct, usd } from '@/features/mecha/ui/mecha-ui'
import { usePalette } from '@/features/mecha/ui/theme'
import { WickChart } from '@/features/mecha/ui/wick-chart'

// A 10x long opened on 3 Dec 2026 at 07:00 UTC, when SOL was 67.74, liquidates about 7.7% lower.
const DEMO_LEVERAGE_DISTANCE = 0.077
const WINDOWS = [4, 8, 24]
const PAYOUTS = [10, 20, 50]

type Source = 'replay' | 'live'
type Result = { text: string; link?: string }

function Section({ title }: { title: string }) {
  const C = usePalette()
  return (
    <Text accessibilityRole="header" style={[T.strong, { color: C.text, paddingTop: 28 }]}>
      {title}
    </Text>
  )
}

export function MechaFeatureCover() {
  const C = usePalette()
  const signAndSend = useSignAndSend()
  const router = useRouter()
  const { account, connect } = useMobileWallet()

  const [source, setSource] = useState<Source>('replay')
  const [phoenixWallet, setPhoenixWallet] = useState('')
  const [picked, setPicked] = useState<PhoenixPosition | null>(null)
  const [hours, setHours] = useState(8)
  const [payout, setPayout] = useState(20)
  const [pricingOpen, setPricingOpen] = useState(false)
  const [playKey, setPlayKey] = useState(0)
  const [result, setResult] = useState<Result | null>(null)

  const chart = useChart(source)
  const phoenix = useMutation({ mutationFn: (authority: string) => mechaApi.phoenix(authority) })

  const replayOpen = source === 'replay' ? chart.data?.candles[0]?.o : undefined
  const mark = source === 'replay' ? replayOpen : phoenix.data?.mark
  const entry = source === 'replay' ? replayOpen : picked?.entryPrice
  const liquidation =
    source === 'replay' ? replayOpen && +(replayOpen * (1 - DEMO_LEVERAGE_DISTANCE)).toFixed(2) : picked?.liquidationPrice
  const distance = mark && liquidation && picked?.side !== 'short' ? (mark - liquidation) / mark : undefined
  const effectiveHours = source === 'replay' ? 8 : hours

  const quote = useQuery({
    queryKey: ['quote', source, distance?.toFixed(4), effectiveHours, payout],
    queryFn: () => mechaApi.quote(distance!, effectiveHours, payout, source),
    enabled: !!distance && distance > 0 && distance < 0.5,
  })

  const buy = useMutation({
    mutationFn: async () => {
      if (!account || !distance) throw new Error('Connect a wallet and pick a position first.')
      const opened = await mechaApi.openCover({
        trader: account.address,
        distance,
        level: source === 'live' ? liquidation : undefined,
        hours: effectiveHours,
        payout,
        mode: source,
      })
      const market = opened.cover.market
      let signature: string | undefined
      try {
        signature = await signAndSend(opened.transaction)
      } catch (e) {
        if (!(await landed(async () => (await mechaApi.cover(market)).traderYes > 0))) throw e
      }
      await mechaApi.reportBuy(market, signature).catch(() => undefined)
      return { cover: opened.cover, signature }
    },
    onSuccess: ({ cover, signature }) => {
      setResult({
        text: `Covered. You get ${musdc(cover.payout)} if SOL touches ${usd(cover.level)}.`,
        link: signature ? explorerTx(signature) : undefined,
      })
      router.push('/covers' as Href)
    },
    onError: (e) => setResult({ text: friendlyError(e, 'open the cover') }),
  })

  const faucet = useMutation({
    mutationFn: () => mechaApi.faucet(account!.address),
    onSuccess: () => setResult({ text: 'Test tokens sent to your wallet.' }),
    onError: (e) => setResult({ text: friendlyError(e, 'get test tokens') }),
  })

  const connectWallet = () =>
    connect().catch((e: unknown) => {
      if (!/cancel/i.test(String(e))) setResult({ text: friendlyError(e, 'connect your wallet') })
    })

  const premium = quote.data?.premium

  // A cover still running, for the banner at the top.
  const mine = useCovers(account?.address)
  const active = mine.data?.find((c) => !c.resolved && c.endTs * 1000 > mine.dataUpdatedAt)

  const action = !account
    ? { label: 'Connect wallet to cover', onPress: connectWallet, disabled: false }
    : buy.isPending
      ? { label: 'Opening the cover…', onPress: () => undefined, disabled: true }
      : {
          label: premium ? `Cover ${effectiveHours} hours for ${musdc(premium, 2)}` : 'Cover',
          onPress: () => buy.mutate(),
          disabled: !quote.data,
        }

  return (
    <Screen>
      {active ? (
        <Pressable
          accessibilityHint="Opens My covers"
          accessibilityRole="button"
          onPress={() => router.push('/covers' as Href)}
          style={({ pressed }) => [
            styles.banner,
            { backgroundColor: C.surfaceSoft, borderColor: C.glassEdge, opacity: pressed ? 0.8 : 1 },
          ]}
        >
          <Text style={[T.row, { color: C.text, flex: 1, fontWeight: '600' }]}>
            Covered until {clock(active.endTs * 1000)}. Pays {musdc(active.payout)} if SOL touches{' '}
            {active.level.toFixed(2)}.
          </Text>
          <Ionicons color={C.accent} name="chevron-forward" size={18} />
        </Pressable>
      ) : null}

      <View style={{ gap: 2, paddingTop: 4 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <SolanaMark size={20} />
          <Text style={[T.strong, { color: C.text }]}>
            {source === 'replay'
              ? 'Solana (SOL) · 10x long'
              : picked
                ? `Solana (SOL) · ${picked.side}`
                : 'Your Phoenix position'}
          </Text>
        </View>
        <Text style={[T.label, { color: C.steel }]}>
          {source === 'replay' ? 'Replay of 3 Dec: entry at 07:00 UTC' : picked ? 'Entry price, from Phoenix' : ' '}
        </Text>
        <SwapText style={[T.figure, { color: C.text, marginTop: 8 }]} text={entry ? usd(entry) : '–'} />
        {entry && liquidation ? (
          <Text style={[T.row, { color: C.liq, fontVariant: ['tabular-nums'], fontWeight: '600' }]}>
            Liquidates at {usd(liquidation)} ({pct((liquidation - entry) / entry, 1)})
          </Text>
        ) : null}
      </View>

      <Section title="Position" />
      <View style={{ paddingTop: 12 }}>
        <Pills<Source>
          label="Position"
          onChange={(v) => {
            setSource(v)
            setResult(null)
          }}
          options={[
            { value: 'replay', label: '3 Dec replay' },
            { value: 'live', label: 'Phoenix' },
          ]}
          value={source}
        />
      </View>

      {source === 'live' ? (
        <Glass style={{ gap: 12, marginTop: 20 }}>
          <Text nativeID="phoenix-wallet-label" style={[T.row, { color: C.steel }]}>
            Phoenix wallet address
          </Text>
          <TextInput
            accessibilityLabel="Phoenix wallet address"
            accessibilityLabelledBy="phoenix-wallet-label"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setPhoenixWallet}
            placeholder="e.g. BdHBxJjFrR8Ra6wQ…"
            placeholderTextColor={C.steel}
            style={[T.body, styles.field, { backgroundColor: C.surfaceSoft, borderColor: C.edge, color: C.text }]}
            value={phoenixWallet}
          />
          <ActionButton
            disabled={!phoenixWallet.trim() || phoenix.isPending}
            label={phoenix.isPending ? 'Reading Phoenix…' : 'Read positions'}
            onPress={() => {
              setPicked(null)
              phoenix.mutate(phoenixWallet.trim())
            }}
          />
          <Text style={[T.label, { color: C.steel }]}>Read-only, from Phoenix on mainnet. Nothing is signed.</Text>
          <View accessibilityLiveRegion="polite">
            {phoenix.error ? (
              <Text style={[T.row, { color: C.text }]}>{friendlyError(phoenix.error, 'read the positions')}</Text>
            ) : null}
          </View>
          {phoenix.data?.positions
            .filter((p) => p.symbol === 'SOL')
            .map((p) => {
              const selected = picked?.symbol === p.symbol
              return (
                <Pressable
                  key={p.symbol}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setPicked(p)}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52 }}
                >
                  <View style={[styles.radio, { borderColor: selected ? C.accent : C.edge }]}>
                    {selected ? <View style={[styles.radioDot, { backgroundColor: C.accent }]} /> : null}
                  </View>
                  <Text style={[T.strong, { color: C.text, flex: 1 }]}>Solana (SOL) {p.side}</Text>
                  <StatusText tone="liq">{`Liquidation ${p.liquidationPrice.toFixed(2)}`}</StatusText>
                </Pressable>
              )
            })}
          {phoenix.data && !phoenix.data.positions.some((p) => p.symbol === 'SOL') ? (
            <Text style={[T.row, { color: C.text }]}>
              No SOL position on this Phoenix account. Open one on Phoenix, or use the replay.
            </Text>
          ) : null}
          {picked?.side === 'short' ? (
            <Text style={[T.row, { color: C.text }]}>
              Shorts are not covered yet: Mecha covers a fall to a long’s liquidation price.
            </Text>
          ) : null}
        </Glass>
      ) : null}

      {chart.data && (source === 'replay' || picked) ? (
        <View style={{ paddingTop: 20 }}>
          <WickChart
            candles={chart.data.candles}
            entry={entry}
            level={liquidation}
            onPlay={source === 'replay' ? () => setPlayKey((k) => k + 1) : undefined}
            payout={payout}
            playKey={playKey}
          />
        </View>
      ) : null}

      <Section title="Payout (mUSDC)" />
      <View style={{ paddingTop: 12 }}>
        <Pills<number>
          label="Payout in mUSDC"
          onChange={setPayout}
          options={PAYOUTS.map((p) => ({ value: p, label: String(p) }))}
          value={payout}
        />
      </View>
      {liquidation ? (
        <Text style={[T.row, { color: C.steel, paddingTop: 8 }]}>
          Paid if SOL touches <Text style={{ color: C.liq, fontWeight: '600' }}>{usd(liquidation)}</Text>, even if it
          recovers.
        </Text>
      ) : null}

      <Section title="Cover window" />
      {source === 'replay' ? (
        <Text style={[T.row, { color: C.steel, paddingTop: 8 }]}>
          In the replay, the 8 hours of 3 Dec play out in about 7 minutes.
        </Text>
      ) : null}
      {source === 'live' ? (
        <View style={{ paddingTop: 12 }}>
          <Pills<number>
            label="Cover window"
            onChange={setHours}
            options={WINDOWS.map((h) => ({ value: h, label: `${h} h` }))}
            value={hours}
          />
        </View>
      ) : null}

      <Glass style={{ gap: 12, marginTop: 12 }}>
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ gap: 2 }}>
            <Text style={[T.row, { color: C.steel }]}>You pay</Text>
            <SwapText
              style={[T.figure, { color: premium ? C.text : C.steel, fontSize: 28, lineHeight: 34 }]}
              text={premium ? premium.toFixed(2) : quote.isFetching ? '…' : '–'}
            />
            <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text style={[T.row, { color: C.steel }]}>You get</Text>
            <SwapText style={[T.figure, { color: C.text, fontSize: 28, lineHeight: 34 }]} text={String(payout)} />
            <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
          </View>
        </View>
        {quote.error ? (
          <Text style={[T.row, { color: C.text }]}>{friendlyError(quote.error, 'price the cover')}</Text>
        ) : null}
        <Rule />
        <Disclosure
          disabled={!quote.data}
          label="How the price is set"
          onToggle={() => setPricingOpen((o) => !o)}
          open={pricingOpen}
        >
          {pricingOpen && quote.data ? (
            <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
              <DataRow label={`Chance of a touch in ${effectiveHours} h`} value={pct(quote.data.quotedProbability)} />
              <DataRow label="Touch rate, last 365 days" value={pct(quote.data.baseProbability)} />
              <DataRow label="Volatility, week vs year" value={`×${quote.data.volRatio.toFixed(2)}`} />
              <DataRow label="Pool price" value={pct(quote.data.premium / quote.data.payout)} />
            </Animated.View>
          ) : null}
        </Disclosure>
      </Glass>

      <View style={{ paddingTop: 16 }}>
        <ActionButton disabled={action.disabled} label={action.label} onPress={action.onPress} />
      </View>
      {account ? (
        <View style={{ paddingTop: 10 }}>
          <ActionButton
            disabled={faucet.isPending}
            label={faucet.isPending ? 'Sending test tokens…' : 'Get test tokens'}
            onPress={() => faucet.mutate()}
            secondary
          />
        </View>
      ) : null}

      <View accessibilityLiveRegion="polite">
        {result ? (
          <View style={{ gap: 8, paddingTop: 16 }}>
            <Text style={[T.row, { color: C.text }]}>{result.text}</Text>
            <TextLink label="View transaction" url={result.link} />
          </View>
        ) : null}
      </View>

      <Text style={[T.label, { color: C.steel, paddingTop: 20, textAlign: 'center' }]}>
        Pays on a price touch, not on your account. Devnet, test tokens.
      </Text>
    </Screen>
  )
}

const styles = StyleSheet.create({
  banner: {
    alignItems: 'center',
    borderRadius: CONTROL_R,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  field: {
    borderRadius: CONTROL_R,
    borderWidth: 1,
    minHeight: 52,
    paddingHorizontal: 16,
  },
  radio: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },
  radioDot: { borderRadius: 5, height: 10, width: 10 },
})
