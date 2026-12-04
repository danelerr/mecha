import Ionicons from '@expo/vector-icons/Ionicons'
import { type ReactNode, useRef, useState } from 'react'
import { Pressable, Text, useWindowDimensions, View } from 'react-native'
import Animated, {
  type SharedValue,
  interpolate,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { createMMKV } from 'react-native-mmkv'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'

import { ActionButton, Backdrop, T, usePalette } from '@/features/mecha/ui/instrument'

// Three screens that tell the story before the app asks for anything: the problem, how a cover answers it,
// and how to try it. Shown once; the choice is kept on the device.
const storage = createMMKV({ id: 'mecha' })
const SEEN = 'onboarding-seen'

export function useOnboarding() {
  const [seen, setSeen] = useState(() => storage.getBoolean(SEEN) ?? false)
  return {
    seen,
    finish: () => {
      storage.set(SEEN, true)
      setSeen(true)
    },
  }
}

// The 3 Dec move in miniature: a fall through the liquidation line and the bounce back.
function WickArt() {
  const C = usePalette()
  const path = 'M10 30 L40 34 L62 52 L84 48 L104 74 L118 70 L132 112 L142 84 L160 62 L182 40 L210 34'
  return (
    <Svg height={150} width={220}>
      <Defs>
        <LinearGradient id="fall" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={C.chart} stopOpacity="0.35" />
          <Stop offset="1" stopColor={C.chart} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Path d={`${path} L210 150 L10 150 Z`} fill="url(#fall)" />
      <Line stroke={C.liq} strokeDasharray="5 5" strokeWidth={1.5} x1={0} x2={220} y1={100} y2={100} />
      <Path d={path} fill="none" stroke={C.chart} strokeLinejoin="round" strokeWidth={3} />
      <Circle cx={132} cy={112} fill={C.liq} r={6} stroke={C.surface} strokeWidth={2} />
    </Svg>
  )
}

function IconArt({ name }: { name: 'shield-checkmark' | 'play' }) {
  const C = usePalette()
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: C.surfaceSoft,
        borderColor: C.glassEdge,
        borderRadius: 72,
        borderWidth: 1,
        height: 144,
        justifyContent: 'center',
        width: 144,
      }}
    >
      <Ionicons color={C.accent} name={name} size={64} />
    </View>
  )
}

const SLIDES: { art: ReactNode; title: string; body: string }[] = [
  {
    art: <WickArt />,
    title: 'Liquidated while you sleep',
    body: 'On 3 Dec, SOL fell 8% and was back three hours later. A 10x long was liquidated anyway.',
  },
  {
    art: <IconArt name="shield-checkmark" />,
    title: 'Cover the hours you’re away',
    body: 'Pay a little now. If SOL touches your liquidation price before the cover ends, you get paid.',
  },
  {
    art: <IconArt name="play" />,
    title: 'Try it on a real wick',
    body: 'Replay 3 Dec on devnet with test tokens. A cover plays out in about 7 minutes.',
  },
]

function Dot({ index, offset, width }: { index: number; offset: SharedValue<number>; width: number }) {
  const { accent, dotIdle } = usePalette()
  const style = useAnimatedStyle(() => {
    const at = offset.get() / Math.max(1, width)
    const near = Math.max(0, 1 - Math.abs(at - index))
    return {
      backgroundColor: near > 0.5 ? accent : dotIdle,
      width: interpolate(near, [0, 1], [6, 24]),
    }
  })
  return <Animated.View style={[{ borderRadius: 3, height: 6 }, style]} />
}

export function MechaOnboarding({ onDone }: { onDone: () => void }) {
  const C = usePalette()
  const { width } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const list = useAnimatedRef<Animated.ScrollView>()
  const offset = useSharedValue(0)
  const [page, setPage] = useState(0)
  const pageRef = useRef(0)
  const onScroll = useAnimatedScrollHandler((e) => {
    offset.set(e.contentOffset.x)
  })
  const last = page === SLIDES.length - 1

  return (
    <View
      accessibilityViewIsModal
      style={{ bottom: 0, left: 0, paddingBottom: insets.bottom + 24, position: 'absolute', right: 0, top: 0 }}
    >
      <Backdrop />
      <View style={{ alignItems: 'flex-end', paddingHorizontal: 24, paddingTop: insets.top + 12 }}>
        <Pressable accessibilityRole="button" hitSlop={12} onPress={onDone}>
          <Text style={[T.strong, { color: C.steel }]}>Skip</Text>
        </Pressable>
      </View>
      <Animated.ScrollView
        ref={list}
        horizontal
        onMomentumScrollEnd={(e) => {
          const p = Math.round(e.nativeEvent.contentOffset.x / width)
          pageRef.current = p
          setPage(p)
        }}
        onScroll={onScroll}
        pagingEnabled
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
      >
        {SLIDES.map((s) => (
          <View
            key={s.title}
            style={{ alignItems: 'center', gap: 20, justifyContent: 'center', paddingHorizontal: 32, width }}
          >
            <View style={{ alignItems: 'center', height: 170, justifyContent: 'center' }}>{s.art}</View>
            <Text
              accessibilityRole="header"
              style={[T.figure, { color: C.text, fontSize: 26, lineHeight: 32, textAlign: 'center' }]}
            >
              {s.title}
            </Text>
            <Text style={[T.body, { color: C.steel, lineHeight: 24, textAlign: 'center' }]}>{s.body}</Text>
          </View>
        ))}
      </Animated.ScrollView>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, justifyContent: 'center', paddingBottom: 28 }}>
        {SLIDES.map((s, i) => (
          <Dot key={s.title} index={i} offset={offset} width={width} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', paddingHorizontal: 24 }}>
        <ActionButton
          label={last ? 'Get started' : 'Next'}
          onPress={() => {
            if (last) return onDone()
            const next = pageRef.current + 1
            list.current?.scrollTo({ animated: true, x: next * width })
            pageRef.current = next
            setPage(next)
          }}
        />
      </View>
    </View>
  )
}
