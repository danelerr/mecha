import { formatError } from '@/features/wallet/util/format-error'

// Formatting and error wording shared by the Mecha screens. The visual parts live in instrument.tsx.

const usdFormat = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency' })
const pctFormat = (digits: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits, style: 'percent' })

export const usd = (x: number) => usdFormat.format(x)
// A no-break space keeps an amount and its unit on one line.
export const musdc = (x: number, digits = 0) => `${x.toFixed(digits)} mUSDC`
// Intl writes a hyphen-minus; the typographic minus reads better next to figures.
export const pct = (x: number, digits = 2) => pctFormat(digits).format(x).replace('-', '−')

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
