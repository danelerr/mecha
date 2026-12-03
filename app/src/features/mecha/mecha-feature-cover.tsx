import { useMutation, useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { Button } from 'heroui-native/button'
import { Card } from 'heroui-native/card'
import { Input } from 'heroui-native/input'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'

import { useAppCluster } from '@/features/cluster/data-access/cluster-provider'
import { explorerTx, mechaApi, type PhoenixPosition } from '@/features/mecha/data-access/mecha-api'
import { signAndSendBase64 } from '@/features/mecha/data-access/sign-and-send-base64'
import { ExternalLink, friendlyError, pct, Row, Segmented, usd } from '@/features/mecha/ui/mecha-ui'
import { ShellUiPage } from '@/features/shell/ui/shell-ui-page'
import { WalletUiConnectButton } from '@/features/wallet/ui/wallet-ui-connect-button'

// A 10x long opened on 3 Dec 2026 at 07:00 UTC, when SOL was 67.74, liquidates about 7.7% lower.
const DEMO_LEVERAGE_DISTANCE = 0.077
const WINDOWS = [4, 8, 24]
const PAYOUTS = [10, 20, 50]

type Source = 'replay' | 'phoenix'
type Result = { ok: boolean; text: string; link?: string }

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
      await mechaApi.reportBuy(opened.cover.market, signature).catch(() => undefined)
      return { cover: opened.cover, signature }
    },
    onSuccess: ({ cover, signature }) => {
      setResult({
        ok: true,
        text: `Covered: pays ${cover.payout} mUSDC if SOL touches ${usd(cover.level)}.`,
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
        <View className="gap-2">
          <Text className="text-3xl font-bold text-foreground">Mecha</Text>
          <Text className="text-base text-muted">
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
              { value: 'replay', label: 'Replay: today’s wick' },
              { value: 'phoenix', label: 'Phoenix wallet' },
            ]}
            value={source}
          />

          {source === 'replay' ? (
            <View className="gap-2">
              <Row label="Position" value="SOL long 10x" />
              <Row label="Entry" value={replay ? usd(replay.open) : '…'} />
              <Row label="Liquidation" strong value={liquidation ? usd(liquidation) : '…'} />
              <Text className="text-xs text-muted">
                A real wick: SOL fell {replay ? pct(replay.low / replay.open - 1) : '…'} on 3 Dec 2026, then recovered.
                The keeper replays it on devnet in about 7 minutes.
              </Text>
            </View>
          ) : (
            <View className="gap-3">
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
                      <View className={`gap-1 rounded-xl border p-3 ${selected ? 'border-accent' : 'border-border'}`}>
                        <Row label={`${p.symbol} ${p.side}`} strong value={`liq ${usd(p.liquidationPrice)}`} />
                        <Row label="Mark" value={usd(phoenix.data!.mark)} />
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
            </View>
          )}
          {distance ? <Row label="Distance to liquidation" strong value={pct(distance, 1)} /> : null}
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

          <View accessibilityLiveRegion="polite" className="gap-2">
            {quote.data ? (
              <>
                <Row label={`Chance of a touch in ${effectiveHours} h`} value={pct(quote.data.quotedProbability)} />
                <Row label="Premium" strong value={`${quote.data.premium.toFixed(2)} mUSDC`} />
              </>
            ) : quote.isFetching ? (
              <Text className="text-muted">Pricing…</Text>
            ) : quote.error ? (
              <Text className="text-danger">{friendlyError(quote.error, 'price the cover')}</Text>
            ) : null}
          </View>

          {liquidation ? (
            <Text className="text-sm text-foreground">
              Pays {payout} mUSDC if SOL touches {usd(liquidation)} or lower
              {source === 'replay'
                ? ' during the replay.'
                : ` before ${endsAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
            </Text>
          ) : null}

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
                  ? `Cover ${effectiveHours} h · ${quote.data.premium.toFixed(2)} mUSDC`
                  : 'Cover'}
            </Button.Label>
          </Button>

          <View accessibilityLiveRegion="polite" className="gap-1">
            {result ? (
              <>
                <Text className={result.ok ? 'text-success' : 'text-danger'}>{result.text}</Text>
                <ExternalLink label="View transaction" url={result.link} />
              </>
            ) : null}
          </View>

          {quote.data ? (
            <Text className="text-xs text-muted">
              How it’s priced: {pct(quote.data.baseProbability)} of {effectiveHours}-hour windows in the last year of
              SOL prices touched this distance. That is adjusted ×{quote.data.volRatio.toFixed(2)} for this week’s
              volatility, plus a margin. The premium is what the pool charges.
            </Text>
          ) : null}
          <Text className="text-xs text-muted">
            Devnet only. It pays when the price touches the level, whether or not your account is liquidated, and it
            does not stop a liquidation. Not insurance.
          </Text>
          <Button isDisabled={faucet.isPending} onPress={() => faucet.mutate()} size="sm" variant="outline">
            <Button.Label>{faucet.isPending ? 'Requesting…' : 'Get devnet test funds'}</Button.Label>
          </Button>
        </Card.Body>
      </Card>
    </ShellUiPage>
  )
}
