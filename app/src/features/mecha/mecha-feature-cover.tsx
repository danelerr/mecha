import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { explorerTx, mechaApi, type PhoenixPosition } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { DISPLAY, ExternalLink, friendlyError, musdc, pct, Segmented, usd } from '@/features/mecha/ui/mecha-ui'
import { WickChart } from '@/features/mecha/ui/wick-chart'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

// A 10x long opened on 3 Dec 2026 at 07:00 UTC, when SOL was 67.74, liquidates about 7.7% lower.
const DEMO_LEVERAGE_DISTANCE = 0.077
const WINDOWS = [4, 8, 24]
const PAYOUTS = [10, 20, 50]

type Source = 'replay' | 'phoenix'
type Result = { ok: boolean; text: string; link?: string }

const utc = (iso: string) => iso.slice(11, 16)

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
        ok: true,
        text: `Covered. You get ${musdc(cover.payout)} if SOL touches ${usd(cover.level)}.`,
        link: explorerTx(signature),
      })
      router.push('/covers' as Href)
    },
    onError: (e) => setResult({ ok: false, text: friendlyError(e, 'open the cover') }),
  })

  const faucet = useMutation({
    mutationFn: () => mechaApi.faucet(account!.address),
    onSuccess: () => setResult({ ok: true, text: 'Test mUSDC and devnet SOL sent to your wallet.' }),
    onError: (e) => setResult({ ok: false, text: friendlyError(e, 'get test funds') }),
  })

  if (!account) {
    return (
      <ShellUiPage centered>
        <View className="gap-3">
          <Text className="text-5xl text-foreground" style={DISPLAY}>
            Mecha
          </Text>
          <Text className="text-lg text-muted">
            Cover your perp position’s liquidation price for the hours you are not watching.
          </Text>
        </View>
        <WalletUiConnectButton connect={connect} size="lg">
          Connect Wallet
        </WalletUiConnectButton>
      </ShellUiPage>
    )
  }

  const endsAt = new Date(openedAt + effectiveHours * 3_600_000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
  const level = liquidation ? usd(liquidation) : '…'

  return (
    <ShellUiPage contentClassName="gap-8">
      <Segmented<Source>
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

      {source === 'replay' ? (
        <View className="gap-4">
          <Text className="tabular-nums text-3xl text-foreground" style={DISPLAY}>
            SOL long 10x at {replay ? usd(replay.open) : '…'}
          </Text>
          {chart.data ? <WickChart candles={chart.data.candles} level={liquidation} /> : null}
          {replay ? (
            <Text className="tabular-nums text-base leading-6 text-foreground">
              At {utc(replay.lowAt)} UTC on 3 Dec, SOL hit {usd(replay.low)}, under this position’s {level} liquidation
              price. By 15:00 it was back at {usd(replay.close)}. Mecha pays on the touch, so the recovery doesn’t cost
              you the payout.
            </Text>
          ) : null}
          <Text className="text-xs text-muted">
            A replay: the keeper plays these recorded prices (Binance, 1-minute candles) on devnet in about 7 minutes.
          </Text>
        </View>
      ) : (
        <View className="gap-4">
          <View className="gap-2">
            <Text className="text-sm text-muted" nativeID="phoenix-wallet-label">
              Phoenix wallet address
            </Text>
            <Input
              accessibilityLabel="Phoenix wallet address"
              accessibilityLabelledBy="phoenix-wallet-label"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setPhoenixWallet}
              placeholder="e.g. BdHBxJjFrR8Ra6wQ…"
              value={phoenixWallet}
            />
          </View>
          <Button
            isDisabled={!phoenixWallet.trim() || phoenix.isPending}
            onPress={() => {
              setPicked(null)
              phoenix.mutate(phoenixWallet.trim())
            }}
            variant="outline"
          >
            <Button.Label>{phoenix.isPending ? 'Reading Phoenix…' : 'Read positions'}</Button.Label>
          </Button>
          <Text className="text-xs text-muted">Read-only, from Phoenix on mainnet. Nothing is signed.</Text>
          {phoenix.error ? (
            <Text accessibilityLiveRegion="polite" className="text-danger">
              {friendlyError(phoenix.error, 'read the positions')}
            </Text>
          ) : null}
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
                >
                  <View className={`gap-1 rounded-2xl border p-4 ${selected ? 'border-accent' : 'border-border'}`}>
                    <Text className="tabular-nums text-xl text-foreground" style={DISPLAY}>
                      SOL {p.side}, liquidates at {usd(p.liquidationPrice)}
                    </Text>
                    <Text className="tabular-nums text-sm text-muted">Mark {usd(phoenix.data!.mark)}</Text>
                  </View>
                </Pressable>
              )
            })}
          {phoenix.data && !phoenix.data.positions.some((p) => p.symbol === 'SOL') ? (
            <Text className="text-muted">
              No SOL position on this Phoenix account. Open one on Phoenix, or use the replay.
            </Text>
          ) : null}
          {picked?.side === 'short' ? (
            <Text className="text-muted">
              Shorts are not covered yet: Mecha covers a fall to a long’s liquidation price.
            </Text>
          ) : null}
          {chart.data && picked ? <WickChart candles={chart.data.candles} level={liquidation} /> : null}
        </View>
      )}

      <View className="gap-5 rounded-3xl bg-surface p-5">
        <Text className="text-2xl text-foreground" style={DISPLAY}>
          Cover the next {effectiveHours} hours
        </Text>
        {source === 'phoenix' ? (
          <Segmented<number>
            label="Window"
            onChange={setHours}
            options={WINDOWS.map((h) => ({ value: h, label: `${h} h` }))}
            value={hours}
          />
        ) : null}
        <Segmented<number>
          label="Payout if SOL touches the level"
          onChange={setPayout}
          options={PAYOUTS.map((p) => ({ value: p, label: musdc(p) }))}
          value={payout}
        />

        <View accessibilityLiveRegion="polite" className="gap-2">
          {quote.data && liquidation ? (
            <>
              <Text className="tabular-nums text-lg leading-7 text-foreground">
                You pay <Text style={DISPLAY}>{musdc(quote.data.premium, 2)}</Text>. If SOL touches {level}
                {source === 'replay' ? ' during the replay' : ` before ${endsAt}`}, you get{' '}
                <Text style={DISPLAY}>{musdc(payout)}</Text>.
              </Text>
              <Text className="tabular-nums text-sm text-muted">
                Chance of a touch in {effectiveHours} hours: {pct(quote.data.quotedProbability)}
              </Text>
            </>
          ) : quote.isFetching ? (
            <Text className="text-muted">Pricing…</Text>
          ) : quote.error ? (
            <Text className="text-danger">{friendlyError(quote.error, 'price the cover')}</Text>
          ) : (
            <Text className="text-muted">Pick a position to see the price.</Text>
          )}
        </View>

        {/* No gap here: the live region below is rendered empty, so it is announced, and takes no room until
            it holds text. */}
        <View>
          <Button
            isDisabled={!quote.data || buy.isPending}
            onPress={() => buy.mutate()}
            size="lg"
            // Let the button grow with large text sizes instead of clipping its second line.
            style={{ height: 'auto', minHeight: 56, paddingVertical: 12 }}
          >
            <Button.Label>
              {buy.isPending
                ? 'Opening the cover…'
                : quote.data
                  ? `Cover for ${musdc(quote.data.premium, 2)}`
                  : 'Cover'}
            </Button.Label>
          </Button>

          <View accessibilityLiveRegion="polite" className="gap-1">
            {result ? (
              <>
                <Text className={result.ok ? 'text-success' : 'text-danger'} style={{ marginTop: 12 }}>
                  {result.text}
                </Text>
                <ExternalLink label="View transaction" url={result.link} />
              </>
            ) : null}
          </View>
        </View>
      </View>

      <View className="gap-4">
        {quote.data ? (
          <Text className="text-xs leading-5 text-muted">
            How it’s priced: {pct(quote.data.baseProbability)} of {effectiveHours}-hour windows in the last year of SOL
            prices touched this distance, adjusted ×{quote.data.volRatio.toFixed(2)} for this week’s volatility, plus a
            margin. The premium is what the pool charges.
          </Text>
        ) : null}
        <Text className="text-xs leading-5 text-muted">
          Devnet only. It pays when the price touches the level, whether or not your account is liquidated, and it does
          not stop a liquidation. Not insurance.
        </Text>
        <Button isDisabled={faucet.isPending} onPress={() => faucet.mutate()} size="sm" variant="outline">
          <Button.Label>{faucet.isPending ? 'Requesting…' : 'Get devnet test funds'}</Button.Label>
        </Button>
      </View>
    </ShellUiPage>
  )
}
