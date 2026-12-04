import Ionicons from '@expo/vector-icons/Ionicons'
import {
  BlurMask,
  Canvas,
  LinearGradient as SkLinearGradient,
  Oval,
  RoundedRect,
  vec,
} from '@shopify/react-native-skia'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { BlurTargetView, BlurView } from 'expo-blur'
import { type Href, useRouter } from 'expo-router'
import { type ComponentRef, type PropsWithChildren, useEffect, useRef, useState } from 'react'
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
import Svg, { Defs, Path, RadialGradient, Rect, Stop, LinearGradient as SvgLinearGradient } from 'react-native-svg'

import { LIGHT, setScheme, usePalette } from '@/features/mecha/ui/theme'
import { ellipsify } from '@/features/wallet/util/ellipsify'

// Colors live in theme.ts, in a light and a dark palette. Components take them from usePalette(); `C` is the
// light palette, kept for code outside components.
export { DARK, LIGHT, type Palette, setScheme, usePalette } from '@/features/mecha/ui/theme'
export const C = LIGHT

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
  const C = usePalette()
  const b = C.backdrop
  return (
    <Svg
      pointerEvents="none"
      preserveAspectRatio="xMidYMid slice"
      style={StyleSheet.absoluteFill}
      viewBox="0 0 100 200"
    >
      <Defs>
        <RadialGradient cx="12" cy="8" gradientUnits="userSpaceOnUse" id="light" r="70">
          <Stop offset="0" stopColor={b.glow} stopOpacity="1" />
          <Stop offset="1" stopColor={b.glow} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient cx="100" cy="85" gradientUnits="userSpaceOnUse" id="violet" r="65">
          <Stop offset="0" stopColor={b.violet} stopOpacity={b.poolOpacity} />
          <Stop offset="1" stopColor={b.violet} stopOpacity="0" />
        </RadialGradient>
        <RadialGradient cx="0" cy="175" gradientUnits="userSpaceOnUse" id="blue" r="75">
          <Stop offset="0" stopColor={b.blue} stopOpacity={b.poolOpacity} />
          <Stop offset="1" stopColor={b.blue} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect fill={C.bg} height="200" width="100" />
      <Rect fill="url(#light)" height="200" width="100" />
      <Rect fill="url(#violet)" height="200" width="100" />
      <Rect fill="url(#blue)" height="200" width="100" />
      <Path d="M100 38 L0 112 L0 150 L100 76 Z" fill="#FFFFFF" opacity={b.band} />
    </Svg>
  )
}

// A page: the lavender field and scrolling content, under a floating header of real frosted glass that
// blurs the page as it scrolls beneath (expo-blur on Android 12 and up; older phones get the tint alone).
export function Screen({ children }: PropsWithChildren) {
  const C = usePalette()
  const insets = useSafeAreaInsets()
  const router = useRouter()
  const { account } = useMobileWallet()
  const short = account ? ellipsify(account.address, 4) : null
  const target = useRef<ComponentRef<typeof View>>(null)
  const [headerHeight, setHeaderHeight] = useState(insets.top + 72)

  return (
    <View style={{ backgroundColor: C.bg, flex: 1 }}>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
        <Backdrop />
        <ScrollView
          contentContainerStyle={{ paddingBottom: 32, paddingHorizontal: PAGE_X, paddingTop: headerHeight + 4 }}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </BlurTargetView>
      <BlurView
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={target}
        intensity={50}
        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        style={[styles.topBar, { borderBottomColor: C.topBarEdge, paddingTop: insets.top + 8 }]}
        tint={C.blurTint}
      >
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
            <View style={[styles.avatar, { backgroundColor: C.violet, borderColor: C.glassEdge }]}>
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
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
          <Text style={[T.title, { color: C.text }]}>{account ? 'Mecha' : 'Devnet'}</Text>
          <SchemeToggle />
        </View>
      </BlurView>
    </View>
  )
}

// Solana's logomark: three bars in its green-to-purple gradient, drawn from the official mark, so the asset
// reads as Solana at a glance instead of a ticker in a circle.
export function SolanaMark({ size = 24 }: { size?: number }) {
  const bars = [
    { d: 'M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z', g: [360.88, 351.46, 141.21, -69.29] },
    { d: 'M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z', g: [264.83, 401.6, 45.16, -19.15] },
    { d: 'M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z', g: [312.55, 376.69, 92.88, -44.06] },
  ]
  return (
    <Svg accessibilityLabel="Solana" height={size * 0.784} viewBox="0 0 397.7 311.7" width={size}>
      <Defs>
        {bars.map((b, i) => (
          <SvgLinearGradient
            key={i}
            gradientUnits="userSpaceOnUse"
            id={`sol${i}`}
            x1={b.g[0]}
            x2={b.g[2]}
            y1={b.g[1]}
            y2={b.g[3]}
          >
            <Stop offset="0" stopColor="#00FFA3" />
            <Stop offset="1" stopColor="#DC1FFF" />
          </SvgLinearGradient>
        ))}
      </Defs>
      {bars.map((b, i) => (
        <Path key={i} d={b.d} fill={`url(#sol${i})`} />
      ))}
    </Svg>
  )
}

