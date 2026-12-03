import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Linking, Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { mechaApi, type PhoenixPosition } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'
import { formatError } from '@/features/wallet/util/format-error'

// A 10x long opened on 3 Dec 2026 at 07:00 UTC, when SOL was 67.74, liquidates about 7.7% lower.
const DEMO_LEVERAGE_DISTANCE = 0.077
const WINDOWS = [4, 8, 24]
const PAYOUTS = [10, 20, 50]

type Source = 'replay' | 'phoenix'

function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  return (
    <View className="gap-2">
      <Text className="text-sm text-gray-500 dark:text-gray-400">{label}</Text>
      <View className="flex-row gap-2">
        {options.map((o) => {
          const active = o.value === value
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => onChange(o.value)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? '#2563EB' : 'transparent',
                borderColor: active ? '#2563EB' : '#D1D5DB',
                borderRadius: 12,
                borderWidth: 1,
                flex: 1,
                paddingHorizontal: 12,
                paddingVertical: 8,
              }}
            >
              <Text style={{ color: active ? '#FFFFFF' : undefined, fontWeight: active ? '600' : '400' }}>
                {o.label}
              </Text>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text className="text-gray-500 dark:text-gray-400">{label}</Text>
      <Text className={strong ? 'text-base font-bold text-black dark:text-white' : 'text-black dark:text-white'}>
        {value}
      </Text>
    </View>
  )
}

