import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { type PropsWithChildren, useEffect, useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, type TextStyle, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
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
  liqFlash: 'rgba(255, 69, 58, 0.35)',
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

// Motion. Reanimated follows the system's reduce-motion setting by default, so every timing below turns
// into an instant change there. The press scale stays: it is brief feedback, not travel.
const OUT = Easing.bezier(0.2, 0, 0, 1)
export const MOTION = {
  press: { duration: 150, easing: Easing.out(Easing.quad) },
  swap: { duration: 200, easing: OUT },
  slide: { duration: 250, easing: OUT },
} as const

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

// Scales a pressed control to 0.96; a disabled one never moves.
function usePressScale(disabled?: boolean) {
  const scale = useSharedValue(1)
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }))
  return {
    style,
    onPressIn: () => {
      if (!disabled) scale.set(withTiming(0.96, MOTION.press))
    },
    onPressOut: () => {
      scale.set(withTiming(1, MOTION.press))
    },
  }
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
  const press = usePressScale(disabled)
  const fill = disabled ? C.raised : secondary ? 'transparent' : C.text
  const ink = disabled ? C.steel : secondary ? C.text : C.bg
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
    >
      <Animated.View
        style={[
          styles.button,
          {
            backgroundColor: fill,
            borderColor: secondary && !disabled ? C.edge : fill,
            minHeight: secondary ? 48 : 56,
          },
          press.style,
        ]}
      >
        <SwapText style={[T.strong, { color: ink, textAlign: 'center' }]} text={label} />
      </Animated.View>
    </Pressable>
  )
}

// Text that, when it changes, fades up 4px into place so the eye catches the new value.
export function SwapText({ style, text }: { style: TextStyle | TextStyle[]; text: string }) {
  const t = useSharedValue(1)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    t.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, MOTION.swap)))
  }, [text, t])
  const animated = useAnimatedStyle(() => ({
    opacity: 0.3 + 0.7 * t.get(),
    transform: [{ translateY: (1 - t.get()) * 4 }],
  }))
  return <Animated.Text style={[style, animated]}>{text}</Animated.Text>
}

// Text tabs whose underline slides to the chosen one.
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
  const [frames, setFrames] = useState<Record<string, { x: number; w: number }>>({})
  const x = useSharedValue(0)
  const w = useSharedValue(0)
  useEffect(() => {
    const f = frames[String(value)]
    if (!f) return
    const placed = w.get() > 0
    x.set(placed ? withTiming(f.x, MOTION.slide) : f.x)
    w.set(placed ? withTiming(f.w, MOTION.slide) : f.w)
  }, [frames, value, x, w])
  const underline = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }], width: w.get() }))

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
            onLayout={(e) => {
              const { x: fx, width } = e.nativeEvent.layout
              setFrames((prev) => ({ ...prev, [String(o.value)]: { x: fx, w: width } }))
            }}
            onPress={() => onChange(o.value)}
            style={{ justifyContent: 'center', minHeight: 48 }}
          >
            <Text style={[T.row, { color: active ? C.text : C.steel, fontWeight: active ? '500' : '400' }]}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
      <Animated.View
        style={[{ backgroundColor: C.text, bottom: 0, height: 2, left: 0, position: 'absolute' }, underline]}
      />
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
        <View
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          accessibilityLabel={label}
          accessibilityRole="adjustable"
          accessibilityValue={{ text: format(value) }}
          accessible
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
          style={{ minWidth: 96 }}
        >
          <SwapText
            style={[T.strong, { color: C.text, fontVariant: ['tabular-nums'], textAlign: 'center' }]}
            text={format(value)}
          />
        </View>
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
  const press = usePressScale(disabled)
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
    >
      <Animated.View style={[styles.step, { opacity: disabled ? 0.35 : 1 }, press.style]}>
        <Text style={{ color: C.text, fontSize: 22, lineHeight: 26 }}>{glyph}</Text>
      </Animated.View>
    </Pressable>
  )
}

// A label and its value on one line.
export function DataRow({ label, tone, value }: { label: string; tone?: 'liq'; value: string }) {
  return (
    <View style={styles.dataRow}>
      <Text style={[T.row, { color: C.steel, flexShrink: 1 }]}>{label}</Text>
      <SwapText
        style={[T.row, { color: tone === 'liq' ? C.liq : C.text, fontVariant: ['tabular-nums'] }]}
        text={value}
      />
    </View>
  )
}

// A row that opens and closes the rows under it; its chevron turns with it.
export function Disclosure({
  children,
  disabled,
  label,
  onToggle,
  open,
}: PropsWithChildren<{ disabled?: boolean; label: string; onToggle: () => void; open: boolean }>) {
  const turn = useSharedValue(open ? 1 : 0)
  useEffect(() => {
    turn.set(withTiming(open ? 1 : 0, MOTION.swap))
  }, [open, turn])
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 180}deg` }] }))
  return (
    <View>
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!disabled, expanded: open }}
        disabled={disabled}
        onPress={onToggle}
        style={styles.dataRow}
      >
        <Text style={[T.row, { color: C.steel }]}>{label}</Text>
        <Animated.View style={chevron}>
          <Ionicons color={disabled ? C.edge : C.text} name="chevron-down" size={18} />
        </Animated.View>
      </Pressable>
      {children}
    </View>
  )
}

// A small label over a figure, with an optional note under it.
export function Stat({ label, note, tone, value }: { label: string; note?: string; tone?: 'liq'; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[T.label, { color: C.steel }]}>{label}</Text>
      <SwapText style={[T.stat, { color: tone === 'liq' ? C.liq : C.text }]} text={value} />
      {note ? <Text style={[T.label, { color: C.steel, fontVariant: ['tabular-nums'] }]}>{note}</Text> : null}
    </View>
  )
}

// A dot that breathes while something is live. Under reduce motion it holds still.
export function LiveDot({ color }: { color: string }) {
  const o = useSharedValue(1)
  useEffect(() => {
    o.set(withRepeat(withTiming(0.25, { duration: 900, easing: Easing.linear }), -1, true))
  }, [o])
  const style = useAnimatedStyle(() => ({ opacity: o.get() }))
  return <Animated.View style={[{ backgroundColor: color, borderRadius: 4, height: 8, width: 8 }, style]} />
}

export function TextLink({ label, onPress, url }: { label: string; onPress?: () => void; url?: string | null }) {
  if (!onPress && !url) return null
  return (
    <Pressable
      accessibilityHint={url ? 'Opens Solana Explorer' : undefined}
      accessibilityRole="link"
      hitSlop={{ bottom: 12, top: 12 }}
      onPress={onPress ?? (() => Linking.openURL(url!))}
      style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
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
