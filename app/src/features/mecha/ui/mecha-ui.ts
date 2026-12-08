// Formatting and error wording shared by the Mecha screens.

const usdFormat = new Intl.NumberFormat('en-US', { currency: 'USD', style: 'currency' })
const pctFormat = (digits: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits, style: 'percent' })

export const usd = (x: number) => usdFormat.format(x)
export const musdc = (x: number, digits = 0) => `${x.toFixed(digits)}\u00A0mUSDC`
export const pct = (x: number, digits = 2) => pctFormat(digits).format(x).replace('-', '−')
export const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// A failure as a sentence that says what to do next. The raw error goes to the log, never to the screen.
export function friendlyError(error: unknown, action: string): string {
  const raw = error instanceof Error ? error.message : String((error as { message?: unknown })?.message ?? error)
  console.warn(`[mecha] ${action}:`, raw)
  if (/did not land on chain/.test(raw)) {
    return `The network dropped the transaction, so nothing changed. Try to ${action} again.`
  }
  if (/TimeoutException|Timed out waiting/i.test(raw)) {
    return `The wallet did not respond. Open your wallet app, then try to ${action} again.`
  }
  if (/declin|reject/i.test(raw)) {
    return 'You declined the request in your wallet. Nothing was signed.'
  }
  if (/CancellationException|cancel/i.test(raw)) {
    return `The wallet closed before answering. If you approved, it may still go through: check My covers.`
  }
  if (/UnknownHost|Network request failed|fetch failed|Failed to fetch/i.test(raw)) {
    return `Unable to reach the Mecha server. Check your connection, then try to ${action} again.`
  }
  if (/Phoenix trader state 4\d\d/.test(raw)) {
    return 'No Phoenix account at that address. Check the wallet address and try again.'
  }
  if (/insufficient|0x1\b|InsufficientBalance/i.test(raw)) {
    return 'Not enough test mUSDC. Tap “Need test mUSDC? Get it free”, then try again.'
  }
  if (/faucet/i.test(raw)) return raw.charAt(0).toUpperCase() + raw.slice(1) + '.'
  return `Unable to ${action}. Try again in a moment.`
}