// The asset's badge: the Solana mark on a small disc of glass.
export function SolBadge({ size = 76 }: { size?: number }) {
  const C = usePalette()
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: C.surfaceSoft,
        borderColor: C.glassEdge,
        borderRadius: size / 2,
        borderWidth: 1,
        height: size,
        justifyContent: 'center',
        width: size,
      }}
    >
      <SolanaMark size={size * 0.5} />
    </View>
  )
}

// Switches between the light and dark palettes; the choice is kept on the phone.
function SchemeToggle() {
  const C = usePalette()
  const dark = C.scheme === 'dark'
  const press = usePressScale()
  return (
    <Pressable
      accessibilityLabel={dark ? 'Use the light theme' : 'Use the dark theme'}
      accessibilityRole="button"
      hitSlop={8}
      onPress={() => setScheme(dark ? 'light' : 'dark')}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
    >
      <Animated.View
        style={[
          {
            alignItems: 'center',
            backgroundColor: C.surfaceSoft,
            borderColor: C.glassEdge,
            borderRadius: 18,
            borderWidth: 1,
            height: 36,
            justifyContent: 'center',
            width: 36,
          },
          press.style,
        ]}
      >
        <Ionicons color={C.accent} name={dark ? 'sunny' : 'moon'} size={17} />
      </Animated.View>
    </Pressable>
  )
}

// Liquid glass, painted with Skia: a translucent body, a soft pool of light near the top-left, a violet
// tint where the glass is thickest at the bottom, and a double rim that is bright on the top-left and
// bottom-right edges and nearly clear on the sides.
function GlassPaint({ h, w }: { h: number; w: number }) {
  const p = usePalette().paint
  const r = RADIUS
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <RoundedRect height={h} r={r} width={w} x={0} y={0}>
        <SkLinearGradient
          colors={p.body}
          end={vec(w * 0.4, h)}
          start={vec(0, 0)}
        />
      </RoundedRect>
      <Oval color={p.glow} height={h * 0.8} width={w * 0.7} x={-w * 0.12} y={-h * 0.4}>
        <BlurMask blur={26} style="normal" />
      </Oval>
      <RoundedRect height={h * 0.45} r={r} width={w} x={0} y={h * 0.55}>
        <SkLinearGradient
          colors={['rgba(136, 99, 228, 0)', p.tint]}
          end={vec(0, h)}
          start={vec(0, h * 0.55)}
        />
      </RoundedRect>
      <RoundedRect height={h - 1.5} r={r - 0.75} strokeWidth={1.5} style="stroke" width={w - 1.5} x={0.75} y={0.75}>
        <SkLinearGradient
          colors={p.rim}
          end={vec(w, h)}
          positions={[0, 0.3, 0.7, 1]}
          start={vec(0, 0)}
        />
      </RoundedRect>
      <RoundedRect height={h - 6} r={r - 3} strokeWidth={1} style="stroke" width={w - 6} x={3} y={3}>
        <SkLinearGradient
          colors={[p.inner, 'rgba(255, 255, 255, 0)']}
          end={vec(0, h * 0.6)}
          start={vec(0, 0)}
        />
      </RoundedRect>
    </Canvas>
  )
}

export function Glass({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  const [size, setSize] = useState({ h: 0, w: 0 })
  return (
    <View
      onLayout={(e) => {
        const { height, width } = e.nativeEvent.layout
        setSize((prev) => (prev.w === width && prev.h === height ? prev : { h: height, w: width }))
      }}
      style={[styles.glass, style]}
    >
      {size.w > 0 ? <GlassPaint h={size.h} w={size.w} /> : null}
      {children}
    </View>
  )
}

// A thin divider inside a card.
export function Rule({ spacing = 0 }: { spacing?: number }) {
  const C = usePalette()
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
  const C = usePalette()
  const press = usePressScale(disabled)
  const fill = secondary ? C.glass : disabled ? C.disabledFill : C.violet
  const rim = secondary ? C.glassEdge : 'rgba(255, 255, 255, 0.35)'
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
            borderColor: rim,
            opacity: disabled && secondary ? 0.6 : 1,
          },
          press.style,
        ]}
      >
        {secondary ? null : (
          // The light along the top of a glass button, fading out by the middle.
          <Svg pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
            <Defs>
              <SvgLinearGradient id="gloss" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.34" />
                <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0" />
              </SvgLinearGradient>
            </Defs>
            <Rect fill="url(#gloss)" height="100" width="100" />
          </Svg>
        )}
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
  const C = usePalette()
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
      <Animated.View style={[styles.capsule, { backgroundColor: C.violet }, capsule]} />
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
  const C = usePalette()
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
  const C = usePalette()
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
  const C = usePalette()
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
  const C = usePalette()
  const ink = tone === 'liq' ? C.liq : tone === 'up' ? C.up : C.accent
  const wash = tone === 'liq' ? C.liqTint : tone === 'up' ? C.upWash : C.violetTint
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
  const C = usePalette()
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
    borderRadius: 22,
    borderWidth: 2,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  button: {
    alignItems: 'center',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  capsule: {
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
    borderRadius: RADIUS,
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
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    left: 0,
    paddingBottom: 12,
    paddingHorizontal: PAGE_X,
    position: 'absolute',
    right: 0,
    top: 0,
  },
})
