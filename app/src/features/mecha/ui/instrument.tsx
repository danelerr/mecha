import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import type { PropsWithChildren, ReactNode } from 'react'
import { Linking, Pressable, ScrollView, StyleSheet, Text, type TextStyle, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ellipsify } from '@/features/wallet/util/ellipsify'

// "Instrument": Mecha reads like the position panel of an exchange, not like a template.
// Graphite and white; red belongs to liquidation and nothing else. The primary action is a white slab.
// Contrast on BG (measured): TEXT 17.1:1, STEEL 6.6:1, LIQ 5.0:1, EDGE 3.3:1 (control boundaries).
export const C = {
  bg: '#1B1C1E',
  raised: '#26282B',
  rule: '#34363A',
  edge: '#6B6E73',
  text: '#FFFFFF',
  steel: '#9EA1A6',
  liq: '#FF453A',
  liqWash: 'rgba(255, 69, 58, 0.10)',
} as const

// One family (Roboto, the Android system face). Figures are light and tabular, titles medium.
export const T = {
  figure: { fontSize: 32, fontVariant: ['tabular-nums'], fontWeight: '300', lineHeight: 38 },
  stat: { fontSize: 24, fontVariant: ['tabular-nums'], fontWeight: '300', lineHeight: 30 },
  page: { fontSize: 28, fontWeight: '500', lineHeight: 34 },
  title: { fontSize: 20, fontWeight: '500', lineHeight: 26 },
  strong: { fontSize: 17, fontWeight: '500', lineHeight: 24 },
  body: { fontSize: 16, lineHeight: 24 },
  row: { fontSize: 15, lineHeight: 22 },
  label: { fontSize: 13, lineHeight: 18 },
  axis: { fontSize: 12, fontVariant: ['tabular-nums'], lineHeight: 16 },
} satisfies Record<string, TextStyle>

export const PAGE_X = 20
export const HAIRLINE = StyleSheet.hairlineWidth

// A page with Mecha's own top row in place of a navigation header.
export function Screen({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useMobileWallet()

  return (
    <View style={{ backgroundColor: C.bg, flex: 1, paddingTop: insets.top }}>
      <View style={styles.topBar}>
        <Text accessibilityRole="header" style={[T.strong, { color: C.text }]}>
          Mecha
        </Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 16 }}>
          <Text style={[T.label, { color: C.steel }]}>Devnet</Text>
          {account ? (
            <Pressable
              accessibilityHint="Opens your wallet"
              accessibilityLabel={`Wallet ${ellipsify(account.address, 4)}`}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => router.push('/wallet' as Href)}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={[T.label, { color: C.text, fontVariant: ['tabular-nums'] }]}>
                {ellipsify(account.address, 4)}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 32, paddingHorizontal: PAGE_X }}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </View>
  )
}

// A full-width hairline that runs past the page margins.
export function Rule({ spacing = 0 }: { spacing?: number }) {
  return (
    <View style={{ backgroundColor: C.rule, height: HAIRLINE, marginHorizontal: -PAGE_X, marginVertical: spacing }} />
  )
}

export function ActionButton({
  disabled,
  label,
  onPress,
  secondary,
}: {
  disabled?: boolean
  label: string
  onPress: () => void
  secondary?: boolean
}) {
  const fill = disabled ? C.raised : secondary ? 'transparent' : C.text
  const ink = disabled ? C.steel : secondary ? C.text : C.bg
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: fill,
          borderColor: secondary && !disabled ? C.edge : fill,
          minHeight: secondary ? 48 : 56,
          opacity: pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text style={[T.strong, { color: ink, textAlign: 'center' }]}>{label}</Text>
    </Pressable>
  )
}

