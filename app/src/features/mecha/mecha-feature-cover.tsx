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
  Screen,
  SolanaMark,
  SwapText,
  StatusText,
  T,
  TextLink,
} from '@/features/mecha/ui/instrument'
import { friendlyError, musdc, pct, usd } from '@/features/mecha/ui/mecha-ui'
import { usePalette } from '@/features/mecha/ui/theme'
import { WickChart } from '@/features/mecha/ui/wick-chart'

// A 10x long opened on 3 Dec 2026 at 07:00 UTC, when SOL was 67.74, liquidates about 7.7% lower.
const DEMO_LEVERAGE_DISTANCE = 0.077
const WINDOWS = [4, 8, 24]
const PAYOUTS = [10, 20, 50]

type Source = 'replay' | 'live'
type Result = { text: string; link?: string }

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
  const [rulesOpen, setRulesOpen] = useState(false)
  const [playKey, setPlayKey] = useState(0)
  const [result, setResult] = useState<Result | null>(null)

  const chart = useChart(source)
  const phoenix = useMutation({
    mutationFn: (authority: string) => mechaApi.phoenix(authority),
    // Phoenix keeps one position per market, so there is at most one SOL position to pick.
    onSuccess: (data) => setPicked(data.positions.find((p) => p.symbol === 'SOL') ?? null),
  })
  // The wallet connected here is the one a trader uses on Phoenix, so it is read without typing an address.
  const readPhoenix = (authority: string) => {
    setPhoenixWallet(authority)
    setPicked(null)
    phoenix.mutate(authority)
  }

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
      const bought = async () => (await mechaApi.cover(market)).traderYes > 0
      let signature: string | undefined
      try {
        signature = await signAndSend(opened.transaction)
      } catch (e) {
        if (!(await landed(bought))) throw e
      }
      if (signature && !(await landed(bought, 20))) throw new Error('did not land on chain')
      await mechaApi.reportBuy(market, signature).catch(() => undefined)
      return { cover: opened.cover, signature }
    },
    onSuccess: ({ cover, signature }) => {
      setResult({
        text: `Covered: you get ${musdc(cover.payout)} if SOL touches ${usd(cover.level)}.`,
        link: signature ? explorerTx(signature) : undefined,
      })
      router.push('/covers' as Href)
    },
    onError: (e) => setResult({ text: friendlyError(e, 'open the cover') }),
  })

  const faucet = useMutation({
    mutationFn: () => mechaApi.faucet(account!.address),
    onSuccess: () => setResult({ text: 'Free test mUSDC sent to your wallet.' }),
    onError: (e) => setResult({ text: friendlyError(e, 'get test mUSDC') }),
  })

  const connectWallet = () =>
    connect().catch((e: unknown) => {
      if (!/cancel/i.test(String(e))) setResult({ text: friendlyError(e, 'connect your wallet') })
    })

  // Shown rounded up to the cent, so the price on screen is never under the price charged.
  const premium = quote.data && Math.ceil(quote.data.premium * 100) / 100

  // A cover still running, for the banner at the top.
  const mine = useCovers(account?.address)
  const active = mine.data?.find((c) => !c.resolved && c.endTs * 1000 > mine.dataUpdatedAt)

  const action = !account
    ? { label: 'Connect wallet', onPress: connectWallet, disabled: false }
    : buy.isPending
      ? { label: 'Confirm in your wallet…', onPress: () => undefined, disabled: true }
      : {
          label: premium ? `Buy cover for ${musdc(premium, 2)}` : 'Buy cover',
          onPress: () => buy.mutate(),
          disabled: !quote.data,
        }
  const window = source === 'replay' ? 'the next 8 hours' : `the next ${hours} hours`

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
            Active cover: pays {musdc(active.payout)} if SOL touches {usd(active.level)}.
          </Text>
          <Ionicons color={C.accent} name="chevron-forward" size={18} />
        </Pressable>
      ) : null}

      <Text accessibilityRole="header" style={[T.page, { color: C.text }]}>
        Get paid if SOL touches your liquidation price
      </Text>

      <View style={{ paddingTop: 16 }}>
        <Pills<Source>
          label="Position to cover"
          onChange={(v) => {
            setSource(v)
            setResult(null)
            if (v === 'live' && account && !phoenixWallet) readPhoenix(account.address)
          }}
          options={[
            { value: 'replay', label: '3 Dec replay' },
            { value: 'live', label: 'My Phoenix position' },
          ]}
          value={source}
        />
      </View>

      {source === 'live' ? (
        <Glass style={{ gap: 12, marginTop: 16 }}>
          <Text nativeID="phoenix-wallet-label" style={[T.row, { color: C.steel }]}>
            Your wallet address on Phoenix, a Solana perps exchange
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
            label={phoenix.isPending ? 'Reading Phoenix…' : 'Read my positions'}
            onPress={() => readPhoenix(phoenixWallet.trim())}
          />
          {account && phoenixWallet.trim() !== account.address ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => readPhoenix(account.address)}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={[T.row, { color: C.accent, fontWeight: '600' }]}>Use my connected wallet</Text>
            </Pressable>
          ) : null}
          <Text style={[T.label, { color: C.steel }]}>
            {account && phoenixWallet.trim() === account.address ? 'Your connected wallet. ' : ''}Read-only, from
            Phoenix on mainnet. Nothing is signed.
          </Text>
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
                  <Text style={[T.strong, { color: C.text, flex: 1 }]}>SOL {p.side}</Text>
                  <StatusText tone="liq">{`Liquidation ${usd(p.liquidationPrice)}`}</StatusText>
                </Pressable>
              )
            })}
          {phoenix.data && !phoenix.data.positions.some((p) => p.symbol === 'SOL') ? (
            <Text style={[T.row, { color: C.text }]}>
              No SOL position on this Phoenix account. Open one on Phoenix, or use the replay.
            </Text>
          ) : null}
          {picked?.side === 'short' ? (
            <Text style={[T.row, { color: C.text }]}>Only longs can be covered for now.</Text>
          ) : null}
        </Glass>
      ) : null}

      {entry && liquidation ? (
        <View style={{ gap: 4, paddingTop: 20 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <SolanaMark size={20} />
            <Text style={[T.strong, { color: C.text }]}>
              {source === 'replay' ? 'SOL · 10x long · 3 Dec, 07:00 UTC' : `SOL · ${picked?.side} · from Phoenix`}
            </Text>
          </View>
          <Text style={[T.row, { color: C.text, fontVariant: ['tabular-nums'] }]}>
            Entry {usd(entry)} · liquidation{' '}
            <Text style={{ color: C.liq, fontWeight: '600' }}>
              {usd(liquidation)} ({pct((liquidation - entry) / entry, 1)})
            </Text>
          </Text>
          <Text style={[T.label, { color: C.steel }]}>
            Liquidation: at that price the exchange closes the trade and the margin is lost.
          </Text>
        </View>
      ) : null}

      {liquidation ? (
        <Glass style={{ gap: 12, marginTop: 16 }}>
          <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={[T.row, { color: C.steel }]}>You pay now</Text>
              <SwapText
                style={[T.figure, { color: premium ? C.text : C.steel, fontSize: 28, lineHeight: 34 }]}
                text={premium ? premium.toFixed(2) : quote.isFetching ? '…' : '–'}
              />
              <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 2 }}>
              <Text style={[T.row, { color: C.steel }]}>You get if it touches</Text>
              <SwapText style={[T.figure, { color: C.text, fontSize: 28, lineHeight: 34 }]} text={String(payout)} />
              <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
            </View>
          </View>
          <Text style={[T.row, { color: C.text }]}>
            Paid if SOL touches <Text style={{ color: C.liq, fontWeight: '600' }}>{usd(liquidation)}</Text> in {window}
            , even if it bounces back. If it doesn’t, you lose the {premium ? premium.toFixed(2) : 'price'}.
          </Text>
          {source === 'replay' ? (
            <Text style={[T.label, { color: C.steel }]}>
              Replay: 8 hours play out in about 7 minutes.
            </Text>
          ) : null}
          {quote.error ? (
            <Text style={[T.row, { color: C.text }]}>{friendlyError(quote.error, 'price the cover')}</Text>
          ) : null}
          <Pills<number>
            label="Payout in mUSDC"
            onChange={setPayout}
            options={PAYOUTS.map((p) => ({ value: p, label: `Get ${p}` }))}
            value={payout}
          />
          {source === 'live' ? (
            <Pills<number>
              label="Cover window"
              onChange={setHours}
              options={WINDOWS.map((h) => ({ value: h, label: `${h} h` }))}
              value={hours}
            />
          ) : null}
        </Glass>
      ) : null}

      <View style={{ paddingTop: 16 }}>
        <ActionButton disabled={action.disabled} label={action.label} onPress={action.onPress} />
      </View>
      {account ? (
        <Pressable
          accessibilityRole="button"
          disabled={faucet.isPending}
          hitSlop={8}
          onPress={() => faucet.mutate()}
          style={({ pressed }) => ({ alignItems: 'center', opacity: pressed ? 0.6 : 1, paddingTop: 14 })}
        >
          <Text style={[T.row, { color: C.accent, fontWeight: '600' }]}>
            {faucet.isPending ? 'Sending free test mUSDC…' : 'Need test mUSDC? Get it free'}
          </Text>
        </Pressable>
      ) : null}

      {liquidation ? (
        <View style={{ paddingTop: 12 }}>
        <Disclosure
          disabled={!quote.data}
          label="How the price is set"
          onToggle={() => setPricingOpen((o) => !o)}
          open={pricingOpen}
        >
          {pricingOpen && quote.data ? (
            <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)}>
              <DataRow label="How often this happened, past year" value={pct(quote.data.baseProbability)} />
              <DataRow label="This week’s volatility vs the year" value={`×${quote.data.volRatio.toFixed(2)}`} />
              <DataRow label={`Estimated chance it touches in ${effectiveHours} h`} value={pct(quote.data.fairProbability)} />
              <DataRow label="With Mecha’s margin" value={pct(quote.data.quotedProbability)} />
              <DataRow label="You pay, on the pool’s curve with its 2% fee" value={pct(quote.data.premium / quote.data.payout)} />
            </Animated.View>
          ) : null}
        </Disclosure>
        <Disclosure label="Rules" onToggle={() => setRulesOpen((o) => !o)} open={rulesOpen}>
          {rulesOpen ? (
            <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(150)} style={{ gap: 8 }}>
              <Text style={[T.row, { color: C.text }]}>
                Trigger: {source === 'replay' ? 'the replayed 1-minute lows of SOL on Binance' : 'the SOL mark price on Phoenix, checked every second'}.
              </Text>
              <Text style={[T.row, { color: C.text }]}>
                Your payout is held in an on-chain market (pm-AMM) and you claim it in your wallet when the window ends.
              </Text>
              <Text style={[T.row, { color: C.text }]}>
                Resolved by Mecha's program on Solana after the window ends: YES if the keeper recorded a touch, NO otherwise.
              </Text>
              <Text style={[T.row, { color: C.text }]}>
                It pays on the price, not on your account: adding margin, funding or cross-margin can move your real liquidation.
              </Text>
            </Animated.View>
          ) : null}
        </Disclosure>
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

      {chart.data && (source === 'replay' || picked) ? (
        <>
          <Text accessibilityRole="header" style={[T.strong, { color: C.text, paddingTop: 32 }]}>
            {source === 'replay' ? 'What happened on 3 Dec' : 'SOL, last 24 hours'}
          </Text>
          <View style={{ paddingTop: 12 }}>
            <WickChart
              candles={chart.data.candles}
              entry={entry}
              level={liquidation}
              onPlay={source === 'replay' ? () => setPlayKey((k) => k + 1) : undefined}
              payout={payout}
              playKey={playKey}
            />
          </View>
        </>
      ) : null}

      <Text style={[T.label, { color: C.steel, paddingTop: 20, textAlign: 'center' }]}>
        mUSDC is test money on Solana devnet: nothing here is real.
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
