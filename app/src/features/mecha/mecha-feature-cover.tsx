import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, Text, TextInput, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { explorerTx, mechaApi, type PhoenixPosition } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import {
  ActionButton,
  C,
  DataRow,
  HAIRLINE,
  Rule,
  Screen,
  Stat,
  Stepper,
  T,
  TabRow,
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

const utc = (iso: string) => iso.slice(11, 16)
const Divider = () => <View style={{ backgroundColor: C.rule, height: HAIRLINE }} />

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
  const [result, setResult] = useState<Result | null>(null)
  const [openedAt] = useState(() => Date.now())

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

  const endsAt = new Date(openedAt + effectiveHours * 3_600_000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
  const premium = quote.data?.premium

  const action = !account
    ? { label: 'Connect wallet to cover', onPress: connectWallet, disabled: false }
    : buy.isPending
      ? { label: 'Opening the cover…', onPress: () => undefined, disabled: true }
      : {
          label: premium ? `Cover for ${musdc(premium, 2)}` : 'Cover',
          onPress: () => buy.mutate(),
          disabled: !quote.data,
        }

  return (
    <Screen>
      <TabRow<Source>
        label="Position"
        onChange={(v) => {
          setSource(v)
          setResult(null)
        }}
        options={[
          { value: 'replay', label: '3 Dec replay' },
          { value: 'phoenix', label: 'My Phoenix position' },
        ]}
        value={source}
      />

      {source === 'phoenix' ? (
        <View style={{ gap: 12, paddingTop: 24 }}>
          <Text nativeID="phoenix-wallet-label" style={[T.label, { color: C.steel }]}>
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
            style={[
              T.body,
              {
                borderColor: C.edge,
                borderRadius: 6,
                borderWidth: 1,
                color: C.text,
                minHeight: 52,
                paddingHorizontal: 14,
              },
            ]}
            value={phoenixWallet}
          />
          <ActionButton
            disabled={!phoenixWallet.trim() || phoenix.isPending}
            label={phoenix.isPending ? 'Reading Phoenix…' : 'Read positions'}
            onPress={() => {
              setPicked(null)
              phoenix.mutate(phoenixWallet.trim())
            }}
            secondary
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
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 56 }}
                >
                  <View
                    style={{
                      alignItems: 'center',
                      borderColor: selected ? C.text : C.edge,
                      borderRadius: 10,
                      borderWidth: 1.5,
                      height: 20,
                      justifyContent: 'center',
                      width: 20,
                    }}
                  >
                    {selected ? (
                      <View style={{ backgroundColor: C.text, borderRadius: 5, height: 10, width: 10 }} />
                    ) : null}
                  </View>
                  <Text style={[T.strong, { color: C.text, flex: 1 }]}>SOL {p.side}</Text>
                  <Text style={[T.row, { color: C.liq, fontVariant: ['tabular-nums'] }]}>
                    Liquidation {p.liquidationPrice.toFixed(2)}
                  </Text>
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
        </View>
      ) : null}

      {(source === 'replay' && replay) || (source === 'phoenix' && picked) ? (
        <View style={{ gap: 16, paddingTop: 24 }}>
          <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[T.title, { color: C.text }]}>
              {source === 'replay' ? 'SOL 10x long' : `SOL ${picked!.side}`}
            </Text>
            <Text style={[T.label, { color: C.steel }]}>
              {source === 'replay' ? 'Replay of 3 Dec' : 'Phoenix, live'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 28 }}>
            {entry ? <Stat label="Entry" value={entry.toFixed(2)} /> : null}
            {liquidation ? <Stat label="Liquidation" tone="liq" value={liquidation.toFixed(2)} /> : null}
            {source === 'replay' && replay ? (
              <Stat label="Low" value={replay.low.toFixed(2)} />
            ) : mark ? (
              <Stat label="Mark" value={mark.toFixed(2)} />
            ) : null}
          </View>
        </View>
      ) : null}

      {chart.data && (source === 'replay' || picked) ? (
        <View style={{ paddingTop: 20 }}>
          <WickChart candles={chart.data.candles} entry={entry} level={liquidation} />
        </View>
      ) : null}

      {source === 'replay' && replay && liquidation ? (
        <Text style={[T.body, { color: C.text, paddingTop: 12 }]}>
          It touched {usd(liquidation)} at {utc(replay.lowAt)} UTC and was back at {usd(replay.close)} by 15:00. Mecha
          pays on the touch.
        </Text>
      ) : null}

      <Rule spacing={28} />

      <Text style={[T.title, { color: C.text }]}>Cover the next {effectiveHours} hours</Text>
      {source === 'phoenix' ? (
        <View style={{ paddingTop: 8 }}>
          <TabRow<number>
            label="Window"
            onChange={setHours}
            options={WINDOWS.map((h) => ({ value: h, label: `${h} hours` }))}
            value={hours}
          />
        </View>
      ) : null}
      {liquidation ? (
        <Text style={[T.body, { color: C.text, paddingTop: 8 }]}>
          Pays if SOL touches {usd(liquidation)} {source === 'replay' ? 'during the replay' : `before ${endsAt}`}.
        </Text>
      ) : null}

      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', paddingTop: 20 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[T.label, { color: C.steel }]}>You pay</Text>
          <Text style={[T.figure, { color: premium ? C.text : C.steel }]}>
            {premium ? premium.toFixed(2) : quote.isFetching ? '…' : '–'}
          </Text>
          <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[T.label, { color: C.steel }]}>You get</Text>
          <Text style={[T.figure, { color: C.text }]}>{payout}</Text>
          <Text style={[T.label, { color: C.steel }]}>mUSDC</Text>
        </View>
      </View>
      {quote.error ? (
        <Text style={[T.row, { color: C.text, paddingTop: 8 }]}>{friendlyError(quote.error, 'price the cover')}</Text>
      ) : null}

      <View style={{ paddingTop: 12 }}>
        <Stepper format={(v) => musdc(v)} label="Payout" onChange={setPayout} options={PAYOUTS} value={payout} />
        <Divider />
        <DataRow
          label={`Chance of a touch in ${effectiveHours} hours`}
          value={quote.data ? pct(quote.data.quotedProbability) : '–'}
        />
        <Divider />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: pricingOpen }}
          disabled={!quote.data}
          onPress={() => setPricingOpen((o) => !o)}
          style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 48 }}
        >
          <Text style={[T.row, { color: C.steel }]}>How it’s priced</Text>
          <Text style={[T.row, { color: C.text }]}>{pricingOpen ? 'Hide' : 'Show'}</Text>
        </Pressable>
        {pricingOpen && quote.data ? (
          <View style={{ paddingLeft: 12 }}>
            <DataRow
              label={`${effectiveHours}-hour windows that touched, last 365 days`}
              value={pct(quote.data.baseProbability)}
            />
            <DataRow label="This week’s volatility against the year" value={`×${quote.data.volRatio.toFixed(2)}`} />
            <DataRow label="With a 1.5× margin" value={pct(quote.data.quotedProbability)} />
            <DataRow label="What the pool charges" value={pct(quote.data.premium / quote.data.payout)} />
          </View>
        ) : null}
        <Divider />
      </View>

      <View style={{ paddingTop: 24 }}>
        <ActionButton disabled={action.disabled} label={action.label} onPress={action.onPress} />
      </View>

      <View accessibilityLiveRegion="polite">
        {result ? (
          <View style={{ gap: 8, paddingTop: 16 }}>
            <Text style={[T.row, { color: C.text }]}>{result.text}</Text>
            <TextLink label="View transaction" url={result.link} />
          </View>
        ) : null}
      </View>

      <Text style={[T.label, { color: C.steel, paddingTop: 24 }]}>
        Devnet, test tokens. It pays when the price touches the level, not when your account is liquidated.
      </Text>
      {account ? (
        <View style={{ alignItems: 'flex-start', paddingTop: 12 }}>
          <TextLink
            label={faucet.isPending ? 'Requesting test funds…' : 'Get test funds'}
            onPress={() => faucet.mutate()}
          />
        </View>
      ) : null}
    </Screen>
  )
}
