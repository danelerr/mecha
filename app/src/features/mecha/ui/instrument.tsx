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
import { type ComponentRef, type PropsWithChildren, useEffect, useRef, useState } from 'react'
import { Alert, Linking, Pressable, StyleSheet, Text, type TextStyle, View, type ViewStyle } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, Path, RadialGradient, Rect, Stop, LinearGradient as SvgLinearGradient } from 'react-native-svg'

import { setScheme, usePalette } from '@/features/mecha/ui/theme'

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
// Two radii: cards round at RADIUS, controls (buttons, fields, segments, banners) at CONTROL_R.
export const RADIUS = 20
export const CONTROL_R = 10

const OUT = Easing.bezier(0.2, 0, 0, 1)
export const MOTION = {
  press: { duration: 150, easing: Easing.out(Easing.quad) },
  swap: { duration: 200, easing: OUT },
  slide: { duration: 250, easing: OUT },
} as const

// The field behind every screen: a soft light and violet and blue pools.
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
    </Svg>
  )
}

// A page: the backdrop and scrolling content under a frosted header (expo-blur, Android 12 and up).
export function Screen({ children }: PropsWithChildren) {
  const C = usePalette()
  const insets = useSafeAreaInsets()
  const { account, disconnect } = useMobileWallet()
  const short = account ? `${account.address.slice(0, 4)}…${account.address.slice(-4)}` : null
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
            accessibilityHint="Shows the address and lets you disconnect"
            accessibilityLabel={`Wallet ${short}, devnet`}
            accessibilityRole="button"
            onPress={() =>
              Alert.alert('Devnet wallet', account.address, [
                { style: 'cancel', text: 'Close' },
                { onPress: () => disconnect(), style: 'destructive', text: 'Disconnect' },
              ])
            }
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
          <View>
            <Text style={[T.label, { color: C.steel }]}>Devnet</Text>
            <Text style={[T.strong, { color: C.text }]}>No wallet connected</Text>
          </View>
        )}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
          <Text accessibilityRole="header" style={[T.title, { color: C.text }]}>
            Mecha
          </Text>
          <SchemeToggle />
        </View>
      </BlurView>
    </View>
  )
}

// Solana's logomark, from the official SVG.
export function SolanaMark({ size = 24 }: { size?: number }) {
  const bars = [
    { d: 'M64.6 237.9c2.4-2.4 5.7-3.8 9.2-3.8h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1l62.7-62.7z', g: [360.88, 351.46, 141.21, -69.29] },
    { d: 'M64.6 3.8C67.1 1.4 70.4 0 73.8 0h317.4c5.8 0 8.7 7 4.6 11.1l-62.7 62.7c-2.4 2.4-5.7 3.8-9.2 3.8H6.5c-5.8 0-8.7-7-4.6-11.1L64.6 3.8z', g: [264.83, 401.6, 45.16, -19.15] },
    { d: 'M333.1 120.1c-2.4-2.4-5.7-3.8-9.2-3.8H6.5c-5.8 0-8.7 7-4.6 11.1l62.7 62.7c2.4 2.4 5.7 3.8 9.2 3.8h317.4c5.8 0 8.7-7 4.6-11.1l-62.7-62.7z', g: [312.55, 376.69, 92.88, -44.06] },
  ]
  return (
    <Svg height={size * 0.784} viewBox="0 0 397.7 311.7" width={size}>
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

// Glass painted with Skia: a translucent body, a pool of light at the top left, a violet tint at the bottom and
// a double rim.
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
  const ink = secondary ? C.text : C.white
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

// Segmented control; the violet indicator slides to the chosen segment.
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
  const [width, setWidth] = useState(0)
  const segment = (width - 4) / options.length
  const index = options.findIndex((o) => o.value === value)
  const x = useSharedValue(0)
  const placed = useRef(false)
  useEffect(() => {
    if (segment <= 0) return
    const to = 2 + index * segment
    x.set(placed.current ? withTiming(to, MOTION.slide) : to)
    placed.current = true
  }, [index, segment, x])
  const indicator = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }))

  return (
    <View
      accessibilityLabel={label}
      accessibilityRole="radiogroup"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: C.glass }]}
    >
      {width > 0 ? (
        <Animated.View style={[styles.indicator, { backgroundColor: C.violet, width: segment }, indicator]} />
      ) : null}
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => onChange(o.value)}
            style={styles.segment}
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
export function DataRow({ label, value }: { label: string; value: string }) {
  const C = usePalette()
  return (
    <View style={styles.dataRow}>
      <Text style={[T.row, { color: C.steel, flexShrink: 1 }]}>{label}</Text>
      <SwapText
        style={[T.row, { color: C.text, fontVariant: ['tabular-nums'], fontWeight: '600' }]}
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

// A state in its color, as text.
export function StatusText({ children, tone = 'violet' }: { children: string; tone?: 'violet' | 'liq' | 'up' }) {
  const C = usePalette()
  const ink = tone === 'liq' ? C.liq : tone === 'up' ? C.up : C.accent
  return <Text style={[T.label, { color: ink, fontWeight: '600' }]}>{children}</Text>
}

// A link to Solana Explorer.
export function TextLink({ label, url }: { label: string; url?: string | null }) {
  const C = usePalette()
  if (!url) return null
  return (
    <Pressable
      accessibilityHint="Opens Solana Explorer"
      accessibilityRole="link"
      hitSlop={{ bottom: 12, top: 12 }}
      onPress={() => Linking.openURL(url)}
      style={({ pressed }) => ({ alignItems: 'center', flexDirection: 'row', gap: 4, opacity: pressed ? 0.6 : 1 })}
    >
      <Text style={[T.row, { color: C.accent, fontWeight: '600' }]}>{label}</Text>
      <Ionicons color={C.accent} name="open-outline" size={14} />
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
    borderRadius: CONTROL_R,
    overflow: 'hidden',
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 14,
  },
  indicator: {
    borderRadius: CONTROL_R,
    bottom: 2,
    left: 0,
    position: 'absolute',
    top: 2,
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
  segment: {
    alignItems: 'center',
    borderRadius: CONTROL_R,
    flex: 1,
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
  },
  track: {
    borderRadius: CONTROL_R + 2,
    flexDirection: 'row',
    padding: 2,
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