// Text tabs with an underline: picks one option from a short list.
export function TabRow<V extends string | number>({
  label,
  onChange,
  options,
  value,
}: {
  label: string
  onChange: (v: V) => void
  options: { value: V; label: string }[]
  value: V
}) {
  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="radiogroup"
      style={{ borderBottomColor: C.rule, borderBottomWidth: HAIRLINE, flexDirection: 'row', gap: 24 }}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.value)}
            style={{ justifyContent: 'center', minHeight: 48 }}
          >
            <Text style={[T.row, { color: active ? C.text : C.steel, fontWeight: active ? '500' : '400' }]}>
              {o.label}
            </Text>
            <View
              style={{
                backgroundColor: active ? C.text : 'transparent',
                bottom: 0,
                height: 2,
                left: 0,
                position: 'absolute',
                right: 0,
              }}
            />
          </Pressable>
        )
      })}
    </View>
  )
}

// Steps through a fixed list of values with square buttons; also adjustable with a screen reader's swipe.
export function Stepper<V>({
  format,
  label,
  onChange,
  options,
  value,
}: {
  format: (v: V) => string
  label: string
  onChange: (v: V) => void
  options: V[]
  value: V
}) {
  const i = options.indexOf(value)
  const step = (d: number) => {
    const next = options[i + d]
    if (next !== undefined) onChange(next)
  }
  return (
    <View style={styles.dataRow}>
      <Text style={[T.row, { color: C.steel }]}>{label}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
        <StepButton disabled={i <= 0} glyph="−" label={`Lower ${label.toLowerCase()}`} onPress={() => step(-1)} />
        <Text
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          accessibilityLabel={label}
          accessibilityRole="adjustable"
          accessibilityValue={{ text: format(value) }}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          style={[T.strong, { color: C.text, fontVariant: ['tabular-nums'], minWidth: 96, textAlign: 'center' }]}
        >
          {format(value)}
        </Text>
        <StepButton
          disabled={i >= options.length - 1}
          glyph="+"
          label={`Raise ${label.toLowerCase()}`}
          onPress={() => step(1)}
        />
      </View>
    </View>
  )
}

function StepButton({
  disabled,
  glyph,
  label,
  onPress,
}: {
  disabled: boolean
  glyph: string
  label: string
  onPress: () => void
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.step, { opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }]}
    >
      <Text style={{ color: C.text, fontSize: 22, lineHeight: 26 }}>{glyph}</Text>
    </Pressable>
  )
}

// A label and its value on one line.
export function DataRow({ label, tone, value }: { label: string; tone?: 'liq'; value: ReactNode }) {
  return (
    <View style={styles.dataRow}>
      <Text style={[T.row, { color: C.steel, flexShrink: 1 }]}>{label}</Text>
      <Text style={[T.row, { color: tone === 'liq' ? C.liq : C.text, fontVariant: ['tabular-nums'] }]}>{value}</Text>
    </View>
  )
}

// A small label over a figure.
export function Stat({ label, tone, value }: { label: string; tone?: 'liq'; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[T.label, { color: C.steel }]}>{label}</Text>
      <Text style={[T.stat, { color: tone === 'liq' ? C.liq : C.text }]}>{value}</Text>
    </View>
  )
}

export function TextLink({ label, onPress, url }: { label: string; onPress?: () => void; url?: string | null }) {
  if (!onPress && !url) return null
  return (
    <Pressable
      accessibilityHint={url ? 'Opens Solana Explorer' : undefined}
      accessibilityRole="link"
      hitSlop={{ bottom: 12, top: 12 }}
      onPress={onPress ?? (() => Linking.openURL(url!))}
    >
      <Text style={[T.row, { color: C.text, textDecorationLine: 'underline' }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  dataRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 16,
    justifyContent: 'space-between',
    minHeight: 48,
  },
  step: {
    alignItems: 'center',
    borderColor: C.edge,
    borderRadius: 6,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  topBar: {
    alignItems: 'center',
    borderBottomColor: C.rule,
    borderBottomWidth: HAIRLINE,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 52,
    paddingHorizontal: PAGE_X,
  },
})
