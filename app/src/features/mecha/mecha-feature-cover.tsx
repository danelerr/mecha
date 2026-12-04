import Ionicons from '@expo/vector-icons/Ionicons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { explorerTx, mechaApi, type PhoenixPosition } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import {
  ActionButton,
  C,
  Chip,
  DataRow,
  Disclosure,
  Glass,
  LiveDot,
  Pills,
  Rule,
  Screen,
  SwapText,
  T,
  TextLink,
} from '@/features/mecha/ui/instrument'
import { friendlyError, musdc, pct, usd } from '@/features/mecha/ui/mecha-ui'
import { WickChart } from '@/features/mecha/ui/wick-chart'

// A 10x long opened on 3 Dec 2026 at 07:00 UTC, when SOL was 67.74, liquidates about 7.7% lower.
const DEMO_LEVERAGE_DISTANCE = 0.077
const WINDOWS = [4, 8, 24]
const PAYOUTS = [10, 20, 50]

type Source = 'replay' | 'phoenix'
type Result = { text: string; link?: string }

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// A numbered step heading: the screen is a three-step sequence, so the numbers carry its order.
function Step({ n, title }: { n: number; title: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, paddingTop: 28 }}>
      <View style={styles.stepNumber}>
        <Text style={[T.label, { color: C.violet, fontWeight: '700' }]}>{n}</Text>
      </View>
      <Text accessibilityRole="header" style={[T.title, { color: C.text }]}>
        {title}
      </Text>
    </View>
  )
}

// Plays the 3 Dec move again on the chart.
function PlayButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityLabel="Play the 3 Dec move again"
      accessibilityRole="button"
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.round, { opacity: pressed ? 0.7 : 1 }]}
    >
      <Ionicons color={C.violet} name="play" size={18} />
    </Pressable>
  )
}

