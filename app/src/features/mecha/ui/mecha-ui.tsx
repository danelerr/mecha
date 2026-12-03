import { Linking, Pressable, Text, View } from 'react-native'

import { formatError } from '@/features/wallet/util/format-error'

// Colors come from HeroUI's semantic tokens (text-foreground, text-muted, text-link, bg-accent, border-border…),
// which carry both themes. Tailwind palette classes such as text-gray-500 are not defined in this theme and
// render as black, which disappears on the dark surface.

const usdFormat = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency' })
const pctFormat = (digits: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits, style: 'percent' })

// Android ships Roboto Condensed as `sans-serif-condensed`: the display face for prices and headings.
export const DISPLAY = { fontFamily: 'sans-serif-condensed', fontWeight: '700' } as const

export const usd = (x: number) => usdFormat.format(x)
// A no-break space keeps an amount and its unit on one line.
export const musdc = (x: number, digits = 0) => `${x.toFixed(digits)} mUSDC`
// Intl writes a hyphen-minus; the typographic minus reads better next to figures.
export const pct = (x: number, digits = 2) => pctFormat(digits).format(x).replace('-', '−')

export function Segmented<T extends string | number>({
  label,
  onChange,
  options,
  value,
}: {
  label: string
  onChange: (v: T) => void
  options: { value: T; label: string }[]
  value: T
}) {
  return (
    <View className="gap-2">
      <Text className="text-sm text-muted">{label}</Text>
      <View accessibilityLabel={label} accessibilityRole="radiogroup" className="flex-row gap-2">
        {options.map((o) => {
          const active = o.value === value
          return (
            <Pressable
              key={String(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              className="flex-1"
              onPress={() => onChange(o.value)}
            >
              <View
                className={`min-h-11 items-center justify-center rounded-full border px-4 py-2 ${
                  active ? 'border-accent bg-accent' : 'border-border'
                }`}
              >
                <Text className={active ? 'font-semibold text-accent-foreground' : 'text-foreground'}>{o.label}</Text>
              </View>
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export function Row({ label, strong, value }: { label: string; strong?: boolean; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-4">
      <Text className="shrink text-muted">{label}</Text>
      <Text className={`tabular-nums text-foreground ${strong ? 'text-base font-bold' : ''}`}>{value}</Text>
    </View>
  )
}

// A text link to a page outside the app, with a touch target of at least 24dp (WCAG 2.5.8).
export function ExternalLink({ label, url }: { label: string; url?: string | null }) {
  if (!url) return null
  return (
    <Pressable
      accessibilityHint="Opens Solana Explorer"
      accessibilityRole="link"
      hitSlop={{ bottom: 10, top: 10 }}
      onPress={() => Linking.openURL(url)}
    >
      <Text className="text-sm text-link" style={{ textDecorationLine: 'underline' }}>
        {label}
      </Text>
    </Pressable>
  )
}

// Turns a failure into a sentence that says what went wrong and what to do next. The raw error is logged
// for debugging, never shown.
export function friendlyError(error: unknown, action: string): string {
  const raw = formatError(error)
  console.warn(`[mecha] ${action}:`, raw)
  if (/TimeoutException|Timed out waiting/i.test(raw)) {
    return `The wallet did not respond. Open your wallet app, then try to ${action} again.`
  }
  if (/declin|reject|cancel/i.test(raw)) {
    return 'You declined the request in your wallet. Nothing was signed.'
  }
  if (/UnknownHost|Network request failed|fetch failed|Failed to fetch/i.test(raw)) {
    return `Unable to reach the Mecha server. Check your connection, then try to ${action} again.`
  }
  if (/Phoenix trader state 4\d\d/.test(raw)) {
    return 'No Phoenix account at that address. Check the wallet address and try again.'
  }
  if (/insufficient|0x1\b|InsufficientBalance/i.test(raw)) {
    return 'Not enough test funds. Tap “Get devnet test funds”, then try again.'
  }
  return `Unable to ${action}. Try again in a moment.`
}
