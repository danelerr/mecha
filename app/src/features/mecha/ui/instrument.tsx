import Ionicons from '@expo/vector-icons/Ionicons'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { type Href, useRouter } from 'expo-router'
import { type PropsWithChildren, useEffect, useRef, useState } from 'react'
import { Linking, Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native'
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
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg'

import { ellipsify } from '@/features/wallet/util/ellipsify'

// Glass: a light lavender field with frosted white cards, navy ink and one violet for what is chosen or
// pressed, after the "Stock Trading app – Glassmorphism" community file. Red marks liquidation only.
// The design's violet, red and green fail 4.5:1 as small text on its lavender, so text uses darker steps of
// the same hues (measured on the design's darkest background, #E4E4FF): ink 10.9:1, steel 5.0:1,
// violet 4.8:1 (white on violet 6.0:1), liq 4.6:1 (white on liq 5.8:1), edge 3.3:1 for field outlines.
// The design's own violet (#8863E4) stays for the chart, where 3:1 is enough.
export const C = {
  bg: '#E9E8FF',
  text: '#03314B',
  steel: '#606060',
  violet: '#6C47D6',
  chart: '#8863E4',
  white: '#FFFFFF',
  glass: 'rgba(255, 255, 255, 0.6)',
  glassEdge: 'rgba(255, 255, 255, 0.85)',
  rule: 'rgba(255, 255, 255, 0.9)',
  edge: '#747C99',
  liq: '#C42525',
  liqWash: 'rgba(196, 37, 37, 0.08)',
  liqFlash: 'rgba(196, 37, 37, 0.28)',
  up: '#05663F',
  upWash: 'rgba(15, 194, 131, 0.16)',
} as const

// One family (Roboto, the Android system face). Figures are bold and tabular, as in the design.
export const T = {
  figure: { fontSize: 32, fontVariant: ['tabular-nums'], fontWeight: '700', lineHeight: 40 },
  stat: { fontSize: 22, fontVariant: ['tabular-nums'], fontWeight: '600', lineHeight: 28 },
  page: { fontSize: 20, fontWeight: '600', lineHeight: 26 },
  title: { fontSize: 18, fontWeight: '600', lineHeight: 24 },
  strong: { fontSize: 16, fontWeight: '600', lineHeight: 22 },
  body: { fontSize: 16, lineHeight: 22 },
  row: { fontSize: 14, lineHeight: 20 },
  label: { fontSize: 13, lineHeight: 18 },
  axis: { fontSize: 12, fontVariant: ['tabular-nums'], lineHeight: 16 },
} satisfies Record<string, TextStyle>

export const PAGE_X = 24
export const HAIRLINE = StyleSheet.hairlineWidth
export const RADIUS = 20

// Motion. Reanimated follows the system's reduce-motion setting by default, so every timing below turns
// into an instant change there. The press scale stays: it is brief feedback, not travel.
const OUT = Easing.bezier(0.2, 0, 0, 1)
export const MOTION = {
  press: { duration: 150, easing: Easing.out(Easing.quad) },
  swap: { duration: 200, easing: OUT },
  slide: { duration: 250, easing: OUT },
} as const

// The lavender field behind every screen: soft light, violet and blue pools and a pale diagonal band.
export function Backdrop() {
  return (
    <Svg
      pointerEvents="none"
      preserveAspectRatio="xMidYMid slice"
      style={StyleSheet.absoluteFill}
      viewBox="0 0 100 200"
    >
      <Defs>
        <RadialGradient cx="12" cy="8" gradientUnits="userSpaceOnUse" id="light" r="70">
          <Stop offset="0" stopColor="#FCFAFF" stopOpacity="1" />
          <Stop offset="1" stopColor="#FCFAFF" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient cx="100" cy="85" gradientUnits="userSpaceOnUse" id="violet" r="65">
          <Stop offset="0" stopColor="#D8CBFF" stopOpacity="0.9" />
          <Stop offset="1" stopColor="#D8CBFF" stopOpacity="0" />
        </RadialGradient>
        <RadialGradient cx="0" cy="175" gradientUnits="userSpaceOnUse" id="blue" r="75">
          <Stop offset="0" stopColor="#D3E0FF" stopOpacity="0.9" />
          <Stop offset="1" stopColor="#D3E0FF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect fill={C.bg} height="200" width="100" />
      <Rect fill="url(#light)" height="200" width="100" />
      <Rect fill="url(#violet)" height="200" width="100" />
      <Rect fill="url(#blue)" height="200" width="100" />
      <Path d="M100 38 L0 112 L0 150 L100 76 Z" fill="#FFFFFF" opacity="0.22" />
    </Svg>
  )
}

// A page: the lavender field, a top row with the wallet, and scrolling content.
export function Screen({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useMobileWallet()
  const short = account ? ellipsify(account.address, 4) : null

  return (
    <View style={{ backgroundColor: C.bg, flex: 1 }}>
      <Backdrop />
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        {account ? (
          <Pressable
            accessibilityHint="Opens your wallet"
            accessibilityLabel={`Wallet ${short}, devnet`}
            accessibilityRole="button"
            onPress={() => router.push('/wallet' as Href)}
            style={({ pressed }) => ({
              alignItems: 'center',
              flexDirection: 'row',
              gap: 10,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View style={styles.avatar}>
              <Text style={[T.label, { color: C.white, fontWeight: '700' }]}>
                {account.address.slice(0, 2).toUpperCase()}
              </Text>
            </View>
            <View>
              <Text style={[T.label, { color: C.steel }]}>Devnet</Text>
              <Text style={[T.strong, { color: C.text, fontVariant: ['tabular-nums'] }]}>{short}</Text>
            </View>
          </Pressable>
        ) : (
          <Text accessibilityRole="header" style={[T.title, { color: C.text }]}>
            Mecha
          </Text>
        )}
        <Text style={[T.title, { color: C.text }]}>{account ? 'Mecha' : 'Devnet'}</Text>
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

// A frosted card.
export function Glass({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return <View style={[styles.glass, style]}>{children}</View>
}

// A thin divider inside a card.
export function Rule({ spacing = 0 }: { spacing?: number }) {
  return <View style={{ backgroundColor: C.rule, height: 1, marginVertical: spacing }} />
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
  const fill = secondary ? C.glass : disabled ? 'rgba(108, 71, 214, 0.35)' : C.violet
  const ink = secondary ? C.steel : C.white
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={{ flex: 1 }}
    >
      <Animated.View
        style={[
          styles.button,
          {
            backgroundColor: fill,
            borderColor: secondary ? C.glassEdge : fill,
            opacity: disabled && secondary ? 0.6 : 1,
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

// Rounded choices, as in the design's 1D / 1W / 1M row. A violet capsule slides to the chosen one.
export function Pills<V extends string | number>({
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
  // Each pill's frame, so the capsule can take the chosen one's place and size, even when the row wraps.
  const [frames, setFrames] = useState<Record<string, { x: number; y: number; w: number; h: number }>>({})
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const w = useSharedValue(0)
  const h = useSharedValue(0)
  useEffect(() => {
    const f = frames[String(value)]
    if (!f) return
    const placed = w.get() > 0
    const to = (v: number) => (placed ? withTiming(v, MOTION.slide) : v)
    x.set(to(f.x))
    y.set(to(f.y))
    w.set(to(f.w))
    h.set(to(f.h))
  }, [frames, value, x, y, w, h])
  const capsule = useAnimatedStyle(() => ({
    height: h.get(),
    opacity: w.get() > 0 ? 1 : 0,
    transform: [{ translateX: x.get() }, { translateY: y.get() }],
    width: w.get(),
  }))

  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="radiogroup"
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}
    >
      <Animated.View style={[styles.capsule, capsule]} />
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onLayout={(e) => {
              const { height, width, x: fx, y: fy } = e.nativeEvent.layout
              setFrames((prev) => ({ ...prev, [String(o.value)]: { h: height, w: width, x: fx, y: fy } }))
            }}
            onPress={() => onChange(o.value)}
            style={[styles.pill, { backgroundColor: active ? 'transparent' : C.glass }]}
          >
            <Text style={[T.row, { color: active ? C.white : C.text, fontWeight: active ? '600' : '400' }]}>
              {o.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

// A label and its value on one line.
export function DataRow({ label, tone, value }: { label: string; tone?: 'liq'; value: string }) {
  return (
    <View style={styles.dataRow}>
      <Text style={[T.row, { color: C.steel, flexShrink: 1 }]}>{label}</Text>
      <SwapText
        style={[T.row, { color: tone === 'liq' ? C.liq : C.text, fontVariant: ['tabular-nums'], fontWeight: '600' }]}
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
        <Text style={[T.strong, { color: C.text }]}>{label}</Text>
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

// A small rounded tag for a state or a change, as in the design's "+2.37%".
export function Chip({ children, tone = 'violet' }: PropsWithChildren<{ tone?: 'violet' | 'liq' | 'up' }>) {
  const ink = tone === 'liq' ? C.liq : tone === 'up' ? C.up : C.violet
  const wash = tone === 'liq' ? 'rgba(196, 37, 37, 0.10)' : tone === 'up' ? C.upWash : 'rgba(108, 71, 214, 0.12)'
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: wash,
        borderRadius: 16,
        flexDirection: 'row',
        gap: 6,
        paddingHorizontal: 8,
        paddingVertical: 2,
      }}
    >
      {typeof children === 'string' ? (
        <Text style={[T.label, { color: ink, fontWeight: '600' }]}>{children}</Text>
      ) : (
        children
      )}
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
  avatar: {
    alignItems: 'center',
    backgroundColor: C.violet,
    borderColor: C.glassEdge,
    borderRadius: 22,
    borderWidth: 2,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  button: {
    alignItems: 'center',
    borderRadius: 24,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  capsule: {
    backgroundColor: C.violet,
    borderRadius: 32,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  dataRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 16,
    justifyContent: 'space-between',
    minHeight: 44,
  },
  glass: {
    backgroundColor: C.glass,
    borderColor: C.glassEdge,
    borderRadius: RADIUS,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 16,
  },
  pill: {
    alignItems: 'center',
    borderRadius: 32,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 18,
  },
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingBottom: 12,
    paddingHorizontal: PAGE_X,
  },
})