export function MechaFeatureCover() {
  const wallet = useMobileWallet()
  const { client } = useAppCluster()
  const router = useRouter()
  const { account, connect } = wallet

  const [source, setSource] = useState<Source>('replay')
  const [phoenixWallet, setPhoenixWallet] = useState('')
  const [picked, setPicked] = useState<PhoenixPosition | null>(null)
  const [hours, setHours] = useState(8)
  const [payout, setPayout] = useState(20)
  const [pricingOpen, setPricingOpen] = useState(false)
  const [playKey, setPlayKey] = useState(0)
  const [result, setResult] = useState<Result | null>(null)

  const replays = useQuery({ queryKey: ['replays'], queryFn: mechaApi.replays })
  const chart = useQuery({
    queryKey: ['chart', source],
    queryFn: () => mechaApi.chart(source === 'replay' ? 'replay' : 'live'),
  })
  const phoenix = useMutation({ mutationFn: (authority: string) => mechaApi.phoenix(authority) })

  const replay = replays.data?.[0]
  const mark = source === 'replay' ? replay?.open : phoenix.data?.mark
  const entry = source === 'replay' ? replay?.open : picked?.entryPrice
  const liquidation =
    source === 'replay' ? replay && +(replay.open * (1 - DEMO_LEVERAGE_DISTANCE)).toFixed(2) : picked?.liquidationPrice
  const distance = mark && liquidation && picked?.side !== 'short' ? (mark - liquidation) / mark : undefined
  const effectiveHours = source === 'replay' ? 8 : hours

  const quote = useQuery({
    queryKey: ['quote', distance?.toFixed(4), effectiveHours, payout],
    queryFn: () => mechaApi.quote(distance!, effectiveHours, payout),
    enabled: !!distance && distance > 0 && distance < 0.5,
  })

  const buy = useMutation({
    mutationFn: async () => {
      if (!account || !distance) throw new Error('Connect a wallet and pick a position first.')
      const opened = await mechaApi.openCover({
        trader: account.address,
        distance,
        hours: effectiveHours,
        payout,
        mode: source === 'replay' ? 'replay' : 'live',
      })
      const signature = await signAndSendBase64({
        account,
        client,
        getTransactionSigner: wallet.getTransactionSigner,
        transaction: opened.transaction,
      })
      await mechaApi.reportBuy(opened.cover.market, signature).catch(() => undefined)
      return { cover: opened.cover, signature }
    },
    onSuccess: ({ cover, signature }) => {
      setResult({
        text: `Covered. You get ${musdc(cover.payout)} if SOL touches ${usd(cover.level)}.`,
        link: explorerTx(signature),
      })
      router.push('/covers' as Href)
    },
    onError: (e) => setResult({ text: friendlyError(e, 'open the cover') }),
  })

  const faucet = useMutation({
    mutationFn: () => mechaApi.faucet(account!.address),
    onSuccess: () => setResult({ text: 'Test mUSDC and devnet SOL sent to your wallet.' }),
    onError: (e) => setResult({ text: friendlyError(e, 'get test funds') }),
  })

  const connectWallet = () =>
    connect().catch((e: unknown) => {
      if (!/cancel/i.test(String(e))) setResult({ text: friendlyError(e, 'connect your wallet') })
    })

  const premium = quote.data?.premium

  // A cover still running, for the banner at the top. Shares its cache with My covers.
  const mine = useQuery({
    queryKey: ['covers', account?.address],
    queryFn: () => mechaApi.covers(account!.address),
    enabled: !!account,
    refetchInterval: 4_000,
  })
  const active = mine.data?.find(
    (c) => !c.resolved && (c.buyTx || (c.traderYes ?? 0) > 0) && c.endTs * 1000 > mine.dataUpdatedAt,
  )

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
          style={({ pressed }) => [styles.banner, { opacity: pressed ? 0.8 : 1 }]}
        >
          <LiveDot color={C.violet} />
          <Text style={[T.row, { color: C.text, flex: 1, fontWeight: '600' }]}>
            Covered until {clock(active.endTs * 1000)}. Pays {musdc(active.payout)} if SOL touches{' '}
            {active.level.toFixed(2)}.
          </Text>
          <Ionicons color={C.violet} name="chevron-forward" size={18} />
        </Pressable>
      ) : null}

      {/* The position, centred like the design's ticker header. */}
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 4 }}>
        <View style={styles.coin}>
          <Text style={[T.strong, { color: C.violet, fontWeight: '800' }]}>SOL</Text>
        </View>
        <Text style={[T.strong, { color: C.text, marginTop: 6 }]}>
          {source === 'replay' ? 'SOL 10x long' : picked ? `SOL ${picked.side}` : 'Your Phoenix position'}
        </Text>
        <SwapText style={[T.figure, { color: C.text }]} text={entry ? usd(entry) : '–'} />
        {entry && liquidation ? (
          <Text style={[T.body, { color: C.liq, fontVariant: ['tabular-nums'] }]}>
            Liquidates at {usd(liquidation)} ({pct((liquidation - entry) / entry, 1)})
          </Text>
        ) : null}
      </View>

      <Step n={1} title="Pick the position" />
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 }}>
        <Pills<Source>
          label="Position"
          onChange={(v) => {
            setSource(v)
            setResult(null)
          }}
          options={[
            { value: 'replay', label: '3 Dec replay' },
            { value: 'phoenix', label: 'Phoenix' },
          ]}
          value={source}
        />
        {source === 'replay' ? <PlayButton onPress={() => setPlayKey((k) => k + 1)} /> : null}
      </View>

      {source === 'phoenix' ? (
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
            style={[T.body, styles.field]}
            value={phoenixWallet}
          />
          <View style={{ flexDirection: 'row' }}>
            <ActionButton
              disabled={!phoenixWallet.trim() || phoenix.isPending}
              label={phoenix.isPending ? 'Reading Phoenix…' : 'Read positions'}
              onPress={() => {
                setPicked(null)
                phoenix.mutate(phoenixWallet.trim())
              }}
            />
          </View>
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
                  <View style={[styles.radio, { borderColor: selected ? C.violet : C.edge }]}>
                    {selected ? <View style={styles.radioDot} /> : null}
                  </View>
                  <Text style={[T.strong, { color: C.text, flex: 1 }]}>SOL {p.side}</Text>
                  <Chip tone="liq">{`Liquidation ${p.liquidationPrice.toFixed(2)}`}</Chip>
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
          <WickChart candles={chart.data.candles} entry={entry} level={liquidation} playKey={playKey} />
        </View>
      ) : null}

      <Step n={2} title="Choose what you get if it’s hit" />
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, paddingTop: 12 }}>
        <Pills<number>
          label="Payout in mUSDC"
          onChange={setPayout}
          options={PAYOUTS.map((p) => ({ value: p, label: String(p) }))}
          value={payout}
        />
        <Text style={[T.row, { color: C.steel }]}>mUSDC</Text>
      </View>
      {liquidation ? (
        <Text style={[T.row, { color: C.steel, paddingTop: 8 }]}>
          Paid if SOL touches <Text style={{ color: C.liq, fontWeight: '600' }}>{usd(liquidation)}</Text>, even if it
          recovers.
        </Text>
      ) : null}

      <Step n={3} title={`Cover ${effectiveHours} hours`} />
      {source === 'phoenix' ? (
        <View style={{ paddingTop: 12 }}>
          <Pills<number>
            label="Cover window"
            onChange={setHours}
            options={WINDOWS.map((h) => ({ value: h, label: `${h} h` }))}
            value={hours}
          />
        </View>
      ) : null}

      {/* The price, laid out like the design's portfolio card. */}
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

      <View style={{ flexDirection: 'row', paddingTop: 16 }}>
        <ActionButton disabled={action.disabled} label={action.label} onPress={action.onPress} />
      </View>
      {account ? (
        <View style={{ alignItems: 'center', paddingTop: 14 }}>
          <TextLink
            label={faucet.isPending ? 'Sending test tokens…' : 'Need test tokens? Get them free'}
            onPress={() => faucet.mutate()}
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
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: C.glassEdge,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  stepNumber: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
    borderColor: C.violet,
    borderRadius: 13,
    borderWidth: 1.5,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  coin: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    borderColor: C.glassEdge,
    borderRadius: 38,
    borderWidth: 1,
    height: 76,
    justifyContent: 'center',
    width: 76,
  },
  field: {
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    borderColor: C.edge,
    borderRadius: 16,
    borderWidth: 1,
    color: C.text,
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
  radioDot: { backgroundColor: C.violet, borderRadius: 5, height: 10, width: 10 },
  round: {
    alignItems: 'center',
    backgroundColor: C.glass,
    borderColor: C.glassEdge,
    borderRadius: 22,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
})