const pct = (x: number, digits = 2) => `${(x * 100).toFixed(digits)}%`
const usd = (x: number) => `$${x.toFixed(2)}`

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
  const [result, setResult] = useState<{ ok: boolean; text: string; link?: string } | null>(null)
  const [openedAt] = useState(() => Date.now())

  const replays = useQuery({ queryKey: ['replays'], queryFn: mechaApi.replays, enabled: source === 'replay' })
  const phoenix = useMutation({ mutationFn: (authority: string) => mechaApi.phoenix(authority) })

  const replay = replays.data?.[0]
  const mark = source === 'replay' ? replay?.open : phoenix.data?.mark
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
      await mechaApi.reportBuy(opened.cover.market, signature)
      return { cover: opened.cover, signature }
    },
    onSuccess: ({ cover, signature }) => {
      setResult({
        ok: true,
        text: `Covered: pays ${cover.payout} mUSDC if SOL touches ${usd(cover.level)}.`,
        link: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
      })
      router.push('/covers' as Href)
    },
    onError: (e) => setResult({ ok: false, text: formatError(e) }),
  })

  const faucet = useMutation({
    mutationFn: () => mechaApi.faucet(account!.address),
    onSuccess: () => setResult({ ok: true, text: 'Test mUSDC and devnet SOL sent to your wallet.' }),
    onError: (e) => setResult({ ok: false, text: formatError(e) }),
  })

  if (!account) {
    return (
      <ShellUiPage centered>
        <View className="gap-2">
          <Text className="text-3xl font-bold text-black dark:text-white">Mecha</Text>
          <Text className="text-base text-gray-600 dark:text-gray-300">
            Cover your perp position’s liquidation price for the hours you are not watching.
          </Text>
        </View>
        <WalletUiConnectButton connect={connect} size="lg">
          Connect Wallet
        </WalletUiConnectButton>
      </ShellUiPage>
    )
  }

  const endsAt = new Date(openedAt + effectiveHours * 3_600_000)

  return (
    <ShellUiPage>
      <Card className="gap-3 p-4">
        <Card.Body className="gap-4">
          <Card.Title className="text-xl font-bold">Your position</Card.Title>
          <Segmented<Source>
            label="Source"
            onChange={(v) => {
              setSource(v)
              setResult(null)
            }}
            options={[
              { value: 'replay', label: "Replay: today's wick" },
              { value: 'phoenix', label: 'Phoenix wallet' },
            ]}
            value={source}
          />

          {source === 'replay' ? (
            <View className="gap-2">
              <Row label="Position" value="SOL long 10x" />
              <Row label="Entry" value={replay ? usd(replay.open) : '…'} />
              <Row label="Liquidation" value={liquidation ? usd(liquidation) : '…'} strong />
              <Text className="text-xs text-gray-500 dark:text-gray-400">
                Replay of a real wick: SOL fell {replay ? pct(replay.low / replay.open - 1) : '…'} on 3 Dec 2026 and
                recovered. The cover market runs on devnet and the keeper plays the recorded prices (Binance 1-minute
                candles) over about seven minutes.
              </Text>
            </View>
          ) : (
            <View className="gap-3">
              <Input
                autoCapitalize="none"
                onChangeText={setPhoenixWallet}
                placeholder="Phoenix wallet address"
                value={phoenixWallet}
              />
              <Button
                isDisabled={!phoenixWallet.trim() || phoenix.isPending}
                onPress={() => {
                  setPicked(null)
                  phoenix.mutate(phoenixWallet.trim())
                }}
                variant="outline"
              >
                <Button.Label>
                  {phoenix.isPending ? 'Reading Phoenix…' : 'Read positions (mainnet, read-only)'}
                </Button.Label>
              </Button>
              {phoenix.error ? <Text className="text-red-600">{formatError(phoenix.error)}</Text> : null}
              {phoenix.data?.positions
                .filter((p) => p.symbol === 'SOL')
                .map((p) => (
                  <Pressable
                    key={p.symbol}
                    onPress={() => setPicked(p)}
                    className={`rounded-xl border p-3 ${picked?.symbol === p.symbol ? 'border-blue-600' : 'border-gray-300 dark:border-gray-700'}`}
                  >
                    <Row label={`${p.symbol} ${p.side}`} value={`liq ${usd(p.liquidationPrice)}`} strong />
                    <Row label="Mark" value={usd(phoenix.data!.mark)} />
                  </Pressable>
                ))}
              {phoenix.data && !phoenix.data.positions.some((p) => p.symbol === 'SOL') ? (
                <Text className="text-gray-500">No SOL position on this Phoenix account.</Text>
              ) : null}
              {picked?.side === 'short' ? (
                <Text className="text-gray-500">
                  Shorts are not covered yet: Mecha covers a fall to a long’s liquidation price.
                </Text>
              ) : null}
            </View>
          )}
          {distance ? <Row label="Distance to liquidation" value={pct(distance, 1)} strong /> : null}
        </Card.Body>
      </Card>

      <Card className="gap-3 p-4">
        <Card.Body className="gap-4">
          <Card.Title className="text-xl font-bold">Cover</Card.Title>
          {source === 'phoenix' ? (
            <Segmented<number>
              label="Window"
              onChange={setHours}
              options={WINDOWS.map((h) => ({ value: h, label: `${h} h` }))}
              value={hours}
            />
          ) : null}
          <Segmented<number>
            label="Pays (mUSDC)"
            onChange={setPayout}
            options={PAYOUTS.map((p) => ({ value: p, label: String(p) }))}
            value={payout}
          />
          {quote.data ? (
            <View className="gap-2">
              <Row label={`Chance of a touch in ${effectiveHours} h`} value={pct(quote.data.quotedProbability)} />
              <Row label="Premium" value={`${quote.data.premium.toFixed(2)} mUSDC`} strong />
              <Text className="text-xs text-gray-500 dark:text-gray-400">
                From a year of SOL hourly prices: {pct(quote.data.baseProbability)} of {effectiveHours}-hour windows
                touched this distance, adjusted ×{quote.data.volRatio.toFixed(2)} for this week’s volatility, plus a
                margin. The premium is what the pool charges, not the fair estimate.
              </Text>
            </View>
          ) : quote.isFetching ? (
            <Text className="text-gray-500">Pricing…</Text>
          ) : quote.error ? (
            <Text className="text-red-600">{formatError(quote.error)}</Text>
          ) : null}

          {liquidation ? (
            <Text className="text-sm text-black dark:text-white">
              Pays {payout} mUSDC if SOL touches {usd(liquidation)} or lower
              {source === 'replay'
                ? ' during the replay.'
                : ` before ${endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
            </Text>
          ) : null}

          <Button isDisabled={!quote.data || buy.isPending} onPress={() => buy.mutate()} size="lg">
            <Button.Label>
              {buy.isPending
                ? 'Opening the cover…'
                : quote.data
                  ? `Cover ${effectiveHours} h · ${quote.data.premium.toFixed(2)} mUSDC`
                  : 'Cover'}
            </Button.Label>
          </Button>

          {result ? (
            <Pressable disabled={!result.link} onPress={() => result.link && Linking.openURL(result.link)}>
              <Text className={result.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600'}>
                {result.text}
                {result.link ? ' View transaction.' : ''}
              </Text>
            </Pressable>
          ) : null}

          <Text className="text-xs text-gray-500 dark:text-gray-400">
            Devnet only. A parametric cover: it pays when the price touches the level, whether or not your account is
            liquidated, and it does not stop a liquidation. Not insurance.
          </Text>
          <Pressable disabled={faucet.isPending} onPress={() => faucet.mutate()}>
            <Text className="text-sm text-blue-600">{faucet.isPending ? 'Requesting…' : 'Get devnet test funds'}</Text>
          </Pressable>
        </Card.Body>
      </Card>
    </ShellUiPage>
  )
}
